import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { createApp } from '../app.js';
import { createPool } from '../db/connection.js';
import { seedResources } from '../db/seedResources.js';
import { seedServices } from '../db/seedServices.js';
import { seedUsers } from '../db/seedUsers.js';
import { setupDatabase } from '../db/setupDatabase.js';

const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const HARISH = { name: 'Harish Sharma', phone: '9826012345', village: 'Sanwer', pin: '4321' };
const MEENA = { name: 'Meena Bai', phone: '9826099999', village: 'Hatod', pin: '8765' };
const JOB = {
  name: 'Harish Sharma', phone: '9826012345', village: 'Sanwer', district: 'Indore',
  service_id: 2, amount: 5, unit: 'bigha', crop: 'Wheat', wanted_on: today, note: '',
};

let pool;
let server;
let base;

beforeAll(async () => {
  process.env.SESSION_SECRET ||= 'test-secret';
  await setupDatabase(process.env.TEST_DATABASE_URL);
  pool = createPool(process.env.TEST_DATABASE_URL);
});

// A new server each time, so the limits start from zero
beforeEach(async () => {
  server?.close();
  await pool.query('TRUNCATE users, session, bookings, fields, farmers, services, land_units, resources CASCADE');
  await seedUsers(pool);
  await seedServices(pool);
  await seedResources(pool);
  server = createApp(pool).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}/api`;
});

afterAll(async () => {
  server?.close();
  await pool?.end();
});

async function call(cookie, method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null, cookie: res.headers.get('set-cookie')?.split(';')[0] };
}

const signup = (body) => call(null, 'POST', '/signup', body);
const rent = async (cookie, changes) => (await call(cookie, 'POST', '/public/rent', { ...JOB, ...changes })).data;
const myBookings = async (cookie) => (await call(cookie, 'GET', '/my/bookings')).data;
const add = (cookie, track_token) => call(cookie, 'POST', '/my/bookings', { track_token });

test('signup makes a farmer and logs them in, and login works after', async () => {
  const made = await signup({ ...HARISH, phone: '+91 98260 12345' });
  expect(made.status).toBe(201);
  expect(made.data).toEqual({
    id: expect.any(Number), name: 'Harish Sharma', phone: '9826012345', village: 'Sanwer', role: 'farmer', active: true,
  });
  expect((await call(made.cookie, 'GET', '/me')).data).toEqual(made.data);
  const loggedIn = await call(null, 'POST', '/login', { phone: HARISH.phone, pin: HARISH.pin });
  expect([loggedIn.status, loggedIn.data]).toEqual([200, made.data]);
  const { rows } = await pool.query("SELECT pin_hash FROM users WHERE role = 'farmer'");
  expect(rows[0].pin_hash).toMatch(/^\$2[aby]\$10\$/);
});

test('nobody can choose a role, and wrong input is refused', async () => {
  expect((await signup({ ...HARISH, role: 'owner' })).data.role).toBe('farmer');
  for (const wrong of [{ name: ' ' }, { phone: '123' }, { village: '' }, { pin: '12' }, { pin: 'abcd' }, { pin: undefined }]) {
    expect((await signup({ ...MEENA, ...wrong })).status, JSON.stringify(wrong)).toBe(400);
  }
  expect((await call(null, 'POST', '/signup')).status).toBe(400);
});

test('one account for one number, and signup never changes the old PIN', async () => {
  const both = await Promise.all([signup(HARISH), signup({ ...HARISH, pin: '9999' })]);
  expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  // A staff number cannot be taken either
  expect((await signup({ ...HARISH, phone: '9000000001' })).status).toBe(409);
  expect((await call(null, 'POST', '/login', { phone: '9000000001', pin: '1111' })).data.role).toBe('owner');
});

test('a farmer cannot use staff, owner or operator APIs', async () => {
  const { cookie } = await signup(HARISH);
  for (const [method, path] of [
    ['GET', '/bookings'], ['GET', '/bookings/1'], ['PATCH', '/bookings/1'], ['GET', '/resources'],
    ['GET', `/schedule?date=${today}`], ['GET', '/free-resources'], ['POST', '/jobs'], ['PUT', '/jobs/1'],
    ['POST', '/schedule/block'],
  ]) {
    expect((await call(cookie, method, path, method === 'GET' ? undefined : {})).status, `${method} ${path}`).toBe(403);
  }
});

test('My bookings is only for farmers', async () => {
  expect((await call(null, 'GET', '/my/bookings')).status).toBe(401);
  for (const [phone, pin] of [['9000000001', '1111'], ['9000000002', '2222'], ['9000000003', '3333']]) {
    const { cookie } = await call(null, 'POST', '/login', { phone, pin });
    expect((await call(cookie, 'GET', '/my/bookings')).status).toBe(403);
    expect((await add(cookie, 'x')).status).toBe(403);
  }
});

test('a booking made while logged in is in My bookings, newest first, and only there', async () => {
  const harish = (await signup(HARISH)).cookie;
  const meena = (await signup(MEENA)).cookie;
  const first = await rent(harish);
  const second = await rent(harish);
  expect(Object.keys(first).sort()).toEqual(['booking_no', 'bookings', 'track_token']);
  const mine = await myBookings(harish);
  expect(mine.map((b) => b.booking_no)).toEqual([second.booking_no, first.booking_no]);
  expect(mine[1]).toEqual({
    ...(await call(null, 'GET', `/public/track/${first.track_token}`)).data, track_token: first.track_token,
    address: { address_line: '', tehsil: '', district: '', pincode: '' },
  });
  expect(await myBookings(meena)).toEqual([]);
});

test("signing up with someone's number does not show their bookings", async () => {
  const old = await rent(null);
  const thief = (await signup({ ...MEENA, phone: HARISH.phone })).cookie;
  expect(await myBookings(thief)).toEqual([]);
  // The booking number is easy to guess, so it is not enough
  expect((await add(thief, old.booking_no)).status).toBe(404);
  // Booked without login after the account was made: still not shown
  await rent(null);
  expect(await myBookings(thief)).toEqual([]);
});

test('the track link adds an older booking, once, and only for the same number', async () => {
  const old = await rent(null);
  const meena = (await signup(MEENA)).cookie;
  expect((await add(meena, old.track_token)).status).toBe(404);
  const harish = (await signup(HARISH)).cookie;
  expect((await add(harish, old.track_token)).data).toEqual({ booking_no: old.booking_no });
  expect((await add(harish, old.track_token)).status).toBe(200);
  expect((await myBookings(harish)).map((b) => b.booking_no)).toEqual([old.booking_no]);
  expect((await call(harish, 'POST', '/my/bookings', {})).status).toBe(400);
});

test("a booking in one account cannot be moved to another", async () => {
  const meena = (await signup(MEENA)).cookie;
  const booked = await rent(meena); // for Harish's number
  const harish = (await signup(HARISH)).cookie;
  expect((await add(harish, booked.track_token)).status).toBe(404);
  expect(await myBookings(harish)).toEqual([]);
});
