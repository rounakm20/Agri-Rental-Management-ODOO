import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { createApp } from '../app.js';
import { createPool } from '../db/connection.js';
import { seedServices } from '../db/seedServices.js';
import { seedUsers } from '../db/seedUsers.js';
import { setupDatabase } from '../db/setupDatabase.js';
import { addDays, todayInIndia } from '../services/days.js';

const today = todayInIndia();
const HARISH = { name: 'Harish Sharma', phone: '9826012345', village: 'Sanwer' };
const REQUEST = {
  ...HARISH, district: 'Indore', service_id: 2, amount: 5, unit: 'bigha', crop: '', wanted_on: today, note: '',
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
  await pool.query('TRUNCATE tickets, bookings, fields, farmers, services, land_units CASCADE');
  await seedServices(pool);
  server = createApp(pool).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}/api`;
  for (const [who, phone, pin] of [
    ['owner', '9000000001', '1111'], ['staff', '9000000002', '2222'], ['operator', '9000000003', '3333'],
  ]) {
    cookies[who] ??= (await call(who, 'POST', '/login', { phone, pin })).cookie;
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
  return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
}
const staff = (method, path, body) => call('staff', method, path, body);
const find = async (phone) => (await staff('GET', `/farmers?phone=${encodeURIComponent(phone)}`)).data;
const ticket = async (body) => (await staff('POST', '/tickets', { phone: '9826055555', source: 'missed_call', ...body })).data;
const ids = async (path) => (await staff('GET', path)).data.map((t) => t.id);

test('a number shows a new or an existing customer, however it is typed', async () => {
  expect(await find('9826012345')).toBeNull();
  expect((await staff('POST', '/farmers', HARISH)).status).toBe(201);
  for (const phone of ['98260 12345', '098260 12345', '+91 98260 12345']) {
    expect(await find(phone)).toMatchObject({ ...HARISH, fields: [], last_booking: null, pending_amount: 0 });
  }
  // Adding the same number again changes nothing
  expect((await staff('POST', '/farmers', { ...HARISH, name: 'Other' })).data.name).toBe('Harish Sharma');
  expect((await staff('GET', '/farmers?phone=123')).status).toBe(400);
});

test('an existing customer shows fields once, the last booking and the amount due', async () => {
  await call(null, 'POST', '/public/rent', REQUEST);
  const { booking_no } = (await call(null, 'POST', '/public/rent', REQUEST)).data;
  const { id } = await find(HARISH.phone);
  await pool.query("INSERT INTO bills (id, farmer_id, season, public_token) VALUES (1, $1, 'winter-2026', 'a'), (2, $1, 'monsoon-2026', 'b')", [id]);
  await pool.query("INSERT INTO bill_items (bill_id, label, quantity, unit, price, amount, done_on) VALUES (1, 'x', 1, 'acre', 900, 900, now()), (2, 'y', 1, 'acre', 500, 500, now())");
  await pool.query("INSERT INTO payments (bill_id, amount, method, paid_on) VALUES (1, 300, 'cash', now()), (1, 100, 'upi', now())");
  expect(await find(HARISH.phone)).toEqual({
    id, ...HARISH, pending_amount: 1000, address: { address_line: '', tehsil: '', district: '', pincode: '' },
    fields: [{ id: expect.any(Number), name: 'Sanwer', district: 'Indore', unit: 'bigha', amount: 5, acres: 3.1 }],
    last_booking: { booking_no, service: 'Seed Drill', wanted_on: today },
  });
});

test('a missed call needs only the number, a call from a new customer needs a name', async () => {
  const missed = await staff('POST', '/tickets', { phone: '98260 55555', source: 'missed_call' });
  expect(missed.status).toBe(201);
  expect(missed.data).toEqual({
    id: expect.any(Number), name: 'Unknown', phone: '9826055555', farmer_id: null, existing_customer: false,
    reason: 'booking', source: 'missed_call', status: 'open', created_at: expect.any(String),
    follow_up_on: addDays(today, 3), last_note: 'Missed call.',
  });
  expect((await staff('POST', '/tickets', { phone: '9826055555', source: 'call' })).status).toBe(400);
  await staff('POST', '/farmers', HARISH);
  const known = await staff('POST', '/tickets', { phone: HARISH.phone, source: 'call', reason: 'payment', note: 'Will pay' });
  expect(known.data).toMatchObject({ name: 'Harish Sharma', existing_customer: true, last_note: 'Will pay' });
  for (const wrong of [{ phone: '12' }, { reason: 'x' }, { source: 'website' }, { follow_up_on: addDays(today, -1) }]) {
    expect((await staff('POST', '/tickets', { phone: '9826055555', name: 'A', ...wrong })).status).toBe(400);
  }
});

test('the bell rings after 3 days, and a note moves it 3 days on', async () => {
  const { id } = await ticket();
  expect(await ids('/follow-ups')).toEqual([]);
  // Three days pass
  await pool.query('UPDATE tickets SET follow_up_on = follow_up_on - 2');
  expect(await ids('/follow-ups')).toEqual([]);
  await pool.query('UPDATE tickets SET follow_up_on = follow_up_on - 1');
  expect(await ids('/follow-ups')).toEqual([id]);
  expect(await ids('/tickets?status=due')).toEqual([id]);

  const noted = (await staff('POST', `/tickets/${id}/notes`, { note: 'Call later', next: 'follow_up' })).data;
  expect(noted.follow_up_on).toBe(addDays(today, 3));
  expect(noted.notes.map((n) => n.note)).toEqual(['Missed call.', 'Call later']);
  expect(await ids('/follow-ups')).toEqual([]);
});

test('a chosen day works, today rings at once, and closing stops it', async () => {
  const { id } = await ticket({ follow_up_on: today });
  expect(await ids('/follow-ups')).toEqual([id]);
  const closed = (await staff('POST', `/tickets/${id}/notes`, { note: 'Done', next: 'close', follow_up_on: null })).data;
  expect(closed).toMatchObject({ status: 'closed', follow_up_on: null });
  expect(await ids('/follow-ups')).toEqual([]);
  expect(await ids('/tickets?status=closed')).toEqual([id]);
  await staff('POST', `/tickets/${id}/notes`, { note: 'Called again', next: 'follow_up', follow_up_on: addDays(today, 7) });
  expect((await staff('GET', `/tickets/${id}`)).data).toMatchObject({ status: 'open', follow_up_on: addDays(today, 7) });
  for (const wrong of [{ note: ' ' }, { note: 'a', next: 'x' }, { note: 'a', follow_up_on: addDays(today, -1) }]) {
    expect((await staff('POST', `/tickets/${id}/notes`, wrong)).status).toBe(400);
  }
  expect((await staff('POST', '/tickets/999/notes', { note: 'a' })).status).toBe(404);
  expect((await staff('GET', '/tickets/abc')).status).toBe(404);
});

test('search finds a name, a number and a note, and symbols are plain text', async () => {
  const a = await ticket({ name: 'Mohan', note: 'Asked 50% off' });
  const b = await ticket({ phone: '9826077777' });
  expect(await ids('/tickets?search=moh')).toEqual([a.id]);
  expect(await ids('/tickets?search=98260%2077777')).toEqual([b.id]);
  expect(await ids('/tickets?search=%25')).toEqual([a.id]);
  expect(await ids('/tickets?search=zzz')).toEqual([]);
  expect(await ids('/tickets')).toEqual([b.id, a.id]);
});

test('a website request makes a ticket, and confirming the booking closes it', async () => {
  const booked = await call(null, 'POST', '/public/rent', REQUEST);
  expect(Object.keys(booked.data).sort()).toEqual(['booking_no', 'bookings', 'track_token']);
  await call(null, 'POST', '/public/rent', REQUEST);
  const [second, first] = (await staff('GET', '/tickets?status=open')).data;
  expect(first).toMatchObject({ source: 'website', name: 'Harish Sharma', existing_customer: false });
  expect(first.last_note).toBe(`Website request for ${today}: ${booked.data.booking_no} Seed Drill.`);
  expect(second.existing_customer).toBe(true);

  const booking = (await staff('GET', '/bookings')).data.find((b) => b.ticket_id === first.id);
  await staff('PATCH', `/bookings/${booking.id}`, { status: 'confirmed' });
  const closed = (await staff('GET', `/tickets/${first.id}`)).data;
  expect(closed).toMatchObject({ status: 'closed', last_note: `Booking ${booking.booking_no} confirmed.` });
  await staff('PATCH', `/bookings/${booking.id}`, { status: 'cancelled' });
  expect((await staff('GET', `/tickets/${first.id}`)).data.notes).toHaveLength(2);
});

test('staff book on the phone from a ticket', async () => {
  const { id: ticket_id } = await ticket({ phone: HARISH.phone });
  const farmer = (await staff('POST', '/farmers', HARISH)).data;
  const field = await staff('POST', `/farmers/${farmer.id}/fields`, { name: 'North', district: 'Indore', unit: 'bigha', amount: 5 });
  expect([field.status, field.data.acres]).toEqual([201, 3.1]);
  expect((await staff('POST', `/farmers/${farmer.id}/fields`, { name: 'N', district: 'Dhar', unit: 'hectare', amount: 5 })).status).toBe(400);
  expect((await staff('POST', '/farmers/999/fields', { name: 'N', district: 'Indore', unit: 'bigha', amount: 5 })).status).toBe(404);

  const body = { farmer_id: farmer.id, field_id: field.data.id, service_id: 2, wanted_on: today, crop: 'Wheat', days: null, ticket_id };
  const booked = await staff('POST', '/bookings', body);
  expect(booked.status).toBe(201);
  expect(booked.data).toMatchObject({
    status: 'confirmed', source: 'call', queue_position: 1, ticket_id, price: 900, crop: 'Wheat', field: { name: 'North' },
  });
  expect((await staff('GET', `/tickets/${ticket_id}`)).data).toMatchObject({ status: 'closed' });
  expect((await staff('POST', '/bookings', { ...body, field_id: null, service_id: 4, days: 2, ticket_id: null })).data)
    .toMatchObject({ days: 2, field: null, crop: '' });

  const other = (await staff('POST', '/farmers', { ...HARISH, phone: '9826099999' })).data;
  for (const wrong of [
    { farmer_id: 999 }, { farmer_id: other.id }, { field_id: null }, { service_id: 99 }, { service_id: 4 },
    { wanted_on: addDays(today, -1) }, { ticket_id: 999 },
  ]) {
    expect((await staff('POST', '/bookings', { ...body, ...wrong })).status, JSON.stringify(wrong)).toBe(400);
  }
});

test('only owner and staff can use the CRM', async () => {
  const { id } = await ticket();
  cookies.farmer = (await call('new', 'POST', '/signup', { ...HARISH, pin: '4321' })).cookie;
  for (const [who, status] of [['operator', 403], ['farmer', 403], ['nobody', 401]]) {
    for (const [method, path] of [
      ['GET', '/farmers?phone=9826012345'], ['POST', '/farmers'], ['POST', '/farmers/1/fields'], ['GET', '/tickets'],
      ['GET', `/tickets/${id}`], ['POST', '/tickets'], ['POST', `/tickets/${id}/notes`], ['GET', '/follow-ups'], ['POST', '/bookings'],
    ]) {
      expect((await call(who, method, path, method === 'POST' ? {} : undefined)).status, `${who} ${path}`).toBe(status);
    }
  }
  expect((await call('owner', 'GET', '/tickets')).status).toBe(200);
  await pool.query("DELETE FROM users WHERE role = 'farmer'");
});
