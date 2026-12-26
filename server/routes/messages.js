import { Router } from 'express';
import { z } from 'zod';
import { allow } from '../middleware/allow.js';
import { farmerInput } from '../services/farmerInput.js';
import { receiveMessage } from '../services/incoming.js';
import { isRealMode } from '../services/messages.js';
import { readInput } from '../services/readInput.js';
import { UserError } from '../services/userError.js';

const testInput = z.object({
  phone: farmerInput.phone,
  text: z.string({ error: 'Write a message' }).trim().min(1, { error: 'Write a message' }).max(1000, { error: 'This text is too long' }),
  option_id: z.string().max(200).nullish(),
});

export function messageRoutes(pool) {
  const router = Router();
  const staff = allow('owner', 'staff');

  // The latest 500, oldest first
  router.get('/messages', staff, async (req, res) => {
    const { rows } = await pool.query(
      `SELECT m.id, m.phone, coalesce(f.name, c.name, 'Unknown') AS name, m.text, m.direction, m.status, m.error, m.options, m.created_at
       FROM (SELECT * FROM messages ORDER BY id DESC LIMIT 500) m
       LEFT JOIN farmers f ON f.phone = m.phone
       LEFT JOIN bot_chats c ON c.phone = m.phone
       ORDER BY m.id`
    );
    res.json(rows);
  });

  router.get('/message-mode', staff, (req, res) => res.json({ mode: isRealMode() ? 'whatsapp' : 'fake' }));

  // In fake mode staff can write as the farmer, to try the booking chat
  router.post('/messages/test', staff, async (req, res) => {
    if (isRealMode()) throw new UserError(409, 'Test messages work only in fake mode');
    const { phone, text, option_id } = readInput(testInput, req.body);
    await receiveMessage(pool, { phone, text, optionId: option_id });
    res.status(201).json({ ok: true });
  });

  return router;
}
