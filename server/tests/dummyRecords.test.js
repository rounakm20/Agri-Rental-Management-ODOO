import { afterAll, beforeAll, expect, test } from 'vitest';
import { createPool } from '../db/connection.js';
import { addDummyRecords, removeDummyRecords } from '../db/seedDummyRecords.js';
import { seedParts } from '../db/seedParts.js';
import { seedResources } from '../db/seedResources.js';
import { seedServices } from '../db/seedServices.js';
import { seedTools } from '../db/seedTools.js';
import { seedUsers } from '../db/seedUsers.js';
import { setupDatabase } from '../db/setupDatabase.js';
import { sendReply } from '../services/messages.js';

const TABLES = ['users', 'farmers', 'fields', 'bookings', 'schedule', 'job_details', 'bills', 'bill_items', 'payments', 'tickets',
  'ticket_notes', 'tools', 'tool_rentals', 'repairs', 'diesel', 'expenses', 'messages', 'resources', 'app_settings', 'spare_parts', 'files'];
let pool;

beforeAll(async () => {
  await setupDatabase(process.env.TEST_DATABASE_URL);
  pool = createPool(process.env.TEST_DATABASE_URL);
  await pool.query(`TRUNCATE ${TABLES.join(', ')}, services, land_units, service_needs, session, queue_moves CASCADE`);
  for (const seed of [seedUsers, seedServices, seedResources, seedTools, seedParts]) await seed(pool);
  // One real farmer with a real job tomorrow and a bill
  await pool.query(`
    INSERT INTO farmers (id, name, phone, village) VALUES (9001, 'Harish Sharma', '9826012345', 'Sanwer');
    INSERT INTO bookings (id, track_token, source, farmer_id, service_id, contact_name, village, wanted_on, price, status)
      VALUES (9001, 'real', 'call', 9001, 1, 'Harish Sharma', 'Sanwer', current_date + 1, 1000, 'scheduled');
    INSERT INTO schedule (resource_id, booking_id, kind, starts_at, ends_at)
      SELECT r, 9001, 'job', now() + interval '1 day', now() + interval '1 day 4 hours' FROM unnest(ARRAY[101, 201, 501]) r;
    INSERT INTO bills (farmer_id, season, public_token) VALUES (9001, 'winter-2026', 'real')`);
});

afterAll(() => pool?.end());

const everything = async () => {
  const found = {};
  for (const table of TABLES) found[table] = (await pool.query(`SELECT * FROM ${table} ORDER BY 1`)).rows;
  return found;
};
const count = async (sql) => (await pool.query(`SELECT count(*)::int AS n FROM ${sql}`)).rows[0].n;

test('300 dummy records fit the rules, come only once and leave nothing behind', async () => {
  const before = await everything();
  const added = await addDummyRecords(pool);
  expect(Object.values(added).reduce((sum, n) => sum + n, 0)).toBe(300);

  const full = await everything();
  expect(await addDummyRecords(pool)).toBe(null);
  expect(await everything()).toEqual(full);

  expect(full.messages).toEqual([]);
  // Two jobs of one machine or operator always have an hour between them
  expect(await count(`schedule a JOIN schedule b ON a.resource_id = b.resource_id AND a.id < b.id AND a.kind = 'job' AND b.kind = 'job'
    AND a.starts_at < b.ends_at + interval '1 hour' AND b.starts_at < a.ends_at + interval '1 hour'`)).toBe(0);
  // Nobody paid more than the bill, and a job is billed exactly when its status says so
  expect(await count(`bills b WHERE (SELECT coalesce(sum(amount), 0) FROM payments WHERE bill_id = b.id)
    > (SELECT coalesce(sum(amount), 0) FROM bill_items WHERE bill_id = b.id)`)).toBe(0);
  expect(await count("bookings b WHERE (status = 'billed') <> EXISTS (SELECT 1 FROM bill_items WHERE booking_id = b.id)")).toBe(0);
  expect(await count("bookings WHERE created_at > now() OR (status = 'requested' AND ticket_id IS NULL)")).toBe(0);
  expect(await count('job_details WHERE finished_at > now()')).toBe(0);

  expect(await removeDummyRecords(pool)).toBe(true);
  expect(await everything()).toEqual(before);
  expect(await removeDummyRecords(pool)).toBe(false);
});

test('with real WhatsApp a dummy customer still never gets a message', async () => {
  const before = process.env.MESSAGE_MODE;
  process.env.MESSAGE_MODE = 'whatsapp';
  try {
    for (const phone of ['9000000101', '9000000199', '9826012345']) await sendReply(pool, phone, 'Hello');
    const { rows } = await pool.query('SELECT status FROM messages ORDER BY id');
    expect(rows.map((m) => m.status)).toEqual(['saved', 'saved', 'queued']);
  } finally {
    process.env.MESSAGE_MODE = before ?? '';
    await pool.query('TRUNCATE messages');
  }
});
