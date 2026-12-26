import { Router } from 'express';
import { z } from 'zod';
import { findBooking, SELECT_BOOKING } from '../db/selectBooking.js';
import { transaction } from '../db/transaction.js';
import { allow } from '../middleware/allow.js';
import { todayInIndia } from '../services/days.js';
import { withDues } from '../services/dues.js';
import { tellFarmer } from '../services/messages.js';
import { createPhoneBooking } from '../services/phoneBooking.js';
import { readId, readInput } from '../services/readInput.js';
import { closeTicket } from '../services/tickets.js';
import { UserError } from '../services/userError.js';

const STATUSES = ['requested', 'confirmed', 'scheduled', 'in_progress', 'finished', 'billed', 'disputed', 'cancelled'];

// Which bookings staff can move to the new status
const CHANGE_FROM = {
  confirmed: ['requested'],
  cancelled: ['requested', 'confirmed', 'scheduled'],
};

const idInput = z.coerce.number().pipe(z.int32().positive());
const listInput = z.object({
  status: z.enum(STATUSES).optional(),
  service_id: idInput.optional(),
});
const changeInput = z.object({ status: z.enum(Object.keys(CHANGE_FROM)) });

const id = (error) => z.int32({ error }).positive({ error });
const daysError = 'Enter between 1 and 365 days';
const hoursError = 'Enter between 1 and 24 hours';
const phoneBookingInput = z.object({
  farmer_id: id('Select a farmer'),
  field_id: id('Select a saved field').nullish(),
  service_id: id('Select a service'),
  wanted_on: z.iso.date({ error: 'Please choose a date' })
    .refine((day) => day >= todayInIndia(), { error: 'Choose today or a later date' }),
  crop: z.string().trim().max(100, { error: 'This text is too long' }).default(''),
  days: z.int({ error: daysError }).min(1, { error: daysError }).max(365, { error: daysError }).nullish(),
  hours: z.int({ error: hoursError }).min(1, { error: hoursError }).max(24, { error: hoursError }).nullish(),
  tool_name: z.string().trim().max(100).nullish(),
  ticket_id: id('Ticket not found').nullish(),
});

const moveInput = z.object({
  reason: z.string({ error: 'Please write a reason' }).trim().min(1, { error: 'Please write a reason' }).max(500, { error: 'This text is too long' }),
});

export function bookingRoutes(pool) {
  const router = Router();
  router.use(allow('owner', 'staff'));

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
    res.json(await withDues(pool, rows));
  });

  router.post('/', async (req, res) => {
    const bookingId = await createPhoneBooking(pool, readInput(phoneBookingInput, req.body));
    res.status(201).json(await findBooking(pool, bookingId));
  });

  // For an emergency: first in its machine's queue, with the reason written down
  router.post('/:id/move-up', async (req, res) => {
    const bookingId = readId(req.params.id, 'Booking not found');
    const { reason } = readInput(moveInput, req.body);
    await transaction(pool, async (db) => {
      const { rows } = await db.query('SELECT status, service_id FROM bookings WHERE id = $1 FOR UPDATE', [bookingId]);
      if (!rows[0]) throw new UserError(404, 'Booking not found');
      if (rows[0].status !== 'confirmed') throw new UserError(409, 'Only a confirmed booking is in the queue');
      await db.query(
        `UPDATE bookings SET queue_at = (SELECT min(queue_at) - interval '1 millisecond' FROM bookings
                                         WHERE service_id = $2 AND status = 'confirmed') WHERE id = $1`,
        [bookingId, rows[0].service_id]
      );
      await db.query('INSERT INTO queue_moves (booking_id, reason, user_id) VALUES ($1, $2, $3)', [bookingId, reason, req.user.id]);
    });
    res.json(await findBooking(pool, bookingId));
  });

  router.get('/:id', async (req, res) => {
    const id = idInput.safeParse(req.params.id);
    const booking = id.success && (await findBooking(pool, id.data));
    if (!booking) return notFound(res);
    const [withDue] = await withDues(pool, [booking]);
    // The link of the booking bill, and what else the farmer asked for in the same request
    const { rows } = await pool.query(
      `SELECT b.track_token,
              (SELECT coalesce(json_agg(json_build_object('id', o.id, 'booking_no', o.booking_no, 'status', o.status,
                                                          'name', coalesce(o.tool_name, s.name)) ORDER BY o.id), '[]')
               FROM bookings o JOIN services s ON s.id = o.service_id
               WHERE o.ticket_id = b.ticket_id AND o.farmer_id = b.farmer_id AND o.id <> b.id) AS same_request
       FROM bookings b WHERE b.id = $1`,
      [id.data]
    );
    res.json({ ...withDue, ...rows[0] });
  });

  router.patch('/:id', async (req, res) => {
    const id = idInput.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const input = changeInput.safeParse(req.body ?? {});
    if (!input.success) return res.status(400).json({ error: 'Only confirmed or cancelled allowed' });

    // Checking and changing in one statement, so two staff members cannot both change it.
    // A confirmed booking joins at the end of the queue, so nobody ahead loses their number.
    const { status } = input.data;
    const changed = await transaction(pool, async (db) => {
      const { rows, rowCount } = await db.query(
        `UPDATE bookings
         SET status = $2, queue_at = CASE WHEN $2 = 'confirmed' THEN now() ELSE queue_at END
         WHERE id = $1 AND status = ANY($3::text[])
         RETURNING ticket_id, booking_no`,
        [id.data, status, CHANGE_FROM[status]]
      );
      // A cancelled job gives its machines and operator back
      if (rowCount > 0 && status === 'cancelled') {
        await db.query('DELETE FROM schedule WHERE booking_id = $1', [id.data]);
      }
      if (rows[0]?.ticket_id) {
        await closeTicket(db, rows[0].ticket_id, `Booking ${rows[0].booking_no} ${status}.`);
      }
      if (rowCount > 0 && status === 'confirmed') await tellFarmer(db, 'booking_confirmed', id.data);
      return rowCount > 0;
    });
    const booking = await findBooking(pool, id.data);
    if (!booking) return notFound(res);
    if (!changed) {
      return res.status(409).json({ error: `This booking is already ${booking.status.replace('_', ' ')}` });
    }
    res.json(booking);
  });

  return router;
}
