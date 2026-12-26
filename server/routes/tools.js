import { Router } from 'express';
import { z } from 'zod';
import { allow } from '../middleware/allow.js';
import { todayInIndia } from '../services/days.js';
import { readId, readInput } from '../services/readInput.js';
import { giveTool, returnTool } from '../services/toolRentals.js';
import { UserError } from '../services/userError.js';

const id = (error) => z.int32({ error }).positive({ error });
const condition = z.string().trim().max(200, { error: 'This text is too long' }).transform((text) => text || 'Good');
const daysError = 'Enter between 1 and 365 days';
const damageError = 'Enter a valid damage amount';

const giveInput = z.object({
  tool_id: id('Select a tool'),
  farmer_id: id('Select a farmer'),
  days: z.int({ error: daysError }).min(1, { error: daysError }).max(365, { error: daysError }),
  condition_out: condition.default('Good'),
  booking_id: id('Booking not found').nullish(),
});
const returnInput = z.object({
  condition_in: condition.default('Good'),
  damage_amount: z.int({ error: damageError }).min(0, { error: damageError }).max(1_000_000, { error: damageError }).default(0),
});

const SELECT_TOOL = `
  SELECT t.id, t.name, t.kind,
         CASE WHEN r.id IS NOT NULL THEN 'out' WHEN t.broken THEN 'broken' ELSE 'in' END AS status,
         CASE WHEN r.id IS NOT NULL THEN json_build_object(
           'id', r.id, 'farmer', json_build_object('id', f.id, 'name', f.name, 'phone', f.phone),
           'taken_on', r.taken_on, 'due_on', r.due_on, 'late_days', greatest($1::date - r.due_on, 0),
           'condition_out', r.condition_out) END AS rental
  FROM tools t
  LEFT JOIN tool_rentals r ON r.tool_id = t.id AND r.returned_on IS NULL
  LEFT JOIN farmers f ON f.id = r.farmer_id`;

export function toolRoutes(pool) {
  const router = Router();
  const staff = allow('owner', 'staff');

  const findTool = async (toolId) => {
    const { rows } = await pool.query(`${SELECT_TOOL} WHERE t.id = $2`, [todayInIndia(), toolId]);
    if (!rows[0]) throw new UserError(404, 'Tool not found');
    return rows[0];
  };

  // The latest ones first
  router.get('/tools', staff, async (req, res) => {
    const { rows } = await pool.query(`${SELECT_TOOL} ORDER BY r.due_on NULLS LAST, t.broken DESC, t.id`, [todayInIndia()]);
    res.json(rows);
  });

  router.post('/tool-rentals', staff, async (req, res) => {
    const input = readInput(giveInput, req.body);
    await giveTool(pool, input);
    res.status(201).json(await findTool(input.tool_id));
  });

  router.post('/tool-rentals/:id/return', staff, async (req, res) => {
    const rentalId = readId(req.params.id, 'Rental not found');
    res.json(await returnTool(pool, { rentalId, ...readInput(returnInput, req.body) }));
  });

  router.post('/tools/:id/fixed', staff, async (req, res) => {
    const toolId = readId(req.params.id, 'Tool not found');
    await pool.query('UPDATE tools SET broken = false WHERE id = $1', [toolId]);
    res.json(await findTool(toolId));
  });

  return router;
}
