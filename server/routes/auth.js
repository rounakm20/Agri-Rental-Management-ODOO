import { promisify } from 'node:util';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { allow } from '../middleware/allow.js';
import { COOKIE_NAME, cookieOptions } from '../middleware/auth.js';

const loginInput = z.object({
  phone: z.string().trim().regex(/^\d{10}$/),
  pin: z.string().trim().regex(/^\d{4,6}$/),
});

// Compared when the phone is unknown, so both cases take the same time
const unknownUserHash = bcrypt.hashSync('unknown', 10);

function checkLoginInput(req, res, next) {
  const input = loginInput.safeParse(req.body);
  if (!input.success) {
    return res.status(400).json({ error: 'Enter a 10-digit phone number and a 4 to 6 digit PIN' });
  }
  req.login = input.data;
  next();
}

export function authRoutes(pool) {
  const router = Router();

  const limitWrongPins = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => req.login.phone,
    message: { error: 'Too many wrong tries. Please try again after 15 minutes.' },
  });

  router.post('/login', checkLoginInput, limitWrongPins, async (req, res) => {
    const { phone, pin } = req.login;
    const { rows } = await pool.query('SELECT * FROM users WHERE phone = $1', [phone]);
    const user = rows[0];
    const pinIsRight = await bcrypt.compare(pin, user?.pin_hash ?? unknownUserHash);
    if (!user || !pinIsRight) return res.status(401).json({ error: 'Wrong phone number or PIN' });
    if (!user.active) return res.status(403).json({ error: 'This account is inactive' });

    // A new session id on every login, so an old one cannot be reused
    await promisify(req.session.regenerate).call(req.session);
    req.session.userId = user.id;
    await promisify(req.session.save).call(req.session);
    res.json({ id: user.id, name: user.name, phone: user.phone, role: user.role, active: user.active });
  });

  router.get('/me', allow(), (req, res) => res.json(req.user));

  router.post('/logout', async (req, res) => {
    await promisify(req.session.destroy).call(req.session);
    res.clearCookie(COOKIE_NAME, cookieOptions());
    res.sendStatus(204);
  });

  return router;
}
