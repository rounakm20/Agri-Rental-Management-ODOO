import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { createApp } from '../app.js';
import { createPool } from '../db/connection.js';
import { seedResources } from '../db/seedResources.js';
import { seedServices } from '../db/seedServices.js';
import { seedUsers } from '../db/seedUsers.js';
import { setupDatabase } from '../db/setupDatabase.js';

// Resources: 101 and 102 tractors, 201 rotavator, 301 seed drill, 401 harvester, 501 and 502 operators
const DRILL_JOB = [101, 301, 501];
const dayFromNow = (days) =>
  new Date(Date.now() + days * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const day = dayFromNow(2);
const at = (hhmm, on = day) => `${on}T${hhmm}:00+05:30`;
const REQUEST = {
  name: 'Harish Sharma', phone: '9826012345', village: 'Sanwer', district: 'Indore',
  service_id: 2, amount: 5, unit: 'bigha', crop: 'Wheat', wanted_on: day,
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
  await pool.query('TRUNCATE bookings, fields, farmers, services, land_units, resources CASCADE');
  await seedServices(pool);
  await seedResources(pool);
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

const staff = (method, path, body) => call('staff', method, path, body);

async function book(changes, status = 'confirmed') {
  const { data } = await call(null, 'POST', '/public/rent', { ...REQUEST, ...changes });
  const { id } = (await staff('GET', '/bookings')).data.find((b) => b.booking_no === data.booking_no);
  if (status) await staff('PATCH', `/bookings/${id}`, { status });
  return { ...data, id };
}

const plan = (booking, resource_ids = DRILL_JOB, start = at('08:00'), end = at('11:00')) =>
  staff('POST', '/jobs', { booking_id: booking.id, resource_ids, start, end });
const move = (booking, resource_ids, start, end) =>
  staff('PUT', `/jobs/${booking.id}`, { resource_ids, start, end });
const block = (resource_id, start, end, kind = 'leave') =>
  staff('POST', '/schedule/block', { resource_id, kind, start, end, note: '' });
const free = async (start, end, more = '') => {
  const query = new URLSearchParams({ service_id: 2, start, end });
  const { data } = await staff('GET', `/free-resources?${query}${more}`);
  return Object.fromEntries(data.map((g) => [g.type, g.items.map((i) => i.id)]));
};
const track = async (booking) => (await call(null, 'GET', `/public/track/${booking.track_token}`)).data;
const busyRows = async () => (await pool.query('SELECT count(*)::int AS n FROM schedule')).rows[0].n;

test('a scheduled booking shows its machines, time and operator everywhere', async () => {
  const booking = await book();
  const { status, data } = await plan(booking);
  expect(status).toBe(201);
  expect(data).toMatchObject({ id: booking.id, status: 'scheduled', queue_position: null });
  expect(data.resources.map((r) => [r.id, r.type])).toEqual([[101, 'tractor'], [301, 'seed_drill'], [501, 'operator']]);
  expect(new Date(data.starts_at)).toEqual(new Date(at('08:00')));
  expect(new Date(data.ends_at)).toEqual(new Date(at('11:00')));

  expect(await track(booking)).toMatchObject({
    status: 'scheduled', queue_position: null, starts_at: data.starts_at, operator_name: 'Ramesh Yadav',
  });

  const board = (await staff('GET', `/schedule?date=${day}`)).data;
  expect(board.map((e) => e.resource_id).sort()).toEqual(DRILL_JOB);
  expect(board[0]).toMatchObject({
    booking_id: booking.id, kind: 'job', label: `${booking.booking_no} · Harish Sharma`,
  });
  expect((await staff('GET', `/schedule?date=${dayFromNow(3)}`)).data).toEqual([]);
});

test('eight requests for one tractor at the same moment: only one works', async () => {
  // Booked straight in the database, because the website allows only 5 requests in 10 minutes
  const first = await book();
  const { rows } = await pool.query(
    `INSERT INTO bookings (track_token, source, farmer_id, field_id, service_id, contact_name, village,
                           wanted_on, price, status)
     SELECT 'copy-' || n, source, farmer_id, field_id, service_id, contact_name, village, wanted_on, price, status
     FROM bookings, generate_series(1, 7) n WHERE id = $1 RETURNING id`,
    [first.id]
  );
  const answers = await Promise.all([first, ...rows].map((b) => plan(b)));
  expect(answers.map((a) => a.status).sort()).toEqual([201, ...Array(7).fill(409)]);
  expect(answers.find((a) => a.status === 409).data).toEqual({ error: 'Already booked' });
  expect(await busyRows()).toBe(3);
  expect((await staff('GET', '/bookings?status=confirmed')).data).toHaveLength(7);
});

test('one booking on two tractors at once: only one works', async () => {
  const booking = await book({ service_id: 3 });
  await pool.query("INSERT INTO resources VALUES (402, 'Combine Harvester #2', 'harvester')");
  const both = await Promise.all([plan(booking, [401, 501]), plan(booking, [402, 502])]);
  expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(await busyRows()).toBe(2);
});

test('the database itself refuses an overlap', async () => {
  const insert = `INSERT INTO schedule (resource_id, kind, starts_at, ends_at) VALUES (101, 'repair', $1, $2)`;
  await pool.query(insert, [at('08:00'), at('11:00')]);
  await expect(pool.query(insert, [at('10:00'), at('12:00')])).rejects.toMatchObject({ code: '23P01' });
});

test('one busy part stops the whole job, and one hour stays free for driving', async () => {
  await plan(await book());
  const second = await book();

  // Only the operator is the same
  const harvest = await book({ service_id: 3 });
  expect((await plan(harvest, [401, 501])).status).toBe(409);
  expect(await busyRows()).toBe(3);

  expect((await plan(second, DRILL_JOB, at('11:30'), at('13:00'))).status).toBe(409);
  expect((await plan(second, DRILL_JOB, at('12:00'), at('13:00'))).status).toBe(201);
});

test('free resources leave out busy ones and put the least used first', async () => {
  expect(await free(at('08:00'), at('11:00'))).toEqual({ tractor: [101, 102], seed_drill: [301], operator: [501, 502] });

  const booking = await book();
  await plan(booking);
  expect(await free(at('09:00'), at('10:00'))).toEqual({ tractor: [102], seed_drill: [], operator: [502] });
  expect(await free(at('09:00'), at('10:00'), `&booking_id=${booking.id}`))
    .toEqual({ tractor: [101, 102], seed_drill: [301], operator: [501, 502] });
  expect(await free(at('12:00'), at('13:00'))).toMatchObject({ seed_drill: [301] });

  // The same job, but done yesterday
  await pool.query("UPDATE schedule SET starts_at = now() - interval '20 hours', ends_at = now() - interval '17 hours'");
  const { data } = await staff('GET', `/free-resources?${new URLSearchParams({ service_id: 2, start: at('08:00'), end: at('11:00') })}`);
  expect(data.map((g) => g.type)).toEqual(['tractor', 'seed_drill', 'operator']);
  expect(data[0].items).toMatchObject([{ id: 102, hours_used: 0 }, { id: 101, hours_used: 3 }]);
});

test('moving a job frees the old time, and a clash keeps the old time', async () => {
  const booking = await book();
  await plan(booking);
  const other = await book();
  await plan(other, [102, 301, 502], at('14:00'), at('16:00'));

  expect((await move(booking, DRILL_JOB, at('14:00'), at('15:00'))).status).toBe(409);
  const kept = (await staff('GET', `/bookings/${booking.id}`)).data;
  expect(new Date(kept.starts_at)).toEqual(new Date(at('08:00')));
  expect(kept.resources).toHaveLength(3);

  // Half an hour later overlaps only its own old time
  expect((await move(booking, DRILL_JOB, at('08:30'), at('11:30'))).status).toBe(200);
  expect((await move(booking, [101, 301, 502], at('08:00', dayFromNow(3)), at('11:00', dayFromNow(3)))).data)
    .toMatchObject({ status: 'scheduled' });
  expect((await track(booking)).operator_name).toBe('Mahesh Choudhary');
  expect(await free(at('08:00'), at('11:00'))).toMatchObject({ tractor: [101, 102], seed_drill: [301] });

  const waiting = await book();
  expect((await move(waiting, DRILL_JOB, at('18:00'), at('19:00'))).status).toBe(409);
});

test('leave and repair block the time', async () => {
  expect((await block(501, at('07:00'), at('12:00'))).status).toBe(201);
  expect((await staff('GET', `/schedule?date=${day}`)).data).toMatchObject([
    { resource_id: 501, booking_id: null, kind: 'leave', label: 'Leave' },
  ]);
  const booking = await book();
  expect((await plan(booking)).status).toBe(409);
  expect((await plan(booking, [101, 301, 502])).status).toBe(201);
  expect((await block(101, at('10:00'), at('12:00'), 'repair')).status).toBe(409);
  expect((await block(999, at('10:00'), at('12:00'))).status).toBe(404);
});

test('a job and a repair for the same tractor at once: only one works', async () => {
  const booking = await book();
  const both = await Promise.all([plan(booking), block(101, at('09:00'), at('10:00'), 'repair')]);
  expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
});

test('cancelling a scheduled booking gives the machines back', async () => {
  const booking = await book();
  await plan(booking);
  expect((await staff('PATCH', `/bookings/${booking.id}`, { status: 'cancelled' })).data)
    .toMatchObject({ status: 'cancelled', starts_at: null, resources: [] });
  expect(await busyRows()).toBe(0);
  expect(await track(booking)).toMatchObject({ status: 'cancelled', starts_at: null, operator_name: null });
});

test('wrong input is refused and saves nothing', async () => {
  const booking = await book();
  const waiting = await book({}, null);
  const tool = await book({ service_id: 4, days: 2 });

  expect((await plan(booking, [101, 301])).data.error).toBe('Choose one of each: operator, seed drill, tractor');
  for (const ids of [[], [101, 102, 501], [101, 101, 301, 501], [101, 201, 501], [101, 301, 999]]) {
    expect((await plan(booking, ids)).status).toBe(400);
  }
  expect((await plan(booking, DRILL_JOB, at('11:00'), at('08:00'))).status).toBe(400);
  expect((await plan(booking, DRILL_JOB, 'soon', at('08:00'))).status).toBe(400);
  expect((await plan(booking, DRILL_JOB, at('08:00', '2020-01-01'), at('09:00', '2020-01-01'))).data.error)
    .toBe('This time is already over');
  expect((await plan(tool)).status).toBe(400);
  expect((await plan(waiting)).status).toBe(409);
  expect((await plan({ id: 999999 })).status).toBe(404);
  expect((await staff('PUT', '/jobs/abc', {})).status).toBe(404);
  expect((await staff('GET', '/schedule?date=tomorrow')).status).toBe(400);
  expect((await staff('GET', '/free-resources?service_id=2')).status).toBe(400);
  expect(await busyRows()).toBe(0);
});

test('only owner and staff can use the schedule', async () => {
  const { id: booking_id } = await book();
  const job = { booking_id, resource_ids: DRILL_JOB, start: at('08:00'), end: at('11:00') };
  const requests = [
    ['GET', '/resources'], ['GET', `/schedule?date=${day}`], ['GET', '/free-resources'],
    ['POST', '/jobs', job], ['PUT', `/jobs/${booking_id}`, job],
    ['POST', '/schedule/block', { resource_id: 101, kind: 'leave', start: at('08:00'), end: at('09:00') }],
  ];
  for (const request of requests) {
    expect((await call(null, ...request)).status).toBe(401);
    expect((await call('operator', ...request)).status).toBe(403);
  }
  expect(await busyRows()).toBe(0);
  expect((await call('owner', 'POST', '/jobs', job)).status).toBe(201);
});
