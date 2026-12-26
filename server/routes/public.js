import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { SELECT_BILL, withoutPhone } from '../db/selectBill.js';
import { findSlip } from '../db/selectSlip.js';
import { TRACK_COLUMNS, TRACK_TABLES } from '../db/selectTrack.js';
import { todayInIndia } from '../services/days.js';
import { transaction } from '../db/transaction.js';
import { addressInput, farmerInput, requiredText } from '../services/farmerInput.js';
import { sendMessage } from '../services/messages.js';
import { MAX_ITEMS, readRentItems, toolModels } from '../services/readRentItems.js';
import { readInput } from '../services/readInput.js';
import { saveRentRequest } from '../services/saveRentRequest.js';
import { UserError } from '../services/userError.js';

const optionalText = (max) => z.string().trim().max(max, { error: 'This text is too long' }).default('');

const rentInput = z.object({
  ...farmerInput,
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
const hoursError = 'Enter between 1 and 24 hours';
const manyError = `You can book up to ${MAX_ITEMS} things at once`;
const itemInput = z.object({
  service_id: z.int32({ error: 'Please choose a machine' }),
  days: z.int({ error: daysError }).min(1, { error: daysError }).max(365, { error: daysError }).nullish(),
  hours: z.int({ error: hoursError }).min(1, { error: hoursError }).max(24, { error: hoursError }).nullish(),
  tool_name: z.string().trim().max(100).nullish(),
  quantity: z.int({ error: manyError }).min(1, { error: manyError }).max(MAX_ITEMS, { error: manyError }).default(1),
});
const listInput = z.object({
  ...addressInput,
  items: z.array(itemInput, { error: 'Please choose a machine' }).min(1, { error: 'Please choose a machine' })
    .max(MAX_ITEMS, { error: manyError }),
});

export function publicRoutes(pool) {
  const router = Router();

  router.get('/services', async (req, res) => {
    const { rows } = await pool.query('SELECT id, name, price, price_per, hour_price FROM services ORDER BY id');
    res.json(rows);
  });

  router.get('/tools', async (req, res) => res.json(await toolModels(pool)));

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
    const input = readInput(rentInput, req.body);
    // A page opened before the list of items existed sends one machine and no address
    const isList = req.body.items !== undefined;
    const { items: chosen, ...address } = isList
      ? readInput(listInput, req.body)
      : { items: [readInput(itemInput, req.body)] };
    const items = await readRentItems(pool, chosen);

    let land = null;
    if (items.some((item) => item.uses_land)) {
      const { district, unit, amount } = readInput(landInput, req.body);
      const { rows } = await pool.query(
        'SELECT round($3::numeric * acres_per_unit, 2) AS acres FROM land_units WHERE district = $1 AND unit = $2',
        [district, unit, amount]
      );
      if (!rows[0]) throw new UserError(400, 'Invalid land unit for selected district');
      land = { district, unit, amount, acres: rows[0].acres };
    }

    // The answer looks the same for a new and a known phone number
    const { name, phone } = input;
    const bookings = await transaction(pool, async (db) => {
      const saved = await saveRentRequest(db, {
        ...input, ...address, items, land, source: 'website', user_id: req.user?.role === 'farmer' ? req.user.id : null,
      });
      await sendMessage(db, phone, 'request_received', { name, booking_no: saved.map((b) => b.booking_no).join(', ') });
      return saved;
    });
    res.status(201).json({ ...bookings[0], bookings });
  });

  // The booking bill: what was asked for and about what it will cost
  router.get('/slip/:token', async (req, res) => {
    const slip = await findSlip(pool, req.params.token);
    if (!slip) return res.status(404).json({ error: 'Booking not found' });
    res.json(slip);
  });

  router.get('/track/:token', async (req, res) => {
    const { rows } = await pool.query(
      `SELECT ${TRACK_COLUMNS} FROM ${TRACK_TABLES} WHERE b.track_token = $1`,
      [req.params.token]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Booking not found' });
    res.json(rows[0]);
  });

  router.get('/bill/:token', async (req, res) => {
    const { rows } = await pool.query(`${SELECT_BILL} WHERE b.public_token = $1`, [req.params.token]);
    if (!rows[0]) return res.status(404).json({ error: 'Bill not found' });
    res.json(withoutPhone(rows[0]));
  });

  return router;
}
