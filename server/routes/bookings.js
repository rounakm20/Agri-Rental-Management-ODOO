import { Router } from 'express';
import { z } from 'zod';
import { QUEUE_POSITION } from '../db/queuePosition.js';
import { allow } from '../middleware/allow.js';

const STATUSES = ['requested', 'confirmed', 'scheduled', 'in_progress', 'finished', 'billed', 'disputed', 'cancelled'];

// Which bookings staff can move to the new status
const CHANGE_FROM = {
  confirmed: ['requested'],
  cancelled: ['requested', 'confirmed'],
};

const idInput = z.coerce.number().pipe(z.int32().positive());
const listInput = z.object({
  status: z.enum(STATUSES).optional(),
  service_id: idInput.optional(),
});
const changeInput = z.object({ status: z.enum(Object.keys(CHANGE_FROM)) });

// contact_name, village and note are what the farmer typed on the form. The saved
// farmer can have another name or village, so staff need to see both.
// ticket_id, times, resources and job stay empty until tickets and the schedule are built.
const SELECT_BOOKING = `
  SELECT b.id, b.booking_no, b.source,
         json_build_object('id', f.id, 'name', f.name, 'phone', f.phone, 'village', f.village) AS farmer,
         CASE WHEN fi.id IS NOT NULL THEN
           json_build_object('id', fi.id, 'name', fi.name, 'district', fi.district,
                             'unit', fi.unit, 'amount', fi.amount, 'acres', fi.acres)
         END AS field,
         json_build_object('id', s.id, 'name', s.name, 'price', s.price, 'price_per', s.price_per) AS service,
         b.contact_name, b.village, b.note, b.crop, b.wanted_on, b.days, b.price, b.status,
         ${QUEUE_POSITION} AS queue_position,
         NULL AS ticket_id, NULL AS starts_at, NULL AS ends_at, '[]'::json AS resources, NULL AS job
  FROM bookings b
  JOIN farmers f ON f.id = b.farmer_id
  JOIN services s ON s.id = b.service_id
  LEFT JOIN fields fi ON fi.id = b.field_id`;

export function bookingRoutes(pool) {
  const router = Router();
  router.use(allow('owner', 'staff'));

  const findBooking = async (id) => (await pool.query(`${SELECT_BOOKING} WHERE b.id = $1`, [id])).rows[0];
  const notFound = (res) => res.status(404).json({ error: 'Booking not found' });

  router.get('/', async (req, res) => {
    const input = listInput.safeParse(req.query);
    if (!input.success) return res.status(400).json({ error: 'Wrong filter' });

    const { status = null, service_id = null } = input.data;
    const order = status === 'confirmed' ? 'b.service_id, b.queue_at, b.id' : 'b.id DESC';
    const { rows } = await pool.query(
      `${SELECT_BOOKING}
       WHERE ($1::text IS NULL OR b.status = $1) AND ($2::int IS NULL OR b.service_id = $2)
       ORDER BY ${order}`,
      [status, service_id]
    );
    res.json(rows);
  });

  router.get('/:id', async (req, res) => {
    const id = idInput.safeParse(req.params.id);
    const booking = id.success && (await findBooking(id.data));
    if (!booking) return notFound(res);
    res.json(booking);
  });

  router.patch('/:id', async (req, res) => {
    const id = idInput.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const input = changeInput.safeParse(req.body ?? {});
    if (!input.success) return res.status(400).json({ error: 'Only confirmed or cancelled allowed' });

    // Checking and changing in one statement, so two staff members cannot both change it.
    // A confirmed booking joins at the end of the queue, so nobody ahead loses their number.
    const { status } = input.data;
    const changed = await pool.query(
      `UPDATE bookings
       SET status = $2, queue_at = CASE WHEN $2 = 'confirmed' THEN now() ELSE queue_at END
       WHERE id = $1 AND status = ANY($3::text[])`,
      [id.data, status, CHANGE_FROM[status]]
    );
    const booking = await findBooking(id.data);
    if (!booking) return notFound(res);
    if (changed.rowCount === 0) {
      return res.status(409).json({ error: `This booking is already ${booking.status.replace('_', ' ')}` });
    }
    res.json(booking);
  });

  return router;
}
