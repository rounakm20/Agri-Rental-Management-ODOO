import { addressOf } from './address.js';
import { QUEUE_POSITION } from './queuePosition.js';

// contact_name, village and note are what the farmer typed on the form. The saved
// farmer can have another name or village, so staff need to see both.
export const SELECT_BOOKING = `
  SELECT b.id, b.booking_no, b.source,
         json_build_object('id', f.id, 'name', f.name, 'phone', f.phone, 'village', f.village) AS farmer,
         CASE WHEN fi.id IS NOT NULL THEN
           json_build_object('id', fi.id, 'name', fi.name, 'district', fi.district,
                             'unit', fi.unit, 'amount', fi.amount, 'acres', fi.acres)
         END AS field,
         json_build_object('id', s.id, 'name', s.name, 'price', s.price, 'price_per', s.price_per) AS service,
         b.contact_name, b.village, ${addressOf('b')} AS address, b.note, b.crop, b.wanted_on,
         b.days, b.hours, b.hour_price, b.tool_name, b.price, b.status,
         ${QUEUE_POSITION} AS queue_position,
         b.ticket_id, plan.starts_at, plan.ends_at, coalesce(plan.resources, '[]') AS resources,
         CASE WHEN jd.booking_id IS NOT NULL THEN
           json_build_object('start_meter', jd.start_meter, 'end_meter', jd.end_meter, 'acres', jd.acres,
                             'stuck_hours', jd.stuck_hours, 'stuck_reason', jd.stuck_reason,
                             'photo_url', '/uploads/' || jd.photo, 'amount', jd.amount,
                             'farmer_confirmed', jd.farmer_confirmed, 'dispute_note', jd.dispute_note)
         END AS job
  FROM bookings b
  JOIN farmers f ON f.id = b.farmer_id
  JOIN services s ON s.id = b.service_id
  LEFT JOIN fields fi ON fi.id = b.field_id
  LEFT JOIN job_details jd ON jd.booking_id = b.id
  LEFT JOIN LATERAL (
    SELECT min(sc.starts_at) AS starts_at, max(sc.ends_at) AS ends_at,
           json_agg(json_build_object('id', r.id, 'name', r.name, 'type', r.type) ORDER BY r.id) AS resources
    FROM schedule sc
    JOIN resources r ON r.id = sc.resource_id
    WHERE sc.booking_id = b.id
  ) plan ON true`;

export const findBooking = async (pool, id) =>
  (await pool.query(`${SELECT_BOOKING} WHERE b.id = $1`, [id])).rows[0];
