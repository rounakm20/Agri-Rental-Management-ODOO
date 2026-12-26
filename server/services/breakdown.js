import { transaction } from '../db/transaction.js';
import { todayInIndia } from './days.js';
import { sendMessage, tellFarmer } from './messages.js';
import { addNote, createTicket } from './tickets.js';
import { UserError } from './userError.js';

// The jobs of this machine that are not over yet. The bookings are locked, always before the machine.
const lockJobs = async (db, resourceId) =>
  (await db.query(
    `SELECT b.id, b.status, b.booking_no, b.village, f.id AS farmer_id, f.name, f.phone FROM bookings b JOIN farmers f ON f.id = b.farmer_id
     WHERE b.status IN ('scheduled', 'in_progress')
       AND b.id IN (SELECT booking_id FROM schedule WHERE resource_id = $1 AND (ends_at > now() OR booking_id IN
                      (SELECT id FROM bookings WHERE status = 'in_progress')))
     ORDER BY b.id FOR UPDATE OF b`,
    [resourceId]
  )).rows;

// A machine broke down. In one transaction: save the repair, put its coming jobs back in the
// queue at their old place, and block the machine until the end of tomorrow.
// The farmers and the mechanic get a message, and staff get a follow-up for each farmer.
export function reportBreakdown(pool, { resourceId, bookingId = null, operatorId, userId, note }) {
  return transaction(pool, async (db) => {
    await lockJobs(db, resourceId);
    const machine = (await db.query("SELECT id, name FROM resources WHERE id = $1 AND type <> 'operator' FOR UPDATE", [resourceId])).rows[0];
    if (!machine) throw new UserError(404, 'Machine not found');
    if (operatorId) await checkOwnMachine(db, { resourceId, bookingId, operatorId });
    // Once more, in case a job was added while we waited for the machine
    const jobs = await lockJobs(db, resourceId);

    const repair = await db.query(
      'INSERT INTO repairs (resource_id, booking_id, note, reported_by) VALUES ($1, $2, $3, $4) RETURNING id',
      [resourceId, bookingId, note, userId]
    );

    for (const job of jobs) {
      const running = job.status === 'in_progress';
      if (running) {
        // The hours worked so far stay. The operator can still finish with the meter reading.
        await db.query('DELETE FROM schedule WHERE booking_id = $1 AND resource_id = $2 AND starts_at >= now()', [job.id, resourceId]);
        await db.query('UPDATE schedule SET ends_at = now() WHERE booking_id = $1 AND resource_id = $2 AND ends_at > now()', [job.id, resourceId]);
      } else {
        await db.query('DELETE FROM schedule WHERE booking_id = $1', [job.id]);
        await db.query("UPDATE bookings SET status = 'confirmed' WHERE id = $1", [job.id]); // queue_at stays
      }
      const ticketId = await createTicket(db, {
        phone: job.phone, name: job.name, farmerId: job.farmer_id, reason: 'booking', source: 'call', followUpOn: todayInIndia(),
      });
      await addNote(db, ticketId, running
        ? `${machine.name} broke down during ${job.booking_no}: ${note}. Work done so far is kept. Call the farmer.`
        : `${machine.name} broke down, so ${job.booking_no} is back in the queue. Call the farmer and schedule it again.`);
      await tellFarmer(db, 'breakdown', job.id);
    }

    const mechanic = process.env.MECHANIC_PHONE;
    if (/^\d{10}$/.test(mechanic ?? '')) {
      const place = jobs.find((job) => job.status === 'in_progress')?.village ?? '-';
      await sendMessage(db, mechanic, 'mechanic_alert', { machine: machine.name, village: place, note });
    }

    await blockForRepair(db, { resourceId, repairId: repair.rows[0].id, note });
    return repair.rows[0].id;
  });
}

// An operator can only report a machine of their own job
export async function checkOwnMachine(db, { resourceId, bookingId, operatorId }) {
  const { rowCount } = await db.query(
    `SELECT 1 FROM schedule machine
     JOIN schedule mine ON mine.booking_id = machine.booking_id
     JOIN resources r ON r.id = mine.resource_id
     WHERE machine.booking_id = $1 AND machine.resource_id = $2 AND r.user_id = $3`,
    [bookingId, resourceId, operatorId]
  );
  if (rowCount === 0) throw new UserError(404, 'Job not found');
}

// Leave or repair already on the board in this time is replaced, and a longer one is kept in length
async function blockForRepair(db, { resourceId, repairId, note }) {
  const { rows } = await db.query(
    `WITH base AS (SELECT (($1::date + 2)::timestamp AT TIME ZONE 'Asia/Kolkata') AS ends)
     SELECT greatest(base.ends, (SELECT max(ends_at) FROM schedule
                                 WHERE resource_id = $2 AND kind <> 'job' AND starts_at < base.ends AND ends_at > now())) AS ends
     FROM base`,
    [todayInIndia(), resourceId]
  );
  const { ends } = rows[0];
  await db.query("DELETE FROM schedule WHERE resource_id = $1 AND kind <> 'job' AND starts_at >= now() AND starts_at < $2", [resourceId, ends]);
  await db.query("UPDATE schedule SET ends_at = now() WHERE resource_id = $1 AND kind <> 'job' AND ends_at > now() AND starts_at < now()", [resourceId]);
  await db.query(
    "INSERT INTO schedule (resource_id, kind, note, repair_id, starts_at, ends_at) VALUES ($1, 'repair', $2, $3, now(), $4)",
    [resourceId, note, repairId, ends]
  );
}

// The machine is free again from this moment
export function fixRepair(pool, { repairId, note, cost }) {
  return transaction(pool, async (db) => {
    const { rows } = await db.query('SELECT status FROM repairs WHERE id = $1 FOR UPDATE', [repairId]);
    if (!rows[0]) throw new UserError(404, 'Repair record not found');
    if (rows[0].status === 'fixed') throw new UserError(409, 'This repair is already fixed');
    await db.query(
      `UPDATE repairs SET status = 'fixed', fixed_at = now(), cost = $2,
              note = CASE WHEN $3 = '' THEN note ELSE note || ' — Fixed: ' || $3 END
       WHERE id = $1`,
      [repairId, cost, note]
    );
    await db.query('UPDATE schedule SET ends_at = now() WHERE repair_id = $1 AND ends_at > now() AND starts_at < now()', [repairId]);
  });
}
