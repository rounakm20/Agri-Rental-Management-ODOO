import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { saveRentRequest } from '../services/saveRentRequest.js';

// '+91 98260 12345' and '098260 12345' both become '9826012345'
const cleanPhone = (value) => value.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');

const todayInIndia = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const requiredText = (error) => z.string({ error }).trim().min(1, { error }).max(100, { error });
const optionalText = (max) => z.string().trim().max(max, { error: 'This text is too long' }).default('');

const rentInput = z.object({
  name: requiredText('Please enter your name'),
  phone: z.string({ error: 'Enter a 10-digit phone number' })
    .transform(cleanPhone)
    .pipe(z.string().regex(/^\d{10}$/, { error: 'Enter a 10-digit phone number' })),
  village: requiredText('Please enter your village'),
  service_id: z.int32({ error: 'Please choose a machine' }),
  wanted_on: z.iso.date({ error: 'Please choose a date' })
    .refine((day) => day >= todayInIndia(), { error: 'Choose today or a later date' }),
  crop: optionalText(100),
  note: optionalText(500),
});

const landError = 'Enter district, unit, and land size';
const landInput = z.object({
  district: requiredText(landError),
  unit: requiredText(landError),
  amount: z.number({ error: landError }).min(0.01, { error: landError }).max(10000, { error: landError }),
});

const daysError = 'Enter between 1 and 365 days';
const toolInput = z.object({
  days: z.int({ error: daysError }).min(1, { error: daysError }).max(365, { error: daysError }),
});

export function publicRoutes(pool) {
  const router = Router();

  router.get('/services', async (req, res) => {
    const { rows } = await pool.query('SELECT id, name, price, price_per FROM services ORDER BY id');
    res.json(rows);
  });

  // The rent form starts on the first one. Most farmers are around Indore.
  router.get('/land-units', async (req, res) => {
    const { rows } = await pool.query(
      `SELECT district, unit, acres_per_unit FROM land_units
       ORDER BY district <> 'Indore', district, acres_per_unit`
    );
    res.json(rows);
  });

  // Wrong input does not count, so a typing mistake never blocks a farmer
  const limitRequests = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 5,
    skipFailedRequests: true,
    message: { error: 'Too many requests. Please try again after 10 minutes, or call us.' },
  });

  router.post('/rent', limitRequests, async (req, res) => {
    const wrongInput = (error) => res.status(400).json({ error });

    const input = rentInput.safeParse(req.body ?? {});
    if (!input.success) return wrongInput(input.error.issues[0].message);

    const found = await pool.query('SELECT id, price, price_per FROM services WHERE id = $1', [
      input.data.service_id,
    ]);
    const service = found.rows[0];
    if (!service) return wrongInput('Please choose a machine');

    const isTool = service.price_per === 'day';
    const details = (isTool ? toolInput : landInput).safeParse(req.body);
    if (!details.success) return wrongInput(details.error.issues[0].message);

    let acres = null;
    if (!isTool) {
      const { district, unit, amount } = details.data;
      const { rows } = await pool.query(
        'SELECT round($3::numeric * acres_per_unit, 2) AS acres FROM land_units WHERE district = $1 AND unit = $2',
        [district, unit, amount]
      );
      if (!rows[0]) return wrongInput('Invalid land unit for selected district');
      acres = rows[0].acres;
    }

    // The answer looks the same for a new and a known phone number
    const booking = await saveRentRequest(pool, {
      ...input.data,
      ...details.data,
      crop: isTool ? '' : input.data.crop,
      acres,
      price: service.price,
      track_token: randomBytes(16).toString('base64url'),
    });
    res.status(201).json(booking);
  });

  router.get('/track/:token', async (req, res) => {
    // starts_at and operator_name stay empty until the schedule is built
    const { rows } = await pool.query(
      `SELECT b.booking_no, s.name AS service, b.village, fi.acres, b.days, b.wanted_on, b.status,
              CASE WHEN b.status = 'confirmed' THEN (
                SELECT count(*)::int FROM bookings q
                WHERE q.service_id = b.service_id AND q.status = 'confirmed'
                  AND (q.queue_at, q.id) <= (b.queue_at, b.id)
              ) END AS queue_position,
              NULL AS starts_at, NULL AS operator_name
       FROM bookings b
       JOIN services s ON s.id = b.service_id
       LEFT JOIN fields fi ON fi.id = b.field_id
       WHERE b.track_token = $1`,
      [req.params.token]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Booking not found' });
    res.json(rows[0]);
  });

  return router;
}
