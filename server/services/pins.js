import bcrypt from 'bcryptjs';
import { transaction } from '../db/transaction.js';
import { UserError } from './userError.js';

export const easyPin = (pin, phone) =>
  /^(\d)\1+$/.test(pin) || '01234567890'.includes(pin) || '09876543210'.includes(pin) || phone.includes(pin);

const START_PIN = 'start_pin_hash';

export const startPinHash = async (db) =>
  (await db.query('SELECT value FROM app_settings WHERE name = $1', [START_PIN])).rows[0]?.value ?? null;

// One PIN for new staff and operators, for whom the owner types no other. Whoever still has the
// old one gets the new one too. A PIN that the owner typed for one person stays.
export async function setStartPin(pool, pin) {
  if (easyPin(pin, '')) throw new UserError(400, 'This PIN is too easy to guess. Choose another one.');
  const hash = await bcrypt.hash(pin, 10);
  await transaction(pool, async (db) => {
    const oldHash = await startPinHash(db);
    await db.query(
      'INSERT INTO app_settings (name, value) VALUES ($1, $2) ON CONFLICT (name) DO UPDATE SET value = excluded.value',
      [START_PIN, hash]
    );
    await db.query('UPDATE users SET pin_hash = $1 WHERE must_change_pin AND pin_hash = $2', [hash, oldHash]);
  });
}

// Everyone changes their own PIN here. It logs them out on all other phones.
export async function changeOwnPin(pool, { user, sessionId, currentPin, newPin }) {
  const { rows } = await pool.query('SELECT pin_hash FROM users WHERE id = $1', [user.id]);
  const oldHash = rows[0].pin_hash;
  if (!(await bcrypt.compare(currentPin, oldHash))) throw new UserError(400, 'The current PIN is wrong');
  if (newPin === currentPin) throw new UserError(400, 'Choose a new PIN, not the same one');
  if (user.role !== 'farmer') {
    if (easyPin(newPin, user.phone)) throw new UserError(400, 'This PIN is too easy to guess. Choose another one.');
    const startHash = await startPinHash(pool);
    if (startHash && (await bcrypt.compare(newPin, startHash))) {
      throw new UserError(400, 'This is the starting PIN. Choose your own PIN.');
    }
  }
  const hash = await bcrypt.hash(newPin, 10);
  await transaction(pool, async (db) => {
    // The old hash is checked again, in case the owner reset the PIN at the same moment
    const { rowCount } = await db.query(
      'UPDATE users SET pin_hash = $2, must_change_pin = false WHERE id = $1 AND pin_hash = $3', [user.id, hash, oldHash]
    );
    if (rowCount === 0) throw new UserError(409, 'Your PIN was just changed. Please log in again.');
    await db.query("DELETE FROM session WHERE sess->>'userId' = $1 AND sid <> $2", [String(user.id), sessionId]);
  });
}
