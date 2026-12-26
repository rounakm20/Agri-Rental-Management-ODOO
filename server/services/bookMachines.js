import { transaction } from '../db/transaction.js';
import { tellFarmer } from './messages.js';
import { UserError } from './userError.js';

// Time kept free before and after a job, for driving between villages
export const DRIVING_GAP = '1 hour';

const OVERLAP = '23P01'; // PostgreSQL's code when the no_overlap rule stops a row

// Call after locking the resources. Then nobody else can take them between the check and the save.
async function reserve(db, { resourceIds, bookingId = null, kind, note = '', start, end, gap }) {
  const busy = await db.query(
    `SELECT 1 FROM schedule
     WHERE resource_id = ANY($1::int[])
       AND starts_at < $3::timestamptz + $4::interval
       AND ends_at > $2::timestamptz - $4::interval
     LIMIT 1`,
    [resourceIds, start, end, gap]
  );
  if (busy.rowCount > 0) throw new UserError(409, 'Already booked');

  try {
    await db.query(
      `INSERT INTO schedule (resource_id, booking_id, kind, note, starts_at, ends_at)
       SELECT unnest($1::int[]), $2, $3, $4, $5, $6`,
      [resourceIds, bookingId, kind, note, start, end]
    );
  } catch (err) {
    if (err.code === OVERLAP) throw new UserError(409, 'Already booked');
    throw err;
  }
}

// Always in the order of the ids, so two requests never wait for each other forever
const lockResources = async (db, ids) =>
  (await db.query('SELECT id, type FROM resources WHERE id = ANY($1::int[]) AND active ORDER BY id FOR UPDATE', [ids])).rows;

// Gives a confirmed booking its machines, operator and time. With move: true it
// changes a scheduled one, and if the new time clashes the old one stays.
export function bookMachines(pool, { bookingId, resourceIds, start, end, move = false }) {
  return transaction(pool, async (db) => {
    const found = await db.query('SELECT status, service_id FROM bookings WHERE id = $1 FOR UPDATE', [bookingId]);
    const booking = found.rows[0];
    if (!booking) throw new UserError(404, 'Booking not found');
    if (booking.status !== (move ? 'scheduled' : 'confirmed')) {
      throw new UserError(409, `This booking is ${booking.status.replace('_', ' ')}`);
    }

    const needs = await db.query('SELECT resource_type FROM service_needs WHERE service_id = $1', [booking.service_id]);
    if (needs.rowCount === 0) throw new UserError(400, 'This service does not use the schedule');

    const resources = await lockResources(db, resourceIds);
    const needed = needs.rows.map((n) => n.resource_type).sort();
    const chosen = resources.map((r) => r.type).sort();
    if (resourceIds.length !== needed.length || chosen.join() !== needed.join()) {
      throw new UserError(400, `Choose one of each: ${needed.join(', ').replaceAll('_', ' ')}`);
    }

    if (move) await db.query('DELETE FROM schedule WHERE booking_id = $1', [bookingId]);
    await reserve(db, { resourceIds, bookingId, kind: 'job', start, end, gap: DRIVING_GAP });
    await db.query("UPDATE bookings SET status = 'scheduled' WHERE id = $1", [bookingId]);
    await tellFarmer(db, 'machine_scheduled', bookingId);
  });
}

// Leave or repair. It may start right after a job, so no driving gap.
export function blockTime(pool, { resourceId, kind, note, start, end }) {
  return transaction(pool, async (db) => {
    const found = await lockResources(db, [resourceId]);
    if (found.length === 0) throw new UserError(404, 'Machine or operator not found');
    await reserve(db, { resourceIds: [resourceId], kind, note, start, end, gap: '0' });
  });
}
