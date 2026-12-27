import { Router } from 'express';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createApp } from '../app.js';
import { createPool } from '../db/connection.js';
import { seedUsers } from '../db/seedUsers.js';
import { setupDatabase } from '../db/setupDatabase.js';
import { allow } from '../middleware/allow.js';

const OWNER = { phone: '9000000001', pin: '1111' };
const STAFF = { phone: '9000000002', pin: '2222' };
const OPERATOR = { phone: '9000000003', pin: '3333' };
const SECOND_OPERATOR = { phone: '9000000004', pin: '4444' };

let pool;
let server;
let base;

beforeAll(async () => {
  process.env.SESSION_SECRET ||= 'test-secret';
  const url = process.env.TEST_DATABASE_URL;
  await setupDatabase(url);
  pool = createPool(url);
  await pool.query('TRUNCATE users, session CASCADE');
  await seedUsers(pool);

  const extra = Router();
  extra.get('/owner-only', allow('owner'), (req, res) => res.json({ ok: true }));
  server = createApp(pool, extra).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}/api`;
});

afterAll(async () => {
  server?.close();
  await pool?.end();
});

async function call(method, path, { body, cookie } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  const setCookie = res.headers.get('set-cookie');
  return { status: res.status, data: text ? JSON.parse(text) : null, setCookie, cookie: setCookie?.split(';')[0] };
}

const login = (body) => call('POST', '/login', { body });

test('login, me and logout', async () => {
  const loggedIn = await login(OWNER);
  expect(loggedIn.status).toBe(200);
  expect(Object.keys(loggedIn.data).sort()).toEqual(['active', 'id', 'name', 'phone', 'role']);
  expect(loggedIn.data.role).toBe('owner');
  expect(loggedIn.setCookie).toMatch(/HttpOnly/);
  expect(loggedIn.setCookie).toMatch(/SameSite=Lax/);

  const { cookie } = loggedIn;
  expect((await call('GET', '/me', { cookie })).data).toEqual(loggedIn.data);
  expect((await call('POST', '/logout', { cookie })).status).toBe(204);
  expect((await call('GET', '/me', { cookie })).status).toBe(401);
});

test('PINs are saved only as a hash', async () => {
  const { rows } = await pool.query('SELECT pin_hash FROM users WHERE phone = $1', [OWNER.phone]);
  expect(rows[0].pin_hash).toMatch(/^\$2[aby]\$10\$/);
});

test('wrong input, wrong PIN and unknown phone', async () => {
  expect((await login({ phone: '123', pin: '1111' })).status).toBe(400);
  expect((await call('POST', '/login')).status).toBe(400);
  const wrongPin = await login({ ...OWNER, pin: '9999' });
  const unknown = await login({ phone: '9111111111', pin: '9999' });
  expect(wrongPin.status).toBe(401);
  expect([unknown.status, unknown.data]).toEqual([wrongPin.status, wrongPin.data]);
});

test('the picked role must match the saved one, and never changes it', async () => {
  expect((await login({ ...STAFF, role: 'staff' })).data.role).toBe('staff');
  const wrong = await login({ ...STAFF, role: 'owner' });
  expect([wrong.status, wrong.cookie]).toEqual([409, undefined]);
  expect((await login({ ...STAFF, pin: '9999', role: 'owner' })).status).toBe(401); // the role says nothing without the PIN
  expect((await login({ ...STAFF, role: 'boss' })).status).toBe(400);
});

test('role check', async () => {
  expect((await call('GET', '/owner-only')).status).toBe(401);
  expect((await call('GET', '/owner-only', { cookie: (await login(OPERATOR)).cookie })).status).toBe(403);
  expect((await call('GET', '/owner-only', { cookie: (await login(OWNER)).cookie })).status).toBe(200);
});

test('a deactivated user loses access at once', async () => {
  const { cookie } = await login(STAFF);
  await pool.query('UPDATE users SET active = false WHERE phone = $1', [STAFF.phone]);
  expect((await call('GET', '/me', { cookie })).status).toBe(401);
  expect((await login(STAFF)).status).toBe(403);
});

test('5 wrong PINs lock only that phone', async () => {
  for (let i = 0; i < 5; i++) {
    expect((await login({ ...SECOND_OPERATOR, pin: '0000' })).status).toBe(401);
  }
  expect((await login(SECOND_OPERATOR)).status).toBe(429);
  expect((await login(OWNER)).status).toBe(200);
});

test('LOGIN_LOCK=off opens the lock, and a wrong PIN is still refused', async () => {
  process.env.LOGIN_LOCK = 'off';
  try {
    // This number is locked by the test above
    expect((await login(SECOND_OPERATOR)).status).toBe(200);
    for (let i = 0; i < 35; i++) expect((await login({ ...SECOND_OPERATOR, pin: '0000' })).status).toBe(401);
    expect((await login(SECOND_OPERATOR)).status).toBe(200);
  } finally {
    delete process.env.LOGIN_LOCK;
  }
  expect((await login(SECOND_OPERATOR)).status).toBe(429);
});
