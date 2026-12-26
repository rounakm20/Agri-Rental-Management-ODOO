import { createPool } from './connection.js';
import { DUMMY_PIN, dummyTeam, seedDummyTeam } from './seedDummyTeam.js';

// Everyone can read this PIN on GitHub, so it must never reach a real server
const { hostname } = new URL(process.env.DATABASE_URL ?? 'postgres://missing');
if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
  console.error('The dummy team is only for a database on this laptop');
  process.exit(1);
}

const pool = createPool(process.env.DATABASE_URL);
await seedDummyTeam(pool);
await pool.end();
console.table(dummyTeam.map(([name, phone, role]) => ({ name, role, phone, pin: DUMMY_PIN })));
