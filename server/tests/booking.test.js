import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { createApp } from '../app.js';
import { createPool } from '../db/connection.js';
import { seedServices } from '../db/seedServices.js';
import { setupDatabase } from '../db/setupDatabase.js';

const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const FIELD_JOB = {
  name: 'Harish Sharma', phone: '9826012345', village: 'Sanwer', district: 'Indore',
  service_id: 2, amount: 5, unit: 'bigha', crop: 'Wheat', wanted_on: today, note: 'Near the canal',
};
const TOOL = { name: 'Harish Sharma', phone: '9826012345', village: 'Sanwer', service_id: 4, wanted_on: today, days: 2 };

let pool;
let server;
let base;

beforeAll(async () => {
  process.env.SESSION_SECRET ||= 'test-secret';
  await setupDatabase(process.env.TEST_DATABASE_URL);
  pool = createPool(process.env.TEST_DATABASE_URL);
});

// A new server each time, so the request limit starts from zero
beforeEach(async () => {
  server?.close();
  await pool.query('TRUNCATE bookings, fields, farmers, services, land_units CASCADE');
  await seedServices(pool);
  server = createApp(pool).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}/api/public`;
});

afterAll(async () => {
  server?.close();
  await pool?.end();
});

async function call(path, body) {
  const res = await fetch(base + path, body && {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

const rent = (changes) => call('/rent', { ...FIELD_JOB, ...changes });
const countRows = async (table) => (await pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;

test('services and land units have numbers, not text', async () => {
  expect((await call('/services')).data[0]).toEqual({
    id: 1, name: 'Tractor with Rotavator', price: 1000, price_per: 'hour', hour_price: null,
  });
  expect((await call('/land-units')).data[0]).toEqual({ district: 'Indore', unit: 'bigha', acres_per_unit: 0.62 });
});

test('a field booking is saved and can be tracked', async () => {
  const booked = await rent();
  expect(booked.status).toBe(201);
  expect(Object.keys(booked.data).sort()).toEqual(['booking_no', 'bookings', 'track_token']);
  expect(booked.data.booking_no).toMatch(/^DR-\d+$/);

  expect(await call(`/track/${booked.data.track_token}`)).toEqual({
    status: 200,
    data: {
      booking_no: booked.data.booking_no, service: 'Seed Drill', village: 'Sanwer', acres: 3.1, days: null, hours: null, tool_name: null,
      wanted_on: today, status: 'requested', queue_position: null, starts_at: null, operator_name: null,
    },
  });
  const { rows } = await pool.query('SELECT price, crop, note, source FROM bookings');
  expect(rows).toEqual([{ price: 900, crop: 'Wheat', note: 'Near the canal', source: 'website' }]);
});

test('a tool booking has days and no field', async () => {
  const booked = await call('/rent', TOOL);
  expect(booked.status).toBe(201);
  expect((await call(`/track/${booked.data.track_token}`)).data).toMatchObject({ days: 2, acres: null });
  expect(await countRows('fields')).toBe(0);
});

test('the same phone in any form stays one farmer, and nothing about them leaks', async () => {
  await rent();
  const again = await rent({ phone: '098260 12345', name: 'Someone Else', village: 'Hatod' });
  await rent({ phone: '+91 98260 12345' });
  expect(again.status).toBe(201);
  expect(Object.keys(again.data).sort()).toEqual(['booking_no', 'bookings', 'track_token']);
  expect((await call(`/track/${again.data.track_token}`)).data.village).toBe('Hatod');

  const { rows } = await pool.query('SELECT name, phone, village FROM farmers');
  expect(rows).toEqual([{ name: 'Harish Sharma', phone: '9826012345', village: 'Sanwer' }]);
  expect(await countRows('bookings')).toBe(3);
});

test('requests at the same moment with a new phone make one farmer', async () => {
  const all = await Promise.all([1, 2, 3, 4, 5].map(() => rent()));
  expect(all.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
  expect(new Set(all.map((r) => r.data.booking_no)).size).toBe(5);
  expect(await countRows('farmers')).toBe(1);
});

test('the track page follows the real status and queue', async () => {
  const first = (await rent()).data;
  const second = (await rent()).data;
  await pool.query("UPDATE bookings SET status = 'confirmed'");
  expect((await call(`/track/${first.track_token}`)).data).toMatchObject({ status: 'confirmed', queue_position: 1 });
  expect((await call(`/track/${second.track_token}`)).data.queue_position).toBe(2);
  await pool.query("UPDATE bookings SET status = 'cancelled' WHERE booking_no = $1", [first.booking_no]);
  expect((await call(`/track/${second.track_token}`)).data.queue_position).toBe(1);
  expect((await call('/track/wrong')).status).toBe(404);
});

test('wrong input is refused and saves nothing', async () => {
  const wrong = [
    { name: ' ' }, { phone: '12345' }, { village: '' }, { service_id: 99 }, { amount: 0 }, { amount: '5' },
    { unit: 'hectare', district: 'Dhar' }, { wanted_on: '2020-01-01' }, { wanted_on: '2027-02-30' },
  ];
  for (const changes of wrong) expect((await rent(changes)).status, JSON.stringify(changes)).toBe(400);
  expect((await call('/rent', { ...TOOL, days: 0 })).status).toBe(400);
  expect((await call('/rent', {})).data.error).toBe('Please enter your name');
  expect(await countRows('farmers')).toBe(0);

  // The mistakes above did not use up the limit
  expect((await rent()).status).toBe(201);
});

test('the sixth booking in 10 minutes is stopped', async () => {
  for (let i = 0; i < 5; i++) expect((await rent()).status).toBe(201);
  expect((await rent()).status).toBe(429);
});
