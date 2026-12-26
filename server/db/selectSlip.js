import { addressOf } from './address.js';
import { estimate } from '../services/toolPrice.js';
import { DEPOSIT } from '../services/toolRentals.js';

// The bill a farmer gets when booking: everything of the same request, with the expected price.
// The link of any booking in the request opens it. It has no phone number.
export async function findSlip(pool, trackToken) {
  const { rows } = await pool.query(
    `SELECT b.booking_no, s.name AS service, b.tool_name, b.status, b.price, s.price_per, b.hour_price, b.days, b.hours,
            fi.acres, b.wanted_on, b.created_at, b.contact_name AS name, b.village, ${addressOf('b')} AS address
     FROM bookings chosen
     JOIN bookings b ON b.farmer_id = chosen.farmer_id AND (b.id = chosen.id OR (b.ticket_id = chosen.ticket_id AND b.source = chosen.source))
     JOIN services s ON s.id = b.service_id
     LEFT JOIN fields fi ON fi.id = b.field_id
     WHERE chosen.track_token = $1
     ORDER BY b.id`,
    [trackToken]
  );
  if (!rows[0]) return null;

  const [{ name, village, address, created_at }] = rows;
  const items = rows.map((row) => ({
    booking_no: row.booking_no, service: row.service, tool_name: row.tool_name, status: row.status,
    wanted_on: row.wanted_on, days: row.days, hours: row.hours, ...estimate(row),
  }));
  const kept = items.filter((item) => item.status !== 'cancelled');
  const tools = rows.filter((row) => row.price_per === 'day' && row.status !== 'cancelled').length;
  return {
    name, village, address, created_at, items,
    total: kept.reduce((sum, item) => sum + (item.amount ?? 0), 0),
    by_meter: kept.some((item) => item.amount === null),
    deposit: tools * DEPOSIT,
  };
}
