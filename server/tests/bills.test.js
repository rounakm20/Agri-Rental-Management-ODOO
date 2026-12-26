import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { createApp } from '../app.js';
import { createPool } from '../db/connection.js';
import { seedResources } from '../db/seedResources.js';
import { seedServices } from '../db/seedServices.js';
import { seedUsers } from '../db/seedUsers.js';
import { setupDatabase } from '../db/setupDatabase.js';
import { seasonOf } from '../services/makeBill.js';

const HARISH = { name: 'Harish Sharma', phone: '9826012345', village: 'Sanwer' };
const day = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const today = day(Date.now());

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
  await pool.query('TRUNCATE bookings, fields, farmers, services, land_units, resources CASCADE');
  await pool.query("DELETE FROM users WHERE role = 'farmer'");
  await seedServices(pool);
  await seedResources(pool);
  server = createApp(pool).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}/api`;
  for (const [who, phone, pin] of [
    ['owner', '9000000001', '1111'], ['staff', '9000000002', '2222'], ['operator', '9000000003', '3333'],
  ]) {
    cookies[who] ??= (await call(null, 'POST', '/login', { phone, pin })).cookie;
  }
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

const signup = async (who, farmer) => {
  cookies[who] = (await call(null, 'POST', '/signup', { ...farmer, pin: '4321' })).cookie;
};

// A finished job, waiting for the farmer's answer. Straight in the database, so the
// planned times and the limit on the rent form do not matter here.
async function finished({ service_id = 2, farmer = HARISH, as = null, start = 100, end = 105, acres = 3, stuck = 0, amount = 2700 } = {}) {
  const { data } = await call(as, 'POST', '/public/rent', {
    ...farmer, district: 'Indore', service_id, amount: 5, unit: 'bigha', crop: '', wanted_on: today, note: '',
  });
  const { rows } = await pool.query("UPDATE bookings SET status = 'finished' WHERE booking_no = $1 RETURNING id", [data.booking_no]);
  const { id } = rows[0];
  await pool.query(
    `INSERT INTO job_details (booking_id, start_meter, end_meter, acres, stuck_hours, amount, finished_at)
     VALUES ($1, $2, $3, $4, $5, $6, now())`,
    [id, start, end, acres, stuck, amount]
  );
  await pool.query(
    `INSERT INTO schedule (resource_id, booking_id, kind, starts_at, ends_at)
     VALUES (501, $1::int, 'job', now() - $1::int * interval '1 hour', now() - $1::int * interval '1 hour' + interval '30 minutes')`,
    [id]
  );
  return { id, ...data };
}
const agree = (job) => call('operator', 'POST', `/jobs/${job.id}/confirm`, { agreed: true });
const billed = async (options) => {
  const job = await finished(options);
  expect((await agree(job)).data.status).toBe('billed');
  return job;
};
const bills = async (query = '') => (await call('staff', 'GET', `/bills${query}`)).data;
const pay = (id, body, who = 'staff') => call(who, 'POST', `/bills/${id}/payments`, { method: 'cash', ...body });

test('seasons', () => {
  expect(['2026-06-01', '2026-10-31', '2026-11-01', '2026-12-31', '2027-01-01', '2027-05-31'].map(seasonOf)).toEqual([
    'monsoon-2026', 'monsoon-2026', 'winter-2026', 'winter-2026', 'winter-2026', 'winter-2026',
  ]);
});

test('jobs of one season go on one bill, without the stuck hours', async () => {
  const drill = await billed();
  const tractor = await billed({ service_id: 1, stuck: 1.5, amount: 3500 });
  const list = await bills();
  expect(list).toEqual([{
    id: expect.any(Number), farmer: { id: expect.any(Number), ...HARISH }, season: seasonOf(today),
    total: 6200, paid: 0, due: 6200, public_token: expect.stringMatching(/^[\w-]{22}$/), payments: [],
    items: [
      { id: expect.any(Number), label: `Seed Drill (${drill.booking_no})`, quantity: 3, unit: 'acre', price: 900, amount: 2700, date: today },
      { id: expect.any(Number), label: `Tractor with Rotavator (${tractor.booking_no})`, quantity: 3.5, unit: 'hour', price: 1000, amount: 3500, date: today },
    ],
  }]);
  expect((await call('owner', 'GET', `/bills/${list[0].id}`)).data).toEqual(list[0]);
});

test('agreeing twice, also at the same moment, bills once', async () => {
  const job = await finished();
  const answers = await Promise.all([agree(job), agree(job), agree(job)]);
  expect(answers.map((r) => r.status).sort()).toEqual([200, 409, 409]);
  expect((await bills())[0].items).toHaveLength(1);
});

test('two first jobs agreed at the same moment share one bill', async () => {
  const jobs = [await finished(), await finished()];
  await Promise.all(jobs.map(agree));
  const list = await bills();
  expect(list).toHaveLength(1);
  expect(list[0].total).toBe(5400);
});

test('a complaint is billed only after staff settle it', async () => {
  const job = await finished();
  await call('operator', 'POST', `/jobs/${job.id}/confirm`, { agreed: false, note: 'Less acres' });
  expect(await bills()).toEqual([]);
  await call('staff', 'POST', `/jobs/${job.id}/resolve`, { acres: 2, end_meter: 105, stuck_hours: 0, note: 'Measured' });
  expect((await bills())[0]).toMatchObject({ total: 1800, items: [{ quantity: 2, amount: 1800 }] });
});

test('payments bring the due down and move the bill to paid', async () => {
  await billed();
  const [{ id }] = await bills('?status=due');
  const first = await pay(id, { amount: 1000, method: 'upi', paid_on: '2026-12-01' });
  expect(first.data).toMatchObject({ total: 2700, paid: 1000, due: 1700, payments: [{ amount: 1000, method: 'upi', paid_on: '2026-12-01' }] });
  expect((await pay(id, { amount: 1701 })).status).toBe(400);
  expect((await pay(id, { amount: 1700 })).data).toMatchObject({ due: 0, payments: [{}, { paid_on: today }] });
  expect((await pay(id, { amount: 1 })).status).toBe(400);
  expect(await bills('?status=due')).toEqual([]);
  expect(await bills('?status=paid&village=sanwer')).toHaveLength(1);
  expect(await bills('?village=Hatod')).toEqual([]);
  const { rows } = await pool.query('SELECT DISTINCT u.role FROM payments p JOIN users u ON u.id = p.user_id');
  expect(rows).toEqual([{ role: 'staff' }]);
});

test('payments at the same moment never go over the due amount', async () => {
  await billed();
  const [{ id }] = await bills();
  const all = await Promise.all([1, 2, 3, 4].map(() => pay(id, { amount: 1000 })));
  expect(all.map((r) => r.status).sort()).toEqual([200, 200, 400, 400]);
  expect((await bills())[0].due).toBe(700);
});

test('wrong payments are refused', async () => {
  await billed();
  const [{ id }] = await bills();
  const tomorrow = day(Date.now() + 24 * 60 * 60 * 1000);
  for (const wrong of [{ amount: 0 }, { amount: -5 }, { amount: '100' }, { amount: 10.005 }, { amount: 10, method: 'card' }, { amount: 10, paid_on: tomorrow }, {}]) {
    expect((await pay(id, wrong)).status, JSON.stringify(wrong)).toBe(400);
  }
  expect((await pay(99999, { amount: 10 })).status).toBe(404);
  expect((await call('staff', 'GET', '/bills/abc')).status).toBe(404);
  expect((await call('staff', 'GET', '/bills?status=x')).status).toBe(400);
});

test('only owner and staff open bills, and the link shows no phone number', async () => {
  await billed();
  await signup('farmer', HARISH);
  const [bill] = await bills();
  for (const [who, status] of [['operator', 403], ['farmer', 403], [null, 401]]) {
    expect((await call(who, 'GET', '/bills')).status).toBe(status);
    expect((await call(who, 'GET', `/bills/${bill.id}`)).status).toBe(status);
    expect((await pay(bill.id, { amount: 1 }, who)).status).toBe(status);
  }
  const open = await call(null, 'GET', `/public/bill/${bill.public_token}`);
  expect(open.data).toEqual({ ...bill, farmer: { id: bill.farmer.id, name: 'Harish Sharma', village: 'Sanwer' } });
  expect(JSON.stringify(open.data)).not.toContain(HARISH.phone);
  expect((await call(null, 'GET', '/public/bill/wrong')).status).toBe(404);
});

test('a farmer sees a bill only when all its bookings are in the account', async () => {
  const guest = await billed();
  await signup('farmer', HARISH); // the same number, but that proves nothing
  expect((await call('farmer', 'GET', '/my/bills')).data).toEqual([]);
  await billed({ as: 'farmer' });
  expect((await call('farmer', 'GET', '/my/bills')).data).toEqual([]);
  await call('farmer', 'POST', '/my/bookings', { track_token: guest.track_token });
  const mine = (await call('farmer', 'GET', '/my/bills')).data;
  expect(mine).toHaveLength(1);
  expect(mine[0]).toMatchObject({ total: 5400, farmer: { name: 'Harish Sharma' } });
  expect(mine[0].farmer.phone).toBeUndefined();

  await signup('other', { name: 'Meena', phone: '9826099999', village: 'Hatod' });
  expect((await call('other', 'GET', '/my/bills')).data).toEqual([]);
  for (const [who, status] of [['staff', 403], ['operator', 403], [null, 401]]) {
    expect((await call(who, 'GET', '/my/bills')).status).toBe(status);
  }
});
