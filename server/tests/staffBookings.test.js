import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { createApp } from '../app.js';
import { createPool } from '../db/connection.js';
import { seedServices } from '../db/seedServices.js';
import { seedUsers } from '../db/seedUsers.js';
import { setupDatabase } from '../db/setupDatabase.js';

const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const REQUEST = {
  name: 'Harish Sharma', phone: '9826012345', village: 'Sanwer', district: 'Indore',
  service_id: 2, amount: 5, unit: 'bigha', crop: 'Wheat', wanted_on: today, note: 'Near the canal',
};

let pool;
let server;
let base;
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
  await pool.query('TRUNCATE bookings, fields, farmers, services, land_units CASCADE');
  await seedServices(pool);
  server = createApp(pool).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}/api`;
  for (const [role, phone, pin] of [
    ['owner', '9000000001', '1111'], ['staff', '9000000002', '2222'], ['operator', '9000000003', '3333'],
  ]) {
    cookies[role] ??= (await call(null, 'POST', '/login', { phone, pin })).cookie;
  }
});

afterAll(async () => {
  server?.close();
  await pool?.end();
});

async function call(role, method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(role && { Cookie: cookies[role] }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
}

// Books like a farmer does, then finds the id like staff do
async function book(changes) {
  const { data } = await call(null, 'POST', '/public/rent', { ...REQUEST, ...changes });
  const list = (await call('staff', 'GET', '/bookings')).data;
  return { ...data, id: list.find((b) => b.booking_no === data.booking_no).id };
}

const setStatus = (id, status, role = 'staff') => call(role, 'PATCH', `/bookings/${id}`, { status });
const track = async (booking) => (await call(null, 'GET', `/public/track/${booking.track_token}`)).data;

test("staff see the farmer's booking in the agreed shape", async () => {
  const { id, booking_no } = await book();
  const expected = {
    id, booking_no, source: 'website',
    farmer: { id: expect.any(Number), name: 'Harish Sharma', phone: '9826012345', village: 'Sanwer', pending_amount: 0 },
    address: { address_line: '', tehsil: '', district: '', pincode: '' }, hours: null, hour_price: null, tool_name: null,
    field: { id: expect.any(Number), name: 'Sanwer', district: 'Indore', unit: 'bigha', amount: 5, acres: 3.1 },
    service: { id: 2, name: 'Seed Drill', price: 900, price_per: 'acre' },
    contact_name: 'Harish Sharma', village: 'Sanwer', note: 'Near the canal',
    crop: 'Wheat', wanted_on: today, days: null, price: 900, status: 'requested', queue_position: null,
    ticket_id: expect.any(Number), starts_at: null, ends_at: null, resources: [], job: null,
  };
  expect((await call('staff', 'GET', '/bookings')).data).toEqual([expected]);
  expect((await call('owner', 'GET', `/bookings/${id}`)).data).toEqual({ ...expected, track_token: expect.any(String), same_request: [] });
});

test('a tool booking has no field, and filters work', async () => {
  const field = await book();
  const tool = await book({ service_id: 4, days: 2, name: 'Other Name', village: 'Hatod' });
  await setStatus(field.id, 'confirmed');
  const ids = async (query) => (await call('staff', 'GET', `/bookings${query}`)).data.map((b) => b.id);

  expect((await call('staff', 'GET', `/bookings/${tool.id}`)).data).toMatchObject({
    field: null, days: 2, contact_name: 'Other Name', village: 'Hatod', farmer: { name: 'Harish Sharma' },
  });
  expect(await ids('')).toEqual([tool.id, field.id]);
  expect(await ids('?status=requested')).toEqual([tool.id]);
  expect(await ids('?status=confirmed&service_id=2')).toEqual([field.id]);
  expect(await ids('?status=confirmed&service_id=4')).toEqual([]);
  expect((await call('staff', 'GET', '/bookings?status=wrong')).status).toBe(400);
});

test('confirming gives queue numbers in the order staff confirm, for each machine', async () => {
  const first = await book();
  const second = await book();
  const otherMachine = await book({ service_id: 1 });

  expect((await setStatus(second.id, 'confirmed')).data).toMatchObject({ status: 'confirmed', queue_position: 1 });
  expect((await setStatus(first.id, 'confirmed', 'owner')).data.queue_position).toBe(2);
  await setStatus(otherMachine.id, 'confirmed');

  expect(await track(second)).toMatchObject({ status: 'confirmed', queue_position: 1 });
  expect(await track(first)).toMatchObject({ status: 'confirmed', queue_position: 2 });
  expect((await track(otherMachine)).queue_position).toBe(1);

  await setStatus(second.id, 'cancelled');
  expect(await track(second)).toMatchObject({ status: 'cancelled', queue_position: null });
  expect((await track(first)).queue_position).toBe(1);
});

test('a booking changes only once, also when two staff members click together', async () => {
  const { id } = await book();
  const both = await Promise.all([setStatus(id, 'confirmed'), setStatus(id, 'confirmed', 'owner')]);
  expect(both.map((r) => r.status).sort()).toEqual([200, 409]);

  expect((await setStatus(id, 'cancelled')).status).toBe(200);
  expect(await setStatus(id, 'confirmed')).toMatchObject({
    status: 409, data: { error: 'This booking is already cancelled' },
  });
  await pool.query("UPDATE bookings SET status = 'in_progress' WHERE id = $1", [id]);
  expect((await setStatus(id, 'cancelled')).status).toBe(409);
});

test('only owner and staff get in', async () => {
  const { id } = await book();
  for (const [role, status] of [[null, 401], ['operator', 403]]) {
    expect((await call(role, 'GET', '/bookings')).status).toBe(status);
    expect((await call(role, 'GET', `/bookings/${id}`)).status).toBe(status);
    expect((await setStatus(id, 'confirmed', role)).status).toBe(status);
  }
  expect((await call('staff', 'GET', `/bookings/${id}`)).data.status).toBe('requested');
});

test('wrong ids and statuses are refused', async () => {
  const { id } = await book();
  for (const wrong of ['999999', 'abc', '99999999999']) {
    expect((await call('staff', 'GET', `/bookings/${wrong}`)).status).toBe(404);
    expect((await setStatus(wrong, 'confirmed')).status).toBe(404);
  }
  expect((await setStatus(id, 'billed')).status).toBe(400);
  expect((await call('staff', 'PATCH', `/bookings/${id}`)).status).toBe(400);
});
