import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { createApp } from '../app.js';
import { createPool } from '../db/connection.js';
import { seedParts } from '../db/seedParts.js';
import { seedResources } from '../db/seedResources.js';
import { seedServices } from '../db/seedServices.js';
import { seedUsers } from '../db/seedUsers.js';
import { setupDatabase } from '../db/setupDatabase.js';
import { addDays, todayInIndia } from '../services/days.js';

const HOUR = 60 * 60 * 1000;
const today = todayInIndia();
const DRILL = [101, 301, 501]; // tractor, seed drill, Ramesh
let pool;
let server;
let base;
let farmer;
let field;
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
  await pool.query('TRUNCATE tickets, bookings, fields, farmers, services, land_units, resources, spare_parts CASCADE');
  await seedServices(pool);
  await seedResources(pool);
  await seedParts(pool);
  server = createApp(pool).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}/api`;
  for (const [who, phone, pin] of [
    ['staff', '9000000002', '2222'], ['ramesh', '9000000003', '3333'], ['mahesh', '9000000004', '4444'],
  ]) {
    cookies[who] ??= (await call(null, 'POST', '/login', { phone, pin })).cookie;
  }
  farmer = (await staff('POST', '/farmers', { name: 'Harish Sharma', phone: '9826012345', village: 'Sanwer' })).data;
  field = (await staff('POST', `/farmers/${farmer.id}/fields`, { name: 'North', district: 'Indore', unit: 'bigha', amount: 5 })).data;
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
const time = (hours) => new Date(Date.now() + hours * HOUR).toISOString();
const book = async () => (await staff('POST', '/bookings', { farmer_id: farmer.id, field_id: field.id, service_id: 2, wanted_on: today })).data.id;
const plan = (id, from, to, resource_ids = DRILL) => staff('POST', '/jobs', { booking_id: id, resource_ids, start: time(from), end: time(to) });
const planned = async (...args) => {
  const id = await book();
  expect((await plan(id, ...args)).status).toBe(201);
  return id;
};
const booking = async (id) => (await staff('GET', `/bookings/${id}`)).data;
const breakdown = (body, who = 'staff') => call(who, 'POST', '/breakdowns', { resource_id: 101, note: 'Gearbox', ...body });
const start = (id, start_meter = 100) => call('ramesh', 'POST', `/jobs/${id}/start`, { start_meter });
const finish = async (id, values) => {
  const body = new FormData();
  for (const [key, value] of Object.entries({ acres: '3', ...values })) body.append(key, value);
  return (await fetch(`${base}/jobs/${id}/finish`, { method: 'POST', headers: { Cookie: cookies.ramesh }, body })).json();
};

test('a breakdown puts coming jobs back at their old place and blocks the machine until tomorrow ends', async () => {
  const first = await planned(3, 4);
  const waiting = await book();
  const far = await planned(24 * 5, 24 * 5 + 1);

  expect((await breakdown()).status).toBe(201);
  for (const id of [first, far]) expect(await booking(id)).toMatchObject({ status: 'confirmed', starts_at: null, resources: [] });
  const queue = (await staff('GET', '/bookings?status=confirmed')).data.map((b) => b.id);
  expect(queue.indexOf(first)).toBeLessThan(queue.indexOf(waiting));

  const { rows } = await pool.query("SELECT resource_id, kind, note, ends_at FROM schedule");
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ resource_id: 101, kind: 'repair', note: 'Gearbox' });
  expect(rows[0].ends_at).toEqual(new Date(`${addDays(today, 2)}T00:00:00+05:30`));
  expect((await plan(first, 5, 6)).status).toBe(409);
  expect((await plan(first, 5, 6, [102, 301, 501])).status).toBe(201); // the other tractor

  const due = (await staff('GET', '/follow-ups')).data;
  expect(due).toHaveLength(2);
  expect(due[0].last_note).toMatch(/broke down, so DR-\d+ is back in the queue/);
});

test('fixing frees the machine at once and keeps the cost', async () => {
  const { id } = (await breakdown()).data;
  const job = await book();
  expect((await plan(job, 2, 3)).status).toBe(409);
  const fixed = await staff('POST', `/repairs/${id}/fix`, { note: 'New seal', cost: 650 });
  expect(fixed.data).toMatchObject({
    id, resource: { id: 101 }, status: 'fixed', cost: 650, note: 'Gearbox — Fixed: New seal', fixed_at: expect.any(String),
  });
  expect((await staff('POST', `/repairs/${id}/fix`, {})).status).toBe(409);
  expect((await staff('POST', '/repairs/999/fix', {})).status).toBe(404);
  expect((await plan(job, 2, 3)).status).toBe(201);
});

test('a breakdown in the middle of a job keeps the job, and it can still be finished', async () => {
  const id = await planned(2, 3);
  expect((await start(id)).data.status).toBe('in_progress');
  expect((await breakdown({ booking_id: id }, 'ramesh')).status).toBe(201);
  expect((await booking(id)).status).toBe('in_progress');
  expect((await staff('GET', '/follow-ups')).data[0].last_note).toMatch(/broke down during DR-\d+: Gearbox/);
  expect((await call('ramesh', 'GET', `/my-jobs?date=${today}`)).data.map((b) => b.id)).toEqual([id]);
  const done = await finish(id, { end_meter: '102' });
  expect(done).toMatchObject({ status: 'finished', job: { start_meter: 100, end_meter: 102 } });
});

test('reporting twice, or during planned leave, still works', async () => {
  await staff('POST', '/schedule/block', { resource_id: 101, kind: 'repair', start: time(1), end: time(24 * 6) });
  expect((await breakdown()).status).toBe(201);
  expect((await breakdown({ note: 'Tyre too' })).status).toBe(201);
  const { rows } = await pool.query('SELECT max(ends_at) AS ends FROM schedule');
  expect(Math.abs(rows[0].ends - Date.parse(time(24 * 6)))).toBeLessThan(60_000);
  expect((await staff('GET', '/repairs')).data.map((r) => r.note)).toEqual(['Tyre too', 'Gearbox']);
});

test('a breakdown and a new job at the same moment never leave a job on a broken machine', async () => {
  const ids = [await book(), await book(), await book()];
  await Promise.all([...ids.map((id, i) => plan(id, 3 + i * 3, 4 + i * 3)), breakdown()]);
  const { rows } = await pool.query(
    "SELECT 1 FROM schedule WHERE resource_id = 101 AND kind = 'job' AND ends_at > now()"
  );
  expect(rows).toEqual([]);
});

test('an operator reports and fuels only machines of their own job', async () => {
  const id = await planned(1, 2);
  const diesel = (who, body) => call(who, 'POST', '/diesel', { resource_id: 101, booking_id: id, litres: 10.5, cost: 980, ...body });
  expect((await diesel('mahesh')).status).toBe(404);
  expect((await diesel('ramesh', { resource_id: 102 })).status).toBe(404);
  expect((await diesel('ramesh', { booking_id: null })).status).toBe(404);
  expect((await diesel('ramesh', { litres: 0 })).status).toBe(400);
  expect((await diesel('ramesh')).status).toBe(201);
  expect((await diesel('staff', { booking_id: null })).status).toBe(201);
  expect((await diesel('staff', { resource_id: 501 })).status).toBe(404);
  expect((await breakdown({ booking_id: id }, 'mahesh')).status).toBe(404);
  expect((await breakdown({}, 'ramesh')).status).toBe(404);
  expect((await breakdown({ resource_id: 501 })).status).toBe(404);
  expect((await breakdown({ note: ' ' })).status).toBe(400);
  expect((await booking(id)).status).toBe('scheduled'); // nothing above changed it
});

test('service is counted from the first job and starts again when done', async () => {
  const id = await planned(1, 2);
  await start(id, 1000);
  await finish(id, { end_meter: '1260' });
  const due = async () => (await staff('GET', '/service-due')).data;
  expect((await due())[0]).toEqual({
    resource: { id: 101, name: expect.any(String) }, hours_since_service: 260, service_every: 250, overdue_by: 10,
  });
  expect((await due()).map((r) => r.resource.id).sort()).toEqual([101, 102, 401]);
  expect((await staff('POST', '/service-done', { resource_id: 101, cost: 1800, note: 'Oil' })).status).toBe(201);
  expect((await due()).find((r) => r.resource.id === 101)).toMatchObject({ hours_since_service: 0, overdue_by: 0 });
  const { rows } = await pool.query('SELECT resource_id, kind, amount, note FROM expenses');
  expect(rows).toEqual([{ resource_id: 101, kind: 'repair', amount: 1800, note: 'Service: Oil' }]);
  expect((await staff('POST', '/service-done', { resource_id: 201 })).status).toBe(404);
});

test('spare parts stock', async () => {
  expect((await staff('GET', '/spare-parts')).data).toHaveLength(5);
  expect((await staff('PATCH', '/spare-parts/2', { stock: 7 })).data).toEqual({ id: 2, name: 'Engine Oil Filter', stock: 7, min_stock: 5 });
  expect((await staff('PATCH', '/spare-parts/2', { stock: -1 })).status).toBe(400);
  expect((await staff('PATCH', '/spare-parts/99', { stock: 1 })).status).toBe(404);
});

test('operators cannot open the repair pages', async () => {
  for (const [method, path] of [['GET', '/repairs'], ['POST', '/repairs/1/fix'], ['GET', '/service-due'], ['POST', '/service-done'], ['GET', '/spare-parts'], ['PATCH', '/spare-parts/1']]) {
    expect((await call('ramesh', method, path)).status).toBe(403);
    expect((await call(null, method, path)).status).toBe(401);
  }
  expect((await call(null, 'POST', '/diesel')).status).toBe(401);
  expect((await call(null, 'POST', '/breakdowns')).status).toBe(401);
});
