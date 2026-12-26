import { Router } from 'express';
import { z } from 'zod';
import { allow } from '../middleware/allow.js';
import { todayInIndia } from '../services/days.js';
import { farmerInput, personName, requiredText } from '../services/farmerInput.js';
import { addMachine, addTools, changeMachine, listMachines, listMachineTypes } from '../services/machines.js';
import { setStartPin, startPinHash } from '../services/pins.js';
import { readId, readInput } from '../services/readInput.js';
import { UserError } from '../services/userError.js';
import { addUser, changeUser, listTeam } from '../services/users.js';

const userFields = {
  name: personName('Name is required'),
  phone: farmerInput.phone,
  role: z.enum(['staff', 'operator'], { error: 'Choose staff or operator. There is only one owner.' }),
};
const pin = z.string({ error: 'PIN must be 4 to 6 digits' }).trim().regex(/^\d{4,6}$/, { error: 'PIN must be 4 to 6 digits' });
const startPinInput = z.object({ pin });
const newUserInput = z.object({ ...userFields, active: z.boolean().default(true), pin: pin.optional() });
const changeUserInput = z.object({ ...userFields, active: z.boolean({ error: 'Wrong input' }), reset_pin: z.literal(true), pin }).partial();

const positive = (error, max) => z.number({ error }).positive({ error }).max(max, { error });
const price = positive('Price must be more than 0', 1_000_000);
const priceInput = z.object({ price, hour_price: price.optional() });

const machineName = z.string({ error: 'Enter the name of the machine' }).trim()
  .min(2, { error: 'Enter the name of the machine' }).max(60, { error: 'The name can have up to 60 letters' });
const meter = z.number({ error: 'Enter a valid meter reading' }).min(0, { error: 'Enter a valid meter reading' })
  .max(1_000_000, { error: 'Enter a valid meter reading' });
const newMachineInput = z.object({
  name: machineName,
  type: z.string().max(60).optional(),
  new_type: z.object({
    name: machineName,
    price,
    price_per: z.enum(['hour', 'acre'], { error: 'Choose a price per hour or per acre' }),
    needs_tractor: z.boolean().default(false),
  }).optional(),
  current_meter: meter.nullish(),
  service_every: positive('Enter the hours between two services', 10_000).nullish(),
}).refine((m) => Boolean(m.type) !== Boolean(m.new_type), { error: 'Choose the kind of machine' });
const changeMachineInput = z.object({ name: machineName, active: z.boolean({ error: 'Wrong input' }) }).partial();
const countError = 'You can add 1 to 20 tools at once';
const newToolInput = z.object({
  name: machineName,
  kind: z.enum(['Sprayer', 'Weeder', 'Planter', 'Cutter', 'Pump', 'Spade', 'Other'], { error: 'Choose the kind of tool' }),
  count: z.int({ error: countError }).min(1, { error: countError }).max(20, { error: countError }).default(1),
});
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

  router.get('/start-pin', owner, async (req, res) => res.json({ is_set: Boolean(await startPinHash(pool)) }));

  router.put('/start-pin', owner, async (req, res) => {
    await setStartPin(pool, readInput(startPinInput, req.body).pin);
    res.json({ is_set: true });
  });

  router.get('/machines', owner, async (req, res) => res.json(await listMachines(pool)));
  router.get('/machine-types', owner, async (req, res) => res.json(await listMachineTypes(pool)));

  router.post('/machines', owner, async (req, res) => {
    res.status(201).json(await addMachine(pool, readInput(newMachineInput, req.body)));
  });

  router.patch('/machines/:id', owner, async (req, res) => {
    const id = readId(req.params.id, 'Machine not found');
    res.json(await changeMachine(pool, { id, ...readInput(changeMachineInput, req.body) }));
  });

  router.post('/tools', owner, async (req, res) => {
    await addTools(pool, readInput(newToolInput, req.body));
    res.status(201).json({ ok: true });
  });

  router.get('/services', owner, async (req, res) => {
    res.json((await pool.query('SELECT id, name, price, price_per, hour_price FROM services ORDER BY id')).rows);
  });

  // Bookings keep the price they were made with
  router.patch('/services/:id', owner, async (req, res) => {
    const id = readId(req.params.id, 'Service not found');
    const { price, hour_price = null } = readInput(priceInput, req.body);
    const { rows } = await pool.query(
      `UPDATE services SET price = $2, hour_price = CASE WHEN price_per = 'day' THEN coalesce($3, hour_price) END
       WHERE id = $1 RETURNING id, name, price, price_per, hour_price`,
      [id, price, hour_price]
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
