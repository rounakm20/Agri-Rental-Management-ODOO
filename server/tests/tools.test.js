import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { createApp } from '../app.js';
import { createPool } from '../db/connection.js';
import { seedServices } from '../db/seedServices.js';
import { seedTools } from '../db/seedTools.js';
import { seedUsers } from '../db/seedUsers.js';
import { setupDatabase } from '../db/setupDatabase.js';
import { addDays, todayInIndia } from '../services/days.js';

const today = todayInIndia();
let pool;
let server;
let base;
let farmer;
const cookies = {};

beforeAll(async () => {
  process.env.SESSION_SECRET ||= 'test-secret';
  await setupDatabase(process.env.TEST_DATABASE_URL);
  pool = createPool(process.env.TEST_DATABASE_URL);
  await pool.query('TRUNCATE users, session CASCADE');
  await seedUsers(pool);
});

beforeEach(async () => {
  server?.close();
  await pool.query('TRUNCATE tools, tickets, bookings, fields, farmers, services, land_units CASCADE');
  await seedServices(pool);
  await seedTools(pool);
  server = createApp(pool).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}/api`;
  for (const [who, phone, pin] of [['staff', '9000000002', '2222'], ['operator', '9000000003', '3333']]) {
    cookies[who] ??= (await call(null, 'POST', '/login', { phone, pin })).cookie;
  }
  farmer = (await staff('POST', '/farmers', { name: 'Harish Sharma', phone: '9826012345', village: 'Sanwer' })).data;
});

afterAll(async () => {
  server?.close();
  await pool?.end();
});

async function call(who, method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(who && { Cookie: cookies[who] }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
}
const staff = (method, path, body) => call('staff', method, path, body);
const give = (changes) => staff('POST', '/tool-rentals', { tool_id: 1, farmer_id: farmer.id, days: 1, condition_out: 'Good', ...changes });
const giveBack = (id, body = {}) => staff('POST', `/tool-rentals/${id}/return`, body);
const tool = async (id) => (await staff('GET', '/tools')).data.find((t) => t.id === id);

test('1 day, 3 days late and ₹400 damage: ₹1,200 on the bill and ₹600 back', async () => {
  const given = await give();
  expect(given.status).toBe(201);
  expect(given.data).toEqual({
    id: 1, code: 'T-01', name: 'Battery Sprayer 16L #1', kind: 'Sprayer', status: 'out',
    rental: {
      id: expect.any(Number), farmer: { id: farmer.id, name: 'Harish Sharma', phone: '9826012345' },
      taken_on: today, due_on: addDays(today, 1), late_days: 0, condition_out: 'Good',
      hours: null, due_at: null, is_late: false,
    },
  });
  await pool.query('UPDATE tool_rentals SET taken_on = taken_on - 4, due_on = due_on - 4');
  expect((await tool(1)).rental.late_days).toBe(3);

  const { id } = given.data.rental;
  expect((await giveBack(id, { condition_in: 'Scratched', damage_amount: 400 })).data).toEqual({
    rent: 300, late_days: 3, late_hours: 0, late_fee: 900, damage: 400, deposit_back: 600, bill_amount: 1200,
  });
  expect((await giveBack(id)).status).toBe(409);
  const [bill] = (await staff('GET', '/bills')).data;
  expect(bill.total).toBe(1200);
  expect(bill.items[0]).toMatchObject({ label: 'Battery Sprayer 16L #1 (1 day, 3 late)', quantity: 4, unit: 'day', price: 300, amount: 1200 });
  expect(await tool(1)).toMatchObject({ status: 'in', rental: null });
});

test('damage above the deposit goes on the bill, and a broken tool waits for repair', async () => {
  const { id } = (await give({ days: 2 })).data.rental;
  expect((await giveBack(id, { condition_in: 'Broken pump', damage_amount: 1500 })).data).toMatchObject({
    rent: 600, late_fee: 0, deposit_back: 0, bill_amount: 1100,
  });
  expect((await tool(1)).status).toBe('broken');
  expect((await give()).status).toBe(409);
  expect((await staff('POST', '/tools/1/fixed')).data.status).toBe('in');
  expect((await give()).status).toBe(201);
});

test('two people giving one tool at the same moment: only one works', async () => {
  const all = await Promise.all([1, 2, 3, 4].map(() => give()));
  expect(all.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
});

test('a tool booking goes in progress and then billed', async () => {
  const booking = (await staff('POST', '/bookings', { farmer_id: farmer.id, service_id: 4, wanted_on: today, days: 2 })).data;
  const other = (await staff('POST', '/farmers', { name: 'Meena', phone: '9826099999', village: 'Hatod' })).data;
  expect((await give({ farmer_id: other.id, booking_id: booking.id })).status).toBe(400);
  const { rental } = (await give({ days: 2, booking_id: booking.id })).data;
  const status = async () => (await staff('GET', `/bookings/${booking.id}`)).data.status;
  expect(await status()).toBe('in_progress');
  expect((await give({ tool_id: 2, booking_id: booking.id })).status).toBe(409);
  await giveBack(rental.id);
  expect(await status()).toBe('billed');
});

test('wrong input and other roles are refused', async () => {
  for (const wrong of [{ days: 0 }, { farmer_id: 999 }, { booking_id: 999 }]) expect((await give(wrong)).status).toBe(400);
  expect((await give({ tool_id: 999 })).status).toBe(404);
  const { id } = (await give()).data.rental;
  expect((await giveBack(id, { damage_amount: -1 })).status).toBe(400);
  expect((await giveBack(999)).status).toBe(404);
  for (const [method, path] of [['GET', '/tools'], ['POST', '/tool-rentals'], ['POST', `/tool-rentals/${id}/return`], ['POST', '/tools/1/fixed']]) {
    expect((await call('operator', method, path)).status).toBe(403);
    expect((await call(null, method, path)).status).toBe(401);
  }
});
