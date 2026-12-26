import { transaction } from '../db/transaction.js';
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
    `UPDATE resources SET current_meter = $2
     WHERE type IN ('tractor', 'harvester')
       AND id IN (SELECT resource_id FROM schedule WHERE booking_id = $1)`,
    [bookingId, meter]
  );

export function startJob(pool, { bookingId, operatorId, startMeter }) {
  return transaction(pool, async (db) => {
    await lockJob(db, { bookingId, operatorId, needs: 'scheduled' });
    await db.query('INSERT INTO job_details (booking_id, start_meter) VALUES ($1, $2)', [bookingId, startMeter]);
    await setStatus(db, bookingId, 'in_progress');
  });
}

export function finishJob(pool, { bookingId, operatorId, work, photo }) {
  return transaction(pool, async (db) => {
    const { booking, job } = await lockJob(db, { bookingId, operatorId, needs: 'in_progress' });
    await saveWork(db, { bookingId, booking, job, work });
    await db.query('UPDATE job_details SET stuck_reason = $2, photo = $3 WHERE booking_id = $1', [
      bookingId, work.stuck_reason, photo,
    ]);
    // Same lock order as in bookMachines.js, so the two never wait for each other forever
    await db.query(
      `SELECT id FROM resources WHERE id IN (SELECT resource_id FROM schedule WHERE booking_id = $1)
       ORDER BY id FOR UPDATE`,
      [bookingId]
    );
    await saveMeter(db, bookingId, work.end_meter);
    await saveRealEnd(db, bookingId);
    await setStatus(db, bookingId, 'finished');
  });
}

// The board then shows the real end. If the next job already has that time, or the
// work was done before its planned start, the planned time stays.
async function saveRealEnd(db, bookingId) {
  await db.query('SAVEPOINT real_end');
  try {
    await db.query('UPDATE schedule SET ends_at = now() WHERE booking_id = $1 AND starts_at < now()', [bookingId]);
  } catch (err) {
    if (err.code !== OVERLAP) throw err;
    await db.query('ROLLBACK TO SAVEPOINT real_end');
  }
}

// The farmer looks at the hours, acres and price on the operator's phone.
// The booking becomes "billed" only when the bill itself is made.
export function confirmJob(pool, { bookingId, operatorId, agreed, note }) {
  return transaction(pool, async (db) => {
    await lockJob(db, { bookingId, operatorId, needs: 'finished' });
    const { rowCount } = await db.query(
      `UPDATE job_details SET farmer_confirmed = $2, dispute_note = $3
       WHERE booking_id = $1 AND NOT farmer_confirmed`,
      [bookingId, agreed, agreed ? '' : note]
    );
    if (rowCount === 0) throw new UserError(409, 'The farmer has already agreed');
    if (!agreed) await setStatus(db, bookingId, 'disputed');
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
    await setStatus(db, bookingId, 'finished');
  });
}
