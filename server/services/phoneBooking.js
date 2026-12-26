import { randomBytes } from 'node:crypto';
import { transaction } from '../db/transaction.js';
import { tellFarmer } from './messages.js';
import { toolModels } from './readRentItems.js';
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
    const { days = null, hours = null, tool_name = null } = input;
    if (isTool && Boolean(days) === Boolean(hours)) throw new UserError(400, 'Choose for how many days or hours');
    if (isTool && hours && !service.hour_price) throw new UserError(400, 'This tool can only be rented by the day');
    if (isTool && tool_name && !(await toolModels(db)).some((m) => m.name === tool_name)) {
      throw new UserError(400, 'This tool is not available');
    }
    if (!isTool) {
      await one('SELECT 1 FROM fields WHERE id = $1 AND farmer_id = $2', [input.field_id, farmer.id], 'Select a saved field');
    }
    if (input.ticket_id) await one('SELECT 1 FROM tickets WHERE id = $1', [input.ticket_id], 'Ticket not found');

    const { rows } = await db.query(
      `INSERT INTO bookings (track_token, source, farmer_id, field_id, service_id, contact_name,
                             village, crop, wanted_on, days, price, status, ticket_id,
                             hours, hour_price, tool_name, address_line, tehsil, district, pincode)
       VALUES ($1, 'call', $2, $3, $4, $5, $6, $7, $8, $9, $10, 'confirmed', $11, $12, $13, $14, $15, $16, $17, $18)
       RETURNING id, booking_no`,
      [randomBytes(16).toString('base64url'), farmer.id, isTool ? null : input.field_id, service.id, farmer.name,
        farmer.village, isTool ? '' : input.crop, input.wanted_on, isTool ? days : null, service.price,
        input.ticket_id, isTool || service.price_per === 'hour' ? hours : null, isTool && hours ? service.hour_price : null,
        isTool ? tool_name : null, farmer.address_line, farmer.tehsil, farmer.district, farmer.pincode]
    );
    if (input.ticket_id) await closeTicket(db, input.ticket_id, `Booking ${rows[0].booking_no} made on the phone.`);
    await tellFarmer(db, 'booking_confirmed', rows[0].id);
    return rows[0].id;
  });
}
