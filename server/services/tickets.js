import { addDays, todayInIndia } from './days.js';

export const FOLLOW_UP_DAYS = 3;
export const nextFollowUp = () => addDays(todayInIndia(), FOLLOW_UP_DAYS);

export const addNote = (db, ticketId, note) =>
  db.query('INSERT INTO ticket_notes (ticket_id, note) VALUES ($1, $2)', [ticketId, note]);

export async function createTicket(db, { phone, name, farmerId, reason, source, followUpOn = nextFollowUp() }) {
  const { rows } = await db.query(
    `INSERT INTO tickets (phone, name, farmer_id, reason, source, follow_up_on)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [phone, name || null, farmerId, reason, source, followUpOn]
  );
  return rows[0].id;
}

// Used when a booking settles the ticket. A ticket that is already closed stays as it is.
// With several bookings in one request it closes after the last one. The lock makes two
// staff members who settle two of them at the same moment wait for each other.
export async function closeTicket(db, ticketId, note) {
  await db.query('SELECT 1 FROM tickets WHERE id = $1 FOR UPDATE', [ticketId]);
  const waiting = await db.query("SELECT 1 FROM bookings WHERE ticket_id = $1 AND status = 'requested' LIMIT 1", [ticketId]);
  if (waiting.rowCount > 0) return addNote(db, ticketId, note);
  const { rowCount } = await db.query(
    "UPDATE tickets SET status = 'closed', follow_up_on = NULL WHERE id = $1 AND status = 'open'",
    [ticketId]
  );
  if (rowCount > 0) await addNote(db, ticketId, note);
}
