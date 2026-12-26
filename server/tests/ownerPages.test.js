import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { createApp } from '../app.js';
import { createPool } from '../db/connection.js';
import { seedParts } from '../db/seedParts.js';
import { seedResources } from '../db/seedResources.js';
import { seedServices } from '../db/seedServices.js';
import { seedUsers } from '../db/seedUsers.js';
import { setupDatabase } from '../db/setupDatabase.js';
import { addDays, todayInIndia } from '../services/days.js';
import { periodStart } from '../services/report.js';

const today = todayInIndia();
let pool;
let server;
let base;
const cookies = {};

beforeAll(async () => {
  process.env.SESSION_SECRET ||= 'test-secret';
  await setupDatabase(process.env.TEST_DATABASE_URL);
  pool = createPool(process.env.TEST_DATABASE_URL);
});

beforeEach(async () => {
  server?.close();
  await pool.query('TRUNCATE users, session, tickets, bookings, fields, farmers, services, land_units, resources, spare_parts CASCADE');
  await seedUsers(pool);
  await seedServices(pool);
  await seedResources(pool);
  await seedParts(pool);
  server = createApp(pool).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}/api`;
  for (const [who, phone, pin] of [
    ['owner', '9000000001', '1111'], ['staff', '9000000002', '2222'], ['ramesh', '9000000003', '3333'],
  ]) {
    cookies[who] = (await login(phone, pin)).cookie;
  }
});

afterAll(async () => {
  server?.close();
  await pool?.end();
});

async function call(who, method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookies[who] && { Cookie: cookies[who] }) },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null, cookie: res.headers.get('set-cookie')?.split(';')[0] };
}
const login = (phone, pin) => call(null, 'POST', '/login', { phone, pin });
const owner = (method, path, body) => call('owner', method, path, body);

// A finished and billed job: hours long, some days ago, on these machines
let farmerNo = 0;
async function work({ hours, daysAgo = 0, resources, amount, started = true, village = 'Sanwer' }) {
  farmerNo += 1;
  const one = async (sql, values) => (await pool.query(sql, values)).rows[0].id;
  const phone = String(9100000000 + farmerNo);
  const farmer = await one("INSERT INTO farmers (name, phone, village) VALUES ('F', $1, $2) RETURNING id", [phone, village]);
  const id = await one(
    `INSERT INTO bookings (track_token, source, farmer_id, service_id, contact_name, village, wanted_on, price, status)
     VALUES ($1, 'call', $2, 2, 'F', $3, now(), 900, $4) RETURNING id`,
    [phone, farmer, village, started ? 'billed' : 'scheduled']
  );
  await pool.query(
    `INSERT INTO schedule (resource_id, booking_id, kind, starts_at, ends_at)
     SELECT unnest($1::int[]), $2, 'job', now() - $3::int * interval '1 day' - $4::numeric * interval '1 hour' - interval '1 minute',
            now() - $3::int * interval '1 day' - interval '1 minute'`,
    [resources, id, daysAgo, hours]
  );
  if (!started) return;
  await pool.query("INSERT INTO job_details (booking_id, start_meter, finished_at) VALUES ($1, 0, now() - $2::int * interval '1 day')", [id, daysAgo]);
  const bill = await one("INSERT INTO bills (farmer_id, season, public_token) VALUES ($1, 'winter-2026', $2) RETURNING id", [farmer, phone]);
  await pool.query(
    "INSERT INTO bill_items (bill_id, booking_id, label, quantity, unit, price, amount, done_on) VALUES ($1, $2, 'x', 1, 'acre', 900, $3, $4)",
    [bill, id, amount, addDays(today, -daysAgo)]
  );
  return bill;
}

test('insights count started work and label it for the chosen period', async () => {
  await work({ hours: 70, daysAgo: 1, resources: [101, 301], amount: 900 });
  await work({ hours: 20, daysAgo: 20, resources: [102], amount: 900 });
  await work({ hours: 30, daysAgo: 2, resources: [401], started: false });
  const week = (await owner('GET', '/insights?days=7')).data;
  const label = (list, id) => list.find((r) => r.id === id);
  expect(week).toHaveLength(5);
  expect(label(week, 101)).toEqual({ id: 101, name: expect.any(String), type: 'tractor', days_used: 1, hours_used: 70, label: 'overused' });
  expect(label(week, 102)).toMatchObject({ hours_used: 0, days_used: 0, label: 'idle' });
  expect(label(week, 401)).toMatchObject({ hours_used: 0 }); // only a plan
  const month = (await call('staff', 'GET', '/insights')).data;
  expect(label(month, 101).label).toBe('normal');
  expect(label(month, 102)).toMatchObject({ hours_used: 20, label: 'idle' });
  expect((await owner('GET', '/insights?days=0')).status).toBe(400);
});

test('periods', () => {
  expect(periodStart('today', '2026-12-26')).toBe('2026-12-26');
  expect(['2026-12-21', '2026-12-26', '2026-12-27'].map((d) => periodStart('week', d))).toEqual(Array(3).fill('2026-12-21'));
  expect(['2026-12-26', '2027-05-31', '2027-06-01', '2026-10-31'].map((d) => periodStart('season', d)))
    .toEqual(['2026-11-01', '2026-11-01', '2027-06-01', '2026-06-01']);
});

test('the dashboard adds up income, cost and unpaid money', async () => {
  const empty = { income: 0, cost: 0, pending: 0, jobs_done: 0, by_machine: [], by_village: [] };
  expect((await owner('GET', '/dashboard')).data).toEqual(empty);

  const bill = await work({ hours: 3, resources: [101, 301], amount: 2700 });
  await work({ hours: 4, resources: [102, 201], amount: 4000, village: 'Hatod' });
  await pool.query("INSERT INTO payments (bill_id, amount, method, paid_on) VALUES ($1, 700, 'cash', now())", [bill]);
  await owner('POST', '/diesel', { resource_id: 101, litres: 10, cost: 950 });
  await owner('POST', '/expenses', { resource_id: 301, kind: 'emi', amount: 5000, spent_on: today });
  await owner('POST', '/expenses', { resource_id: 301, kind: 'emi', amount: 9999, spent_on: '2020-01-01' });
  const { id } = (await owner('POST', '/breakdowns', { resource_id: 401, note: 'Belt' })).data;
  await owner('POST', `/repairs/${id}/fix`, { cost: 650 });

  const { data } = await owner('GET', '/dashboard?period=today');
  expect(data).toMatchObject({ income: 6700, cost: 6600, pending: 6000, jobs_done: 2 });
  // The drill earns for drill work, the tractor for rotavator work
  expect(data.by_machine.map((m) => [m.id, m.income, m.cost, m.hours_used])).toEqual([
    [102, 4000, 0, 4], [301, 2700, 5000, 3], [101, 0, 950, 3], [401, 0, 650, 0], [201, 0, 0, 4],
  ]);
  expect(data.by_village).toEqual([{ village: 'Hatod', pending: 4000 }, { village: 'Sanwer', pending: 2000 }]);
  expect((await owner('GET', '/dashboard?period=year')).status).toBe(400);
});

test('a new operator can log in and be put on the schedule', async () => {
  await owner('PUT', '/start-pin', { pin: '5829' });
  const made = await owner('POST', '/users', { name: 'Suresh', phone: '9000000009', role: 'operator', active: true });
  expect(made.status).toBe(201);
  expect(made.data).toEqual({ id: expect.any(Number), name: 'Suresh', phone: '9000000009', role: 'operator', active: true, must_change_pin: true });
  expect((await login('9000000009', '5829')).status).toBe(200);
  const operators = async () => (await owner('GET', '/resources')).data.filter((r) => r.type === 'operator').map((r) => r.name);
  expect(await operators()).toEqual(['Ramesh Yadav', 'Mahesh Choudhary', 'Suresh']);
  await owner('PATCH', `/users/${made.data.id}`, { name: 'Suresh Patel' });
  expect(await operators()).toContain('Suresh Patel');
  await owner('PATCH', `/users/${made.data.id}`, { active: false });
  expect(await operators()).toHaveLength(2);
  expect((await login('9000000009', '5829')).status).toBe(403);
  await owner('PATCH', `/users/${made.data.id}`, { active: true });
  expect(await operators()).toContain('Suresh Patel');
  expect((await owner('POST', '/users', { name: 'Other', phone: '9000000009', role: 'staff' })).status).toBe(409);
});

test('an operator with jobs cannot be switched off', async () => {
  await work({ hours: 1, resources: [101, 501], started: false });
  const ramesh = (await owner('GET', '/users')).data.find((u) => u.name === 'Ramesh Yadav');
  expect((await owner('PATCH', `/users/${ramesh.id}`, { active: false })).status).toBe(409);
  expect((await call('ramesh', 'GET', '/me')).status).toBe(200);
});

test('a new PIN works at once and logs the person out', async () => {
  const users = (await owner('GET', '/users')).data;
  const id = (name) => users.find((u) => u.name.startsWith(name)).id;
  await owner('PUT', '/start-pin', { pin: '7391' });
  await owner('PATCH', `/users/${id('Sunita')}`, { reset_pin: true });
  expect((await call('staff', 'GET', '/me')).status).toBe(401);
  expect((await login('9000000002', '2222')).status).toBe(401);
  expect((await login('9000000002', '7391')).status).toBe(200);
  // Nobody else can become an owner, not even straight in the database
  const second = { name: 'Bina', phone: '9000000008' };
  expect((await owner('POST', '/users', { ...second, role: 'owner' })).status).toBe(400);
  expect((await owner('PATCH', `/users/${id('Sunita')}`, { role: 'owner' })).status).toBe(400);
  await expect(pool.query("INSERT INTO users (name, phone, role, pin_hash) VALUES ('B', '9000000008', 'owner', 'x')")).rejects.toThrow('one_owner');
  // The owner stays an active owner
  expect((await owner('PATCH', `/users/${id('Rajesh')}`, { active: false })).status).toBe(400);
  expect((await owner('PATCH', `/users/${id('Rajesh')}`, { role: 'staff' })).status).toBe(400);
  expect((await owner('PATCH', `/users/${id('Rajesh')}`, { reset_pin: true })).status).toBe(400);
  expect((await owner('GET', '/me')).status).toBe(200);
  expect((await owner('PATCH', '/users/9999', { name: 'Asha' })).status).toBe(404);
});

test('farmers are not in the user list and cannot be made staff', async () => {
  const farmer = (await call(null, 'POST', '/signup', { name: 'Meena', phone: '9826099999', village: 'Hatod', pin: '4321' })).data;
  expect((await owner('GET', '/users')).data).toHaveLength(4);
  expect((await owner('PATCH', `/users/${farmer.id}`, { role: 'staff' })).status).toBe(404);
  expect((await owner('POST', '/users', { name: 'Asha', phone: '9000000008', role: 'farmer' })).status).toBe(400);
});

test('prices and land units reach the rent form', async () => {
  expect((await owner('PATCH', '/services/2', { price: 950 })).data).toMatchObject({ id: 2, price: 950 });
  expect((await call(null, 'GET', '/public/services')).data[1].price).toBe(950);
  expect((await owner('PATCH', '/services/2', { price: 0 })).status).toBe(400);
  expect((await owner('PATCH', '/services/99', { price: 5 })).status).toBe(404);

  await owner('PUT', '/land-units', { district: 'indore', unit: 'Bigha', acres_per_unit: 0.6 });
  await owner('PUT', '/land-units', { district: 'Ujjain', unit: 'bigha', acres_per_unit: 0.5 });
  const units = (await call(null, 'GET', '/public/land-units')).data;
  expect(units[0]).toEqual({ district: 'Indore', unit: 'bigha', acres_per_unit: 0.6 });
  expect(units).toContainEqual({ district: 'Ujjain', unit: 'bigha', acres_per_unit: 0.5 });
  expect((await owner('DELETE', '/land-units/Ujjain/bigha')).status).toBe(204);
  expect((await owner('DELETE', '/land-units/Ujjain/bigha')).status).toBe(404);
  expect((await owner('POST', '/expenses', { resource_id: 501, kind: 'emi', amount: 5, spent_on: today })).status).toBe(400);
});

test('owner pages are only for the owner', async () => {
  for (const [method, path] of [
    ['GET', '/dashboard'], ['GET', '/users'], ['POST', '/users'], ['PATCH', '/users/1'], ['GET', '/services'],
    ['PATCH', '/services/1'], ['GET', '/land-units'], ['PUT', '/land-units'], ['DELETE', '/land-units/a/b'], ['POST', '/expenses'],
    ['GET', '/start-pin'], ['PUT', '/start-pin'], ['GET', '/machines'], ['GET', '/machine-types'], ['POST', '/machines'],
    ['PATCH', '/machines/1'], ['POST', '/tools'],
  ]) {
    for (const who of ['staff', 'ramesh']) expect((await call(who, method, path)).status, `${who} ${path}`).toBe(403);
    expect((await call('nobody', method, path)).status).toBe(401);
  }
  expect((await call('ramesh', 'GET', '/insights')).status).toBe(403);
});
