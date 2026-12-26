import { Router } from 'express';
import { z } from 'zod';
import { SELECT_BILL } from '../db/selectBill.js';
import { transaction } from '../db/transaction.js';
import { allow } from '../middleware/allow.js';
import { todayInIndia } from '../services/days.js';
import { rupees } from '../services/messageTemplates.js';
import { publicLink, sendMessage } from '../services/messages.js';
import { readId, readInput } from '../services/readInput.js';
import { UserError } from '../services/userError.js';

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

export function billRoutes(pool) {
  const router = Router();
  router.use(allow('owner', 'staff'));

  const billId = (req) => readId(req.params.id, 'Bill not found');
  const findBill = async (db, id) => {
    const { rows } = await db.query(`${SELECT_BILL} WHERE b.id = $1`, [id]);
    if (!rows[0]) throw new UserError(404, 'Bill not found');
    return rows[0];
  };

  router.get('/', async (req, res) => {
    const { status = null, village = '' } = readInput(listInput, req.query);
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
    const { amount, method, paid_on } = readInput(paymentInput, req.body);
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

  // At most once a day for each bill, so nobody is reminded twice by a double click
  router.post('/:id/remind', async (req, res) => {
    const id = billId(req);
    await transaction(pool, async (db) => {
      await db.query('SELECT id FROM bills WHERE id = $1 FOR UPDATE', [id]);
      const { farmer, due, public_token } = await findBill(db, id);
      if (due <= 0) throw new UserError(400, 'This bill is already paid');
      const link = publicLink(`/bill/${public_token}`);
      const sent = await db.query(
        `SELECT 1 FROM messages WHERE template = 'payment_reminder' AND template_values->>'link' = $1 AND status <> 'failed'
           AND (created_at AT TIME ZONE 'Asia/Kolkata')::date = $2`,
        [link, todayInIndia()]
      );
      if (sent.rowCount > 0) throw new UserError(409, 'A reminder was already sent today');
      await sendMessage(db, farmer.phone, 'payment_reminder', { name: farmer.name, due: rupees(due), link });
    });
    res.sendStatus(204);
  });

  return router;
}
