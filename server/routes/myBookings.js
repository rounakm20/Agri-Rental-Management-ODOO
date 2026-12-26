import { Router } from 'express';
import { z } from 'zod';
import { addressOf } from '../db/address.js';
import { TRACK_COLUMNS, TRACK_TABLES } from '../db/selectTrack.js';
import { allow } from '../middleware/allow.js';

const addInput = z.object({ track_token: z.string().trim().min(1).max(100) });

export function myBookingRoutes(pool) {
  const router = Router();
  router.use(allow('farmer'));

  // Only bookings that belong to this account. Never searched by phone number:
  // there is no OTP, so an account does not prove whose number it is.
  router.get('/', async (req, res) => {
    const { rows } = await pool.query(
      `SELECT b.track_token, ${addressOf('b')} AS address, ${TRACK_COLUMNS} FROM ${TRACK_TABLES}
       WHERE b.user_id = $1 ORDER BY b.id DESC`,
      [req.user.id]
    );
    res.json(rows);
  });

  // Adds a booking made without login. The secret track link is the proof, because
  // booking numbers follow each other and are easy to guess. It adds the whole request.
  router.post('/', async (req, res) => {
    const input = addInput.safeParse(req.body ?? {});
    if (!input.success) return res.status(400).json({ error: 'Enter the track link' });

    const { rows } = await pool.query(
      `UPDATE bookings b SET user_id = $1
       FROM farmers f, bookings chosen
       WHERE chosen.track_token = $2 AND b.farmer_id = chosen.farmer_id
         AND (b.id = chosen.id OR (b.ticket_id = chosen.ticket_id AND b.source = chosen.source))
         AND f.id = b.farmer_id AND f.phone = $3
         AND (b.user_id IS NULL OR b.user_id = $1)
       RETURNING b.booking_no`,
      [req.user.id, input.data.track_token, req.user.phone]
    );
    if (!rows[0]) {
      return res.status(404).json({ error: 'No booking with this link was found for your phone number' });
    }
    res.json({ booking_no: rows.map((row) => row.booking_no).sort().join(', ') });
  });

  return router;
}
