// The place of booking b in its machine's queue. Only confirmed bookings have one.
export const QUEUE_POSITION = `
  CASE WHEN b.status = 'confirmed' THEN (
    SELECT count(*)::int FROM bookings q
    WHERE q.service_id = b.service_id AND q.status = 'confirmed'
      AND (q.queue_at, q.id) <= (b.queue_at, b.id)
  ) END`;
