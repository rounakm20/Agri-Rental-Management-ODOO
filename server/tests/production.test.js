import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { createApp } from '../app.js';
import { createPool } from '../db/connection.js';
import { addFirstOwner, checkNoDemoLogins } from '../db/firstOwner.js';
import { addDummyTeamOnce, seedDummyTeam } from '../db/seedDummyTeam.js';
import { seedUsers } from '../db/seedUsers.js';
import { setupDatabase } from '../db/setupDatabase.js';
import { addStartData } from '../db/startData.js';
import { transaction } from '../db/transaction.js';
import { website } from '../middleware/website.js';

const OWNER = { name: 'Asha', phone: '9811111111', pin: '730518' };
let pool;

beforeAll(async () => {
  process.env.SESSION_SECRET ||= 'test-secret';
  await setupDatabase(process.env.TEST_DATABASE_URL);
  pool = createPool(process.env.TEST_DATABASE_URL);
});
beforeEach(() => pool.query('TRUNCATE users, session, services, land_units, resources, tools, spare_parts CASCADE'));
afterAll(() => pool?.end());

async function listen(app, use) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    return await use(`http://localhost:${server.address().port}`);
  } finally {
    server.close();
  }
}

test('the first owner is added once, and only with a PIN that is hard to guess', async () => {
  await expect(addFirstOwner(pool, {})).rejects.toThrow('no owner yet');
  for (const pin of ['1111', '111111', '123456', '654321', '811111']) {
    await expect(addFirstOwner(pool, { ...OWNER, pin }), pin).rejects.toThrow();
  }
  expect(await addFirstOwner(pool, OWNER)).toBe(true);
  expect(await addFirstOwner(pool, { ...OWNER, phone: '9822222222' })).toBe(false);
  expect(await addFirstOwner(pool, {})).toBe(false);
  expect((await pool.query('SELECT name, role FROM users')).rows).toEqual([{ name: 'Asha', role: 'owner' }]);
});

test('a database with demo logins is refused', async () => {
  await checkNoDemoLogins(pool);
  await seedUsers(pool);
  await expect(checkNoDemoLogins(pool)).rejects.toThrow('demo login');
});

test('a real server adds the dummy team only once, and nothing the owner changed comes back', async () => {
  await pool.query('TRUNCATE app_settings');
  expect(await addDummyTeamOnce(pool)).toBe(true);
  await checkNoDemoLogins(pool);
  const count = async (sql) => (await pool.query(`SELECT count(*)::int AS n FROM ${sql}`)).rows[0].n;
  expect(await count('users WHERE must_change_pin')).toBe(7);
  expect(await count("resources WHERE type = 'operator'")).toBe(5);
  expect(await count("app_settings WHERE name = 'start_pin_hash'")).toBe(0);
  await pool.query('UPDATE users SET active = false');
  await pool.query("DELETE FROM users WHERE phone = '9000000021'");
  expect(await addDummyTeamOnce(pool)).toBe(false);
  expect(await count('users WHERE active')).toBe(0);
  expect(await count('users')).toBe(6);
});

test('the dummy team on a laptop starts with one PIN and gets it back', async () => {
  await seedDummyTeam(pool);
  await pool.query("UPDATE users SET pin_hash = 'x', must_change_pin = false WHERE phone = '9000000011'");
  await seedDummyTeam(pool);
  const count = async (sql) => (await pool.query(`SELECT count(*)::int AS n FROM ${sql}`)).rows[0].n;
  expect(await count("users WHERE role = 'operator' AND must_change_pin")).toBe(5);
  expect(await count("users WHERE role = 'staff' AND must_change_pin")).toBe(2);
  expect(await count("resources WHERE type = 'operator'")).toBe(5);
});

test('the first data has no people in it, and deleted things do not come back', async () => {
  expect(await addStartData(pool)).toBe(true);
  expect((await pool.query("SELECT 1 FROM resources WHERE type = 'operator'")).rowCount).toBe(0);
  expect((await pool.query('SELECT 1 FROM users')).rowCount).toBe(0);
  await pool.query("DELETE FROM land_units WHERE district = 'Dhar'");
  expect(await addStartData(pool)).toBe(false);
  expect((await pool.query("SELECT 1 FROM land_units WHERE district = 'Dhar'")).rowCount).toBe(0);
});

test('page links open on refresh, but a wrong API or asset address is still 404', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'dharti-site-'));
  await mkdir(join(folder, 'assets'));
  await writeFile(join(folder, 'index.html'), 'the page');
  await writeFile(join(folder, 'assets', 'a.js'), 'code');
  await listen(express().use(website(folder)), async (base) => {
    for (const path of ['/', '/app/bookings', '/track/abc', '/apiary']) {
      const res = await fetch(base + path);
      expect([res.status, await res.text(), res.headers.get('cache-control')], path).toEqual([200, 'the page', 'no-cache']);
    }
    expect((await fetch(`${base}/assets/a.js`)).headers.get('cache-control')).toMatch(/immutable/);
    for (const path of ['/api/x', '/api', '/uploads/x.png', '/assets/old.js']) {
      expect((await fetch(base + path)).status, path).toBe(404);
    }
  });
  await rm(folder, { recursive: true, force: true });
});

test('behind a proxy the login cookie is secure, and each visitor has an own address', async () => {
  await addFirstOwner(pool, OWNER);
  Object.assign(process.env, { NODE_ENV: 'production', TRUST_PROXY: '3' });
  try {
    await listen(createApp(pool), async (base) => {
      const headers = { 'Content-Type': 'application/json', 'X-Forwarded-Proto': 'https', 'X-Forwarded-For': '6.6.6.6, 1.2.3.4, 104.22.66.99, 10.0.0.1' }; // 6.6.6.6 is made up by the visitor
      expect(await (await fetch(`${base}/api/health`, { headers })).json()).toEqual({ ok: true, ip: '1.2.3.4' });
      const res = await fetch(`${base}/api/login`, { method: 'POST', headers, body: JSON.stringify(OWNER) });
      expect(res.status).toBe(200);
      expect(res.headers.get('set-cookie')).toMatch(/HttpOnly; Secure; SameSite=Lax/);
    });
  } finally {
    process.env.NODE_ENV = 'test';
    delete process.env.TRUST_PROXY;
  }
});

test('one address cannot try a common PIN on many numbers', async () => {
  await listen(createApp(pool), async (base) => {
    const attempt = (n) => fetch(`${base}/api/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: String(9700000000 + n), pin: '1234' }),
    });
    const answers = await Promise.all(Array.from({ length: 30 }, (_, n) => attempt(n)));
    expect(answers.map((res) => res.status)).toEqual(Array(30).fill(401));
    expect((await attempt(30)).status).toBe(429);
  });
}, 20_000);

test('a connection lost in the middle of a change does not stop the server', async () => {
  await expect(transaction(pool, async (db) => {
    const { rows } = await db.query('SELECT pg_backend_pid() AS pid');
    await pool.query('SELECT pg_terminate_backend($1)', [rows[0].pid]);
    await new Promise((resolve) => setTimeout(resolve, 200));
    await db.query('SELECT 1');
  })).rejects.toThrow();
  expect((await pool.query('SELECT 1 AS ok')).rows).toEqual([{ ok: 1 }]);
});
