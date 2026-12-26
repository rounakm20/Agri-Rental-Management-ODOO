import { QUEUE_POSITION } from './queuePosition.js';

// What a farmer sees about a booking, on the track page and in "My bookings"
export const TRACK_COLUMNS = `
  b.booking_no, s.name AS service, b.village, fi.acres, b.days, b.hours, b.tool_name, b.wanted_on, b.status,
  ${QUEUE_POSITION} AS queue_position,
  (SELECT min(sc.starts_at) FROM schedule sc WHERE sc.booking_id = b.id) AS starts_at,
  (SELECT r.name FROM schedule sc JOIN resources r ON r.id = sc.resource_id
   WHERE sc.booking_id = b.id AND r.type = 'operator') AS operator_name`;

export const TRACK_TABLES = `
  bookings b
  JOIN services s ON s.id = b.service_id
  LEFT JOIN fields fi ON fi.id = b.field_id`;
