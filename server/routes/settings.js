import { Router } from 'express';
import { z } from 'zod';
import { allow } from '../middleware/allow.js';
import { todayInIndia } from '../services/days.js';
import { farmerInput, requiredText } from '../services/farmerInput.js';
import { readId, readInput } from '../services/readInput.js';
import { UserError } from '../services/userError.js';
import { addUser, changeUser, listTeam } from '../services/users.js';

const userFields = {
  name: requiredText('Name is required'),
  phone: farmerInput.phone,
  role: z.enum(['staff', 'operator'], { error: 'Choose staff or operator. There is only one owner.' }),
  pin: z.string({ error: 'PIN must be 4 to 6 digits' }).trim().regex(/^\d{4,6}$/, { error: 'PIN must be 4 to 6 digits' }),
};
const newUserInput = z.object({ ...userFields, active: z.boolean().default(true) });
const changeUserInput = z.object({ ...userFields, active: z.boolean({ error: 'Wrong input' }) }).partial();

const positive = (error, max) => z.number({ error }).positive({ error }).max(max, { error });
const priceInput = z.object({ price: positive('Price must be more than 0', 1_000_000) });
const landUnitInput = z.object({
  district: requiredText('District is required'),
  unit: requiredText('Unit is required').transform((unit) => unit.toLowerCase()),
  acres_per_unit: positive('Acres per unit must be more than 0', 1000),
});
const expenseInput = z.object({
  resource_id: z.int32({ error: 'Select a machine' }).positive({ error: 'Select a machine' }),
  kind: z.enum(['emi', 'wages', 'repair', 'other'], { error: 'Select an expense type' }),
  amount: positive('Enter an amount more than 0', 100_000_000),
  spent_on: z.iso.date({ error: 'Choose a date' })
    .refine((day) => day <= todayInIndia(), { error: 'The date cannot be in the future' }),
  note: z.string().trim().max(500, { error: 'This text is too long' }).default(''),
});

export function settingsRoutes(pool) {
  const router = Router();
  const owner = allow('owner');

  router.get('/users', owner, async (req, res) => res.json(await listTeam(pool)));

  router.post('/users', owner, async (req, res) => {
    res.status(201).json(await addUser(pool, readInput(newUserInput, req.body)));
  });

  router.patch('/users/:id', owner, async (req, res) => {
    const id = readId(req.params.id, 'User not found');
    res.json(await changeUser(pool, { id, ownId: req.user.id, changes: readInput(changeUserInput, req.body) }));
  });

  router.get('/services', owner, async (req, res) => {
    res.json((await pool.query('SELECT id, name, price, price_per FROM services ORDER BY id')).rows);
  });

  // Bookings keep the price they were made with
  router.patch('/services/:id', owner, async (req, res) => {
    const id = readId(req.params.id, 'Service not found');
    const { price } = readInput(priceInput, req.body);
    const { rows } = await pool.query(
      'UPDATE services SET price = $2 WHERE id = $1 RETURNING id, name, price, price_per', [id, price]
    );
    if (!rows[0]) throw new UserError(404, 'Service not found');
    res.json(rows[0]);
  });

  router.get('/land-units', owner, async (req, res) => {
    res.json((await pool.query('SELECT district, unit, acres_per_unit FROM land_units ORDER BY district, acres_per_unit')).rows);
  });

  // 'indore' and 'Indore' are the same district
  router.put('/land-units', owner, async (req, res) => {
    const { district, unit, acres_per_unit } = readInput(landUnitInput, req.body);
    const { rows } = await pool.query(
      `INSERT INTO land_units (district, unit, acres_per_unit)
       VALUES (coalesce((SELECT district FROM land_units WHERE lower(district) = lower($1) LIMIT 1), $1), $2, $3)
       ON CONFLICT (district, unit) DO UPDATE SET acres_per_unit = excluded.acres_per_unit
       RETURNING district, unit, acres_per_unit`,
      [district, unit, acres_per_unit]
    );
    res.json(rows[0]);
  });

  // Saved fields keep their acres
  router.delete('/land-units/:district/:unit', owner, async (req, res) => {
    const { rowCount } = await pool.query(
      'DELETE FROM land_units WHERE lower(district) = lower($1) AND lower(unit) = lower($2)',
      [req.params.district, req.params.unit]
    );
    if (rowCount === 0) throw new UserError(404, 'Land unit not found');
    res.sendStatus(204);
  });

  router.post('/expenses', owner, async (req, res) => {
    const { resource_id, kind, amount, spent_on, note } = readInput(expenseInput, req.body);
    const { rows } = await pool.query(
      `INSERT INTO expenses (resource_id, kind, amount, spent_on, note, user_id)
       SELECT id, $2, $3, $4, $5, $6 FROM resources WHERE id = $1 AND type <> 'operator'
       RETURNING id, resource_id, kind, amount, spent_on, note`,
      [resource_id, kind, amount, spent_on, note, req.user.id]
    );
    if (!rows[0]) throw new UserError(400, 'Select a machine');
    res.status(201).json(rows[0]);
  });

  return router;
}
