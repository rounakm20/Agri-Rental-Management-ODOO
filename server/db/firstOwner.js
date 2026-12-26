import bcrypt from 'bcryptjs';
import { easyPin } from '../services/pins.js';
import { DUMMY_PIN, dummyTeam } from './seedDummyTeam.js';
import { demoUsers } from './seedUsers.js';

// The first owner comes from the host's settings, because signup makes only farmers.
// Once there is an owner, these settings do nothing.
export async function addFirstOwner(pool, { name, phone, pin }) {
  const found = await pool.query("SELECT 1 FROM users WHERE role = 'owner'");
  if (found.rowCount > 0) return false;
  if (!name?.trim() || !/^\d{10}$/.test(phone ?? '') || !/^\d{6}$/.test(pin ?? '')) {
    throw new Error('There is no owner yet. Set OWNER_NAME, OWNER_PHONE (10 digits) and OWNER_PIN (6 digits), then start again.');
  }
  if (easyPin(pin, phone)) throw new Error('OWNER_PIN is too easy to guess. Choose another one.');
  const { rowCount } = await pool.query(
    "INSERT INTO users (name, phone, role, pin_hash) VALUES ($1, $2, 'owner', $3) ON CONFLICT (phone) DO NOTHING",
    [name.trim(), phone, await bcrypt.hash(pin, 10)]
  );
  if (rowCount === 0) throw new Error('OWNER_PHONE already has another account. Use a different number.');
  return true;
}

// The demo PINs are public on GitHub
export async function checkNoDemoLogins(pool) {
  const known = [...demoUsers, ...dummyTeam.map(([name, phone, role]) => [name, phone, role, DUMMY_PIN])];
  for (const [name, phone, , pin] of known) {
    const { rows } = await pool.query('SELECT pin_hash FROM users WHERE phone = $1 AND active', [phone]);
    if (rows[0] && await bcrypt.compare(pin, rows[0].pin_hash)) {
      throw new Error(`This database has the demo login of ${name} with a known PIN. Use a new database for a real server.`);
    }
  }
}
