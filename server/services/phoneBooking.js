import { randomBytes } from 'node:crypto';
import { transaction } from '../db/transaction.js';
import { tellFarmer } from './messages.js';
import { closeTicket } from './tickets.js';
import { UserError } from './userError.js';

// A booking that staff make on the phone. The farmer already said yes, so it is confirmed at once.
export function createPhoneBooking(pool, input) {
  return transaction(pool, async (db) => {
    const one = async (sql, values, message) => {
      const { rows } = await db.query(sql, values);
      if (!rows[0]) throw new UserError(400, message);
      return rows[0];
    };
    const farmer = await one('SELECT * FROM farmers WHERE id = $1', [input.farmer_id], 'Select a farmer');
    const service = await one('SELECT * FROM services WHERE id = $1', [input.service_id], 'Select a service');
    const isTool = service.price_per === 'day';
    if (isTool && !input.days) throw new UserError(400, 'Enter at least 1 day');
    if (!isTool) {
      await one('SELECT 1 FROM fields WHERE id = $1 AND farmer_id = $2', [input.field_id, farmer.id], 'Select a saved field');
    }
    if (input.ticket_id) await one('SELECT 1 FROM tickets WHERE id = $1', [input.ticket_id], 'Ticket not found');

    const { rows } = await db.query(
      `INSERT INTO bookings (track_token, source, farmer_id, field_id, service_id, contact_name,
                             village, crop, wanted_on, days, price, status, ticket_id)
       VALUES ($1, 'call', $2, $3, $4, $5, $6, $7, $8, $9, $10, 'confirmed', $11)
       RETURNING id, booking_no`,
      [randomBytes(16).toString('base64url'), farmer.id, isTool ? null : input.field_id, service.id, farmer.name,
        farmer.village, isTool ? '' : input.crop, input.wanted_on, isTool ? input.days : null, service.price,
        input.ticket_id]
    );
    if (input.ticket_id) await closeTicket(db, input.ticket_id, `Booking ${rows[0].booking_no} made on the phone.`);
    await tellFarmer(db, 'booking_confirmed', rows[0].id);
    return rows[0].id;
  });
}
