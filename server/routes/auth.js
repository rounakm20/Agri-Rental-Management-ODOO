import { promisify } from 'node:util';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { loggedIn } from '../middleware/allow.js';
import { COOKIE_NAME, cookieOptions } from '../middleware/auth.js';
import { farmerInput } from '../services/farmerInput.js';
import { changeOwnPin } from '../services/pins.js';
import { readInput } from '../services/readInput.js';

const loginInput = z.object({
  phone: z.string().trim().regex(/^\d{10}$/),
  pin: z.string().trim().regex(/^\d{4,6}$/),
  role: z.enum(['farmer', 'staff', 'operator', 'owner']).optional(), // what the person picked
});

const signupInput = z.object({
  ...farmerInput,
  pin: z.string({ error: 'Choose a 4 to 6 digit PIN' }).trim()
    .regex(/^\d{4,6}$/, { error: 'Choose a 4 to 6 digit PIN' }),
});

const pinError = 'PIN must be 4 to 6 digits';
const pin = z.string({ error: pinError }).trim().regex(/^\d{4,6}$/, { error: pinError });
const changePinInput = z.object({ current_pin: pin, new_pin: pin });

// Only farmers have a village. must_change_pin is there only while someone has the starting PIN.
const publicUser = ({ id, name, phone, role, active, village, must_change_pin }) => ({
  id, name, phone, role, active, ...(role === 'farmer' && { village }), ...(must_change_pin && { must_change_pin }),
});

// A new session id on every login, so an old one cannot be reused
async function startSession(req, userId) {
  await promisify(req.session.regenerate).call(req.session);
  req.session.userId = userId;
  await promisify(req.session.save).call(req.session);
}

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

function checkSignupInput(req, res, next) {
  const input = signupInput.safeParse(req.body ?? {});
  if (!input.success) return res.status(400).json({ error: input.error.issues[0].message });
  req.signup = input.data;
  next();
}

export function authRoutes(pool) {
  const router = Router();

  // LOGIN_LOCK=off lets people try as often as they like, for a demo. Without it the lock is on.
  const lockIsOff = () => process.env.LOGIN_LOCK === 'off';

  const limitWrongPins = rateLimit({
    skip: lockIsOff,
    windowMs: 15 * 60 * 1000,
    limit: 5,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => req.login.phone,
    message: { error: 'Too many wrong tries. Please try again after 15 minutes.' },
  });

  // Stops one address from trying a common PIN on many numbers. An office shares one address.
  const limitWrongPinsByAddress = rateLimit({
    skip: lockIsOff,
    windowMs: 15 * 60 * 1000,
    limit: 30,
    skipSuccessfulRequests: true,
    message: { error: 'Too many wrong tries. Please try again after 15 minutes.' },
  });

  router.post('/login', checkLoginInput, limitWrongPinsByAddress, limitWrongPins, async (req, res) => {
    const { phone, pin, role } = req.login;
    const { rows } = await pool.query('SELECT * FROM users WHERE phone = $1', [phone]);
    const user = rows[0];
    const pinIsRight = await bcrypt.compare(pin, user?.pin_hash ?? unknownUserHash);
    if (!user || !pinIsRight) return res.status(401).json({ error: 'Wrong phone number or PIN' });
    if (!user.active) return res.status(403).json({ error: 'This account is inactive' });
    // Only a check of the choice. What a user may do always comes from the saved role.
    if (role && role !== user.role) return res.status(409).json({ error: 'This number has a different role' });

    await startSession(req, user.id);
    res.json(publicUser(user));
  });

  // Also stops someone from testing many numbers to see which have an account
  const limitSignups = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 20,
    message: { error: 'Too many tries. Please try again after 10 minutes.' },
  });

  // Always makes a farmer. Staff accounts are never made here.
  router.post('/signup', checkSignupInput, limitSignups, async (req, res) => {
    const { name, phone, village, pin } = req.signup;
    const { rows } = await pool.query(
      `INSERT INTO users (name, phone, village, role, pin_hash) VALUES ($1, $2, $3, 'farmer', $4)
       ON CONFLICT (phone) DO NOTHING RETURNING *`,
      [name, phone, village, await bcrypt.hash(pin, 10)]
    );
    if (!rows[0]) {
      return res.status(409).json({ error: 'This number already has an account. Please log in.' });
    }
    await startSession(req, rows[0].id);
    res.status(201).json(publicUser(rows[0]));
  });

  router.get('/me', loggedIn, (req, res) => res.json(publicUser(req.user)));

  const limitPinChanges = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => String(req.user.id),
    message: { error: 'Too many wrong tries. Please try again after 15 minutes.' },
  });

  router.post('/change-pin', loggedIn, limitPinChanges, async (req, res) => {
    const { current_pin, new_pin } = readInput(changePinInput, req.body);
    await changeOwnPin(pool, { user: req.user, sessionId: req.sessionID, currentPin: current_pin, newPin: new_pin });
    res.json(publicUser({ ...req.user, must_change_pin: false }));
  });

  router.post('/logout', async (req, res) => {
    await promisify(req.session.destroy).call(req.session);
    res.clearCookie(COOKIE_NAME, cookieOptions());
    res.sendStatus(204);
  });

  return router;
}
