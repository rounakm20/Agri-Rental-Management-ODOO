import { randomBytes } from 'node:crypto';
import { addNote, createTicket } from './tickets.js';

// June to October is monsoon. November to May is winter, named by the year it started.
export function seasonOf(day) {
  const [year, month] = day.split('-').map(Number);
  if (month >= 6 && month <= 10) return `monsoon-${year}`;
  return `winter-${month >= 11 ? year : year - 1}`;
}

// Puts a finished job on the farmer's bill for that season and marks it billed.
// Call inside the transaction that has locked the booking. bill_items allows each
// booking only once, so a job can never be billed twice.
export async function makeBill(db, bookingId) {
  const found = await db.query(
    `SELECT b.farmer_id, b.booking_no, b.price, s.price_per, jd.amount, f.name, f.phone,
            EXISTS (SELECT 1 FROM service_needs n WHERE n.service_id = s.id AND n.resource_type = 'harvester') AS harvest,
            s.name || ' (' || b.booking_no || ')' AS label,
            CASE WHEN s.price_per = 'hour' THEN greatest(jd.end_meter - jd.start_meter - jd.stuck_hours, 0)
                 ELSE jd.acres END AS quantity,
            (coalesce(jd.finished_at, now()) AT TIME ZONE 'Asia/Kolkata')::date AS done_on
     FROM bookings b
     JOIN farmers f ON f.id = b.farmer_id
     JOIN services s ON s.id = b.service_id
     JOIN job_details jd ON jd.booking_id = b.id
     WHERE b.id = $1`,
    [bookingId]
  );
  const job = found.rows[0];

  await addToBill(db, {
    farmerId: job.farmer_id, bookingId, label: job.label, quantity: job.quantity,
    unit: job.price_per, price: job.price, amount: job.amount, doneOn: job.done_on,
  });
  await db.query("UPDATE bookings SET status = 'billed' WHERE id = $1", [bookingId]);

  // After a harvest the straw is still on the field
  if (job.harvest) {
    const ticketId = await createTicket(db, {
      phone: job.phone, name: job.name, farmerId: job.farmer_id, reason: 'booking', source: 'call',
    });
    await addNote(db, ticketId, `Harvest done (${job.booking_no}). Ask if they want the straw reaper.`);
  }
}

// One line on the farmer's bill for that season. The bill is made if there is none.
export async function addToBill(db, item) {
  // DO UPDATE changes nothing, but it locks the bill and gives its id back
  const bill = await db.query(
    `INSERT INTO bills (farmer_id, season, public_token) VALUES ($1, $2, $3)
     ON CONFLICT (farmer_id, season) DO UPDATE SET season = excluded.season
     RETURNING id`,
    [item.farmerId, seasonOf(item.doneOn), randomBytes(16).toString('base64url')]
  );
  await db.query(
    `INSERT INTO bill_items (bill_id, booking_id, tool_rental_id, label, quantity, unit, price, amount, done_on)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [bill.rows[0].id, item.bookingId, item.toolRentalId ?? null, item.label, item.quantity, item.unit, item.price,
      item.amount, item.doneOn]
  );
}
