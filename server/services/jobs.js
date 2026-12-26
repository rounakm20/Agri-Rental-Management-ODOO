import { transaction } from '../db/transaction.js';
import { saveFile } from './files.js';
import { makeBill } from './makeBill.js';
import { tellFarmer } from './messages.js';
import { UserError } from './userError.js';

const OVERLAP = '23P01'; // PostgreSQL's code when the no_overlap rule stops a change

// Locks the booking, so two taps or two phones never save the same step twice.
// With operatorId, it must be this operator's own job. Others get "not found".
async function lockJob(db, { bookingId, operatorId, needs }) {
  const found = await db.query('SELECT status, price, service_id FROM bookings WHERE id = $1 FOR UPDATE', [bookingId]);
  const booking = found.rows[0];
  if (!booking) throw new UserError(404, 'Job not found');
  if (operatorId) {
    const mine = await db.query(
      `SELECT 1 FROM schedule sc JOIN resources r ON r.id = sc.resource_id
       WHERE sc.booking_id = $1 AND r.user_id = $2`,
      [bookingId, operatorId]
    );
    if (mine.rowCount === 0) throw new UserError(404, 'Job not found');
  }
  if (booking.status !== needs) {
    throw new UserError(409, `This job is already ${booking.status.replace('_', ' ')}`);
  }
  const job = await db.query('SELECT * FROM job_details WHERE booking_id = $1', [bookingId]);
  return { booking, job: job.rows[0] };
}

const setStatus = (db, bookingId, status) =>
  db.query('UPDATE bookings SET status = $2 WHERE id = $1', [bookingId, status]);

// Saves the work and its price. Time the machine was stuck is free.
async function saveWork(db, { bookingId, booking, job, work }) {
  if (work.end_meter < job.start_meter) {
    throw new UserError(400, 'End meter cannot be lower than start meter');
  }
  const service = await db.query('SELECT price_per FROM services WHERE id = $1', [booking.service_id]);
  await db.query(
    `UPDATE job_details
     SET end_meter = $2, acres = $3, stuck_hours = $4,
         amount = round(CASE WHEN $5 = 'hour' THEN greatest($2::numeric - start_meter - $4::numeric, 0)
                             ELSE $3::numeric END * $6::numeric)
     WHERE booking_id = $1`,
    [bookingId, work.end_meter, work.acres, work.stuck_hours, service.rows[0].price_per, booking.price]
  );
}

// The engine meter is on the tractor or the harvester
const saveMeter = (db, bookingId, meter) =>
  db.query(
    `UPDATE resources SET current_meter = $2, last_service_meter = coalesce(last_service_meter, $2)
     WHERE (type IN ('tractor', 'harvester') OR service_every IS NOT NULL)
       AND id IN (SELECT resource_id FROM schedule WHERE booking_id = $1)`,
    [bookingId, meter]
  );

// Same lock order as in bookMachines.js, so the two never wait for each other forever
const lockMachines = (db, bookingId) =>
  db.query(
    `SELECT id FROM resources WHERE id IN (SELECT resource_id FROM schedule WHERE booking_id = $1)
     ORDER BY id FOR UPDATE`,
    [bookingId]
  );

export function startJob(pool, { bookingId, operatorId, startMeter }) {
  return transaction(pool, async (db) => {
    await lockJob(db, { bookingId, operatorId, needs: 'scheduled' });
    await db.query('INSERT INTO job_details (booking_id, start_meter) VALUES ($1, $2)', [bookingId, startMeter]);
    await lockMachines(db, bookingId);
    await saveMeter(db, bookingId, startMeter);
    await saveRealTime(db, 'UPDATE schedule SET starts_at = now() WHERE booking_id = $1 AND starts_at > now()', bookingId);
    await setStatus(db, bookingId, 'in_progress');
  });
}

export function finishJob(pool, { bookingId, operatorId, work, photo }) {
  return transaction(pool, async (db) => {
    const { booking, job } = await lockJob(db, { bookingId, operatorId, needs: 'in_progress' });
    await saveWork(db, { bookingId, booking, job, work });
    await db.query('UPDATE job_details SET stuck_reason = $2, photo = $3, finished_at = now() WHERE booking_id = $1', [
      bookingId, work.stuck_reason, photo && await saveFile(db, photo),
    ]);
    await lockMachines(db, bookingId);
    await saveMeter(db, bookingId, work.end_meter);
    await saveRealTime(db, 'UPDATE schedule SET ends_at = now() WHERE booking_id = $1 AND starts_at < now()', bookingId);
    await setStatus(db, bookingId, 'finished');
    await tellFarmer(db, 'job_finished', bookingId);
  });
}

// The board then shows when the work really started and ended. If another job already
// has that time, the planned time stays.
async function saveRealTime(db, change, bookingId) {
  await db.query('SAVEPOINT real_time');
  try {
    await db.query(change, [bookingId]);
  } catch (err) {
    if (err.code !== OVERLAP) throw err;
    await db.query('ROLLBACK TO SAVEPOINT real_time');
  }
}

// The farmer looks at the hours, acres and price on the operator's phone.
// If the farmer agrees, the job goes on the bill. If not, staff settle it first.
export function confirmJob(pool, { bookingId, operatorId, agreed, note }) {
  return transaction(pool, async (db) => {
    await lockJob(db, { bookingId, operatorId, needs: 'finished' });
    await db.query('UPDATE job_details SET farmer_confirmed = $2, dispute_note = $3 WHERE booking_id = $1', [
      bookingId, agreed, agreed ? '' : note,
    ]);
    if (agreed) await makeBill(db, bookingId);
    else await setStatus(db, bookingId, 'disputed');
  });
}

// Staff settle a complaint with the numbers agreed with the farmer
export function resolveJob(pool, { bookingId, work, note }) {
  return transaction(pool, async (db) => {
    const { booking, job } = await lockJob(db, { bookingId, needs: 'disputed' });
    await saveWork(db, { bookingId, booking, job, work });
    await db.query('UPDATE job_details SET farmer_confirmed = true, resolve_note = $2 WHERE booking_id = $1', [
      bookingId, note,
    ]);
    await saveMeter(db, bookingId, work.end_meter);
    await makeBill(db, bookingId);
  });
}
