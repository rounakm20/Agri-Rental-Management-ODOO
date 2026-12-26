import { Router } from 'express';
import { z } from 'zod';
import { transaction } from '../db/transaction.js';
import { allow } from '../middleware/allow.js';
import { checkOwnMachine, fixRepair, reportBreakdown } from '../services/breakdown.js';
import { todayInIndia } from '../services/days.js';
import { readId, readInput } from '../services/readInput.js';
import { UserError } from '../services/userError.js';

const id = (error) => z.int32({ error }).positive({ error });
const text = z.string().trim().max(500, { error: 'This text is too long' });
const amount = (error, min) => z.number({ error }).min(min, { error }).max(10_000_000, { error });

const breakdownInput = z.object({
  resource_id: id('Select a machine'),
  booking_id: id('Job not found').nullish(),
  note: text.min(1, { error: 'Describe the problem' }),
});
const dieselInput = z.object({
  resource_id: id('Select a machine'),
  booking_id: id('Job not found').nullish(),
  litres: amount('Enter valid litres', 0.01),
  cost: amount('Enter valid cost', 0.01),
});
const costInput = z.object({ note: text.default(''), cost: amount('Enter a valid cost', 0).default(0) });
const stockError = 'Enter a valid stock count';
const stockInput = z.object({ stock: z.int({ error: stockError }).min(0, { error: stockError }).max(1_000_000, { error: stockError }) });

const SELECT_REPAIR = `
  SELECT p.id, json_build_object('id', r.id, 'name', r.name) AS resource, p.note, p.status, p.reported_at, p.fixed_at, p.cost
  FROM repairs p JOIN resources r ON r.id = p.resource_id`;

export function repairRoutes(pool) {
  const router = Router();
  const staff = allow('owner', 'staff');
  const everyone = allow('owner', 'staff', 'operator');
  // Staff can report any machine, an operator only one of their own job
  const operatorId = (req) => (req.user.role === 'operator' ? req.user.id : undefined);

  router.post('/breakdowns', everyone, async (req, res) => {
    const { resource_id, booking_id, note } = readInput(breakdownInput, req.body);
    const repairId = await reportBreakdown(pool, {
      resourceId: resource_id, bookingId: booking_id, note, userId: req.user.id, operatorId: operatorId(req),
    });
    res.status(201).json({ id: repairId, ok: true });
  });

  router.post('/diesel', everyone, async (req, res) => {
    const input = readInput(dieselInput, req.body);
    if (operatorId(req)) {
      await checkOwnMachine(pool, { resourceId: input.resource_id, bookingId: input.booking_id, operatorId: operatorId(req) });
    }
    const { rows } = await pool.query(
      `INSERT INTO diesel (resource_id, booking_id, litres, cost, user_id)
       SELECT r.id, b.id, $3, $4, $5 FROM resources r LEFT JOIN bookings b ON b.id = $2
       WHERE r.id = $1 AND r.type <> 'operator' RETURNING id`,
      [input.resource_id, input.booking_id ?? null, input.litres, input.cost, req.user.id]
    );
    if (!rows[0]) throw new UserError(404, 'Machine not found');
    res.status(201).json({ id: rows[0].id, ok: true });
  });

  router.get('/repairs', staff, async (req, res) => {
    const { rows } = await pool.query(`${SELECT_REPAIR} ORDER BY p.status = 'fixed', p.id DESC`);
    res.json(rows);
  });

  router.post('/repairs/:id/fix', staff, async (req, res) => {
    const repairId = readId(req.params.id, 'Repair record not found');
    await fixRepair(pool, { repairId, ...readInput(costInput, req.body) });
    res.json((await pool.query(`${SELECT_REPAIR} WHERE p.id = $1`, [repairId])).rows[0]);
  });

  // Only machines with an engine meter. Counting starts at the first job.
  router.get('/service-due', staff, async (req, res) => {
    const { rows } = await pool.query(
      `SELECT json_build_object('id', id, 'name', name) AS resource, hours AS hours_since_service, service_every,
              greatest(hours - service_every, 0) AS overdue_by
       FROM (SELECT id, name, service_every, greatest(coalesce(current_meter - last_service_meter, 0), 0) AS hours
             FROM resources WHERE service_every IS NOT NULL) r
       ORDER BY hours - service_every DESC, id`
    );
    res.json(rows);
  });

  router.post('/service-done', staff, async (req, res) => {
    const { resource_id, note, cost } = readInput(costInput.extend({ resource_id: id('Select a machine') }), req.body);
    await transaction(pool, async (db) => {
      const { rowCount } = await db.query(
        'UPDATE resources SET last_service_meter = current_meter WHERE id = $1 AND service_every IS NOT NULL',
        [resource_id]
      );
      if (rowCount === 0) throw new UserError(404, 'Machine not found');
      if (cost > 0) {
        await db.query(
          "INSERT INTO expenses (resource_id, kind, amount, spent_on, note, user_id) VALUES ($1, 'repair', $2, $3, $4, $5)",
          [resource_id, cost, todayInIndia(), note ? `Service: ${note}` : 'Service', req.user.id]
        );
      }
    });
    res.status(201).json({ ok: true });
  });

  router.get('/spare-parts', staff, async (req, res) => {
    res.json((await pool.query('SELECT id, name, stock, min_stock FROM spare_parts ORDER BY stock > min_stock, id')).rows);
  });

  router.patch('/spare-parts/:id', staff, async (req, res) => {
    const partId = readId(req.params.id, 'Part not found');
    const { stock } = readInput(stockInput, req.body);
    const { rows } = await pool.query(
      'UPDATE spare_parts SET stock = $2 WHERE id = $1 RETURNING id, name, stock, min_stock', [partId, stock]
    );
    if (!rows[0]) throw new UserError(404, 'Part not found');
    res.json(rows[0]);
  });

  return router;
}
