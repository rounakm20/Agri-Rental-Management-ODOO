import { Router } from 'express';
import { z } from 'zod';
import { SELECT_BILL } from '../db/selectBill.js';
import { transaction } from '../db/transaction.js';
import { allow } from '../middleware/allow.js';
import { UserError } from '../services/userError.js';

const todayInIndia = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const listInput = z.object({
  status: z.enum(['due', 'paid'], { error: 'Wrong filter' }).optional(),
  village: z.string({ error: 'Wrong filter' }).trim().optional(),
});
const amountError = 'Enter a valid amount';
const paymentInput = z.object({
  amount: z.number({ error: amountError }).min(1, { error: amountError }).max(100_000_000, { error: amountError })
    .refine((n) => Number(n.toFixed(2)) === n, { error: amountError }),
  method: z.enum(['cash', 'upi'], { error: 'Choose cash or UPI' }),
  paid_on: z.iso.date({ error: 'Choose a date' }).default(todayInIndia)
    .refine((day) => day <= todayInIndia(), { error: 'The date cannot be in the future' }),
});

function read(schema, value) {
  const input = schema.safeParse(value ?? {});
  if (!input.success) throw new UserError(400, input.error.issues[0].message);
  return input.data;
}

export function billRoutes(pool) {
  const router = Router();
  router.use(allow('owner', 'staff'));

  const billId = (req) => {
    const id = z.coerce.number().pipe(z.int32().positive()).safeParse(req.params.id);
    if (!id.success) throw new UserError(404, 'Bill not found');
    return id.data;
  };
  const findBill = async (db, id) => {
    const { rows } = await db.query(`${SELECT_BILL} WHERE b.id = $1`, [id]);
    if (!rows[0]) throw new UserError(404, 'Bill not found');
    return rows[0];
  };

  router.get('/', async (req, res) => {
    const { status = null, village = '' } = read(listInput, req.query);
    const { rows } = await pool.query(
      `${SELECT_BILL}
       WHERE ($1::text IS NULL OR (i.total > p.paid) = ($1 = 'due'))
         AND ($2 = '' OR lower(f.village) = lower($2))
       ORDER BY due DESC, b.id DESC`,
      [status, village]
    );
    res.json(rows);
  });

  router.get('/:id', async (req, res) => res.json(await findBill(pool, billId(req))));

  router.post('/:id/payments', async (req, res) => {
    const id = billId(req);
    const { amount, method, paid_on } = read(paymentInput, req.body);
    const bill = await transaction(pool, async (db) => {
      // Locked first, so two payments at the same moment cannot go over the due amount
      await db.query('SELECT id FROM bills WHERE id = $1 FOR UPDATE', [id]);
      const { due } = await findBill(db, id);
      if (amount > due) throw new UserError(400, `Amount cannot be more than the due ₹${due}`);
      await db.query(
        'INSERT INTO payments (bill_id, amount, method, paid_on, user_id) VALUES ($1, $2, $3, $4, $5)',
        [id, amount, method, paid_on, req.user.id]
      );
      return findBill(db, id);
    });
    res.json(bill);
  });

  return router;
}
