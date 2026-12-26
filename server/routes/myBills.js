import { Router } from 'express';
import { SELECT_BILL, withoutPhone } from '../db/selectBill.js';
import { allow } from '../middleware/allow.js';

export function myBillRoutes(pool) {
  const router = Router();

  // A bill is for a phone number, and there is no OTP. So it shows only when every
  // booking on it is in this account. See routes/myBookings.js.
  router.get('/', allow('farmer'), async (req, res) => {
    const { rows } = await pool.query(
      `${SELECT_BILL}
       WHERE EXISTS (SELECT 1 FROM bill_items WHERE bill_id = b.id)
         AND NOT EXISTS (
           SELECT 1 FROM bill_items bi LEFT JOIN bookings bk ON bk.id = bi.booking_id
           WHERE bi.bill_id = b.id AND bk.user_id IS DISTINCT FROM $1)
       ORDER BY b.id DESC`,
      [req.user.id]
    );
    res.json(rows.map(withoutPhone));
  });

  return router;
}
