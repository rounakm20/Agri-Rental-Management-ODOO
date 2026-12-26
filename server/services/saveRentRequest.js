import { randomBytes } from 'node:crypto';
import { addNote, createTicket } from './tickets.js';

const FROM = { website: 'Website', whatsapp: 'WhatsApp' };

// Saves the farmer, field, ticket and one booking for each item. They share the ticket, so
// staff see one request. Call inside a transaction, so it is all or nothing.
// An item is { service_id, label, price, uses_land, crop, days, hours, hour_price, tool_name }.
export async function saveRentRequest(db, request) {
  const address = [request.address_line ?? '', request.tehsil ?? '', request.district ?? '', request.pincode ?? ''];
  // A known phone keeps its farmer. The saved name and address are never changed
  // here, because anyone can type anyone's number on a public form.
  const added = await db.query(
    `INSERT INTO farmers (name, phone, village, address_line, tehsil, district, pincode)
     VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (phone) DO NOTHING`,
    [request.name, request.phone, request.village, ...address]
  );
  const farmer = await db.query('SELECT id FROM farmers WHERE phone = $1', [request.phone]);
  const farmerId = farmer.rows[0].id;

  let fieldId = request.field_id ?? null;
  if (request.land) {
    const { district, unit, amount, acres } = request.land;
    const field = await db.query(
      `INSERT INTO fields (farmer_id, name, district, unit, amount, acres)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [farmerId, request.village, district, unit, amount, acres]
    );
    fieldId = field.rows[0].id;
  }

  const ticketId = await createTicket(db, {
    phone: request.phone, name: request.name, farmerId: added.rowCount > 0 ? null : farmerId,
    reason: 'booking', source: request.source,
  });

  const bookings = [];
  for (const item of request.items) {
    const { rows } = await db.query(
      `INSERT INTO bookings (track_token, source, farmer_id, field_id, service_id, contact_name, village,
                             address_line, tehsil, district, pincode, crop, note, wanted_on,
                             days, hours, hour_price, tool_name, price, user_id, ticket_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)
       RETURNING booking_no, track_token`,
      [randomBytes(16).toString('base64url'), request.source, farmerId, item.uses_land ? fieldId : null, item.service_id,
        request.name, request.village, ...address, item.uses_land ? request.crop : '', request.note, request.wanted_on,
        item.days ?? null, item.hours ?? null, item.hour_price ?? null, item.tool_name ?? null, item.price,
        request.user_id, ticketId]
    );
    bookings.push(rows[0]);
  }
  const labels = request.items.map((item, i) => `${bookings[i].booking_no} ${item.label}`);
  await addNote(db, ticketId, `${FROM[request.source]} request for ${request.wanted_on}: ${labels.join(', ')}.`);
  return bookings;
}
