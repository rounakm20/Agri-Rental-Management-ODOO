import { Router } from 'express';
import { z } from 'zod';
import { findBooking } from '../db/selectBooking.js';
import { allow } from '../middleware/allow.js';
import { blockTime, bookMachines, DRIVING_GAP } from '../services/bookMachines.js';

const idInput = z.coerce.number().pipe(z.int32().positive());
const time = z.iso.datetime({ offset: true, error: 'Choose a start and end time' });
const endAfterStart = [
  ({ start, end }) => new Date(end) > new Date(start),
  { error: 'End time must be after start time' },
];

const freeInput = z.object({
  service_id: idInput,
  start: time,
  end: time,
  booking_id: idInput.optional(),
}).refine(...endAfterStart);

const jobInput = z.object({
  resource_ids: z.array(z.int32().positive(), { error: 'Choose the machines and operator' }).min(1).max(10),
  start: time,
  end: time,
}).refine(...endAfterStart)
  .refine(({ end }) => new Date(end) > new Date(), { error: 'This time is already over' });

const newJobInput = z.object({ booking_id: z.int32({ error: 'Choose a booking' }).positive() }).and(jobInput);

const blockInput = z.object({
  resource_id: z.int32({ error: 'Choose a machine or operator' }).positive(),
  kind: z.enum(['leave', 'repair'], { error: 'Choose leave or repair' }),
  start: time,
  end: time,
  note: z.string().trim().max(200, { error: 'This note is too long' }).default(''),
}).refine(...endAfterStart);

export function scheduleRoutes(pool) {
  const router = Router();
  const staff = allow('owner', 'staff');

  const read = (schema, value, res) => {
    const input = schema.safeParse(value ?? {});
    if (input.success) return input.data;
    res.status(400).json({ error: input.error.issues[0].message });
    return null;
  };

  router.get('/resources', staff, async (req, res) => {
    const { rows } = await pool.query('SELECT id, name, type FROM resources WHERE active ORDER BY id');
    res.json(rows);
  });

  // Everything that touches this day in India
  router.get('/schedule', staff, async (req, res) => {
    const input = read(z.object({ date: z.iso.date({ error: 'Choose a date' }) }), req.query, res);
    if (!input) return;
    const { rows } = await pool.query(
      `SELECT sc.id, sc.resource_id, sc.booking_id, sc.kind,
              CASE WHEN sc.kind = 'job' THEN b.booking_no || ' · ' || f.name
                   WHEN sc.note <> '' THEN sc.note
                   ELSE initcap(sc.kind) END AS label,
              sc.starts_at, sc.ends_at
       FROM schedule sc
       LEFT JOIN bookings b ON b.id = sc.booking_id
       LEFT JOIN farmers f ON f.id = b.farmer_id
       WHERE sc.starts_at < ($1::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'
         AND sc.ends_at > $1::date::timestamp AT TIME ZONE 'Asia/Kolkata'
       ORDER BY sc.starts_at, sc.id`,
      [input.date]
    );
    res.json(rows);
  });

  // One group for each type the service needs, least used in the last 30 days first.
  // With booking_id, that booking's own time counts as free, for moving it.
  router.get('/free-resources', staff, async (req, res) => {
    const input = read(freeInput, req.query, res);
    if (!input) return;
    const { rows } = await pool.query(
      `SELECT n.resource_type AS type,
              coalesce(json_agg(json_build_object('id', r.id, 'name', r.name, 'hours_used', r.hours_used)
                                ORDER BY r.hours_used, r.id) FILTER (WHERE r.id IS NOT NULL), '[]') AS items
       FROM service_needs n
       LEFT JOIN (
         SELECT res.id, res.name, res.type,
                (SELECT coalesce(round(sum(extract(epoch FROM used.ends_at - used.starts_at)) / 3600, 1), 0)
                 FROM schedule used
                 WHERE used.resource_id = res.id AND used.kind = 'job'
                   AND used.ends_at <= now() AND used.starts_at > now() - interval '30 days') AS hours_used
         FROM resources res
         WHERE res.active AND NOT EXISTS (
           SELECT 1 FROM schedule busy
           WHERE busy.resource_id = res.id
             AND busy.booking_id IS DISTINCT FROM coalesce($4::int, 0)
             AND busy.starts_at < $3::timestamptz + $5::interval
             AND busy.ends_at > $2::timestamptz - $5::interval)
       ) r ON r.type = n.resource_type
       WHERE n.service_id = $1
       GROUP BY n.resource_type
       ORDER BY n.resource_type = 'operator', n.resource_type <> 'tractor', n.resource_type`,
      [input.service_id, input.start, input.end, input.booking_id ?? null, DRIVING_GAP]
    );
    res.json(rows);
  });

  router.post('/jobs', staff, async (req, res) => {
    const input = read(newJobInput, req.body, res);
    if (!input) return;
    const { booking_id: bookingId, resource_ids: resourceIds, start, end } = input;
    await bookMachines(pool, { bookingId, resourceIds, start, end });
    res.status(201).json(await findBooking(pool, bookingId));
  });

  router.put('/jobs/:booking_id', staff, async (req, res) => {
    const id = idInput.safeParse(req.params.booking_id);
    if (!id.success) return res.status(404).json({ error: 'Booking not found' });
    const input = read(jobInput, req.body, res);
    if (!input) return;
    const { resource_ids: resourceIds, start, end } = input;
    await bookMachines(pool, { bookingId: id.data, resourceIds, start, end, move: true });
    res.json(await findBooking(pool, id.data));
  });

  router.post('/schedule/block', staff, async (req, res) => {
    const input = read(blockInput, req.body, res);
    if (!input) return;
    const { resource_id: resourceId, ...rest } = input;
    await blockTime(pool, { resourceId, ...rest });
    res.status(201).json({ ok: true });
  });

  return router;
}
