import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { createApp } from '../app.js';
import { createPool } from '../db/connection.js';
import { seedParts } from '../db/seedParts.js';
import { seedResources } from '../db/seedResources.js';
import { seedServices } from '../db/seedServices.js';
import { seedTools } from '../db/seedTools.js';
import { seedUsers } from '../db/seedUsers.js';
import { setupDatabase } from '../db/setupDatabase.js';
import { todayInIndia } from '../services/days.js';
import { priceForHours } from '../services/toolPrice.js';

const today = todayInIndia();
const ADDRESS = { address_line: 'House 12, near temple', tehsil: 'Sanwer', district: 'Indore', pincode: '453551' };
const REQUEST = {
  name: 'Harish Sharma', phone: '9826012345', village: 'Sanwer', ...ADDRESS, unit: 'bigha', amount: 5, crop: 'Wheat', wanted_on: today,
};
const SPRAYER = 'Battery Sprayer 16L';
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
  await pool.query('TRUNCATE users, session, app_settings, tickets, bookings, fields, farmers, services, land_units, resources, tools CASCADE');
  await seedUsers(pool);
  await seedServices(pool);
  await seedResources(pool);
  await seedTools(pool);
  await seedParts(pool);
  server = createApp(pool).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}/api`;
  cookies.owner = (await login('9000000001', '1111')).cookie;
  cookies.staff = (await login('9000000002', '2222')).cookie;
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
const rent = (items, changes) => call(null, 'POST', '/public/rent', { ...REQUEST, items, ...changes });

test('one request with several things makes one ticket and one bill', async () => {
  const { status, data } = await rent([
    { service_id: 1, hours: 3 }, { service_id: 2 }, { service_id: 4, tool_name: SPRAYER, quantity: 2, days: 2 },
    { service_id: 4, tool_name: 'Power Weeder', hours: 3 },
  ]);
  expect(status).toBe(201);
  expect(data.bookings).toHaveLength(5);
  expect((await call('staff', 'GET', '/tickets?status=open')).data).toHaveLength(1);
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM fields');
  expect(rows[0].n).toBe(1);

  const slip = (await call(null, 'GET', `/public/slip/${data.bookings[3].track_token}`)).data;
  expect(slip).toMatchObject({ name: 'Harish Sharma', village: 'Sanwer', address: ADDRESS, by_meter: false, deposit: 3000 });
  expect(slip.items.map((i) => [i.quantity, i.unit, i.amount])).toEqual([
    [3, 'hour', 3000], [3.1, 'acre', 2790], [2, 'day', 600], [2, 'day', 600], [3, 'hour', 180],
  ]);
  expect(slip.total).toBe(7170);
  expect(JSON.stringify(slip)).not.toContain('9826012345');
  expect((await call(null, 'GET', '/public/slip/wrong')).status).toBe(404);

  // The ticket stays open until the last one is settled
  const list = (await call('staff', 'GET', '/bookings')).data;
  const [first, ...rest] = list;
  const ticket = async () => (await call('staff', 'GET', `/tickets/${first.ticket_id}`)).data.status;
  await call('staff', 'PATCH', `/bookings/${first.id}`, { status: 'cancelled' });
  expect(await ticket()).toBe('open');
  await Promise.all(rest.map((b) => call('staff', 'PATCH', `/bookings/${b.id}`, { status: 'confirmed' })));
  expect(await ticket()).toBe('closed');
  expect((await call('staff', 'GET', `/bookings/${first.id}`)).data.same_request).toHaveLength(4);
  expect((await call(null, 'GET', `/public/slip/${data.track_token}`)).data.total).toBe(6990);
});

test('every machine can have a time, and it never changes a price per acre', async () => {
  const { status, data } = await rent([
    { service_id: 1, days: 2 }, { service_id: 2, hours: 4 }, { service_id: 4, tool_name: SPRAYER, hours: 2 }, { service_id: 4, tool_name: 'Power Weeder', days: 3 },
  ]);
  expect(status).toBe(201);
  const { items, by_meter } = (await call(null, 'GET', `/public/slip/${data.track_token}`)).data;
  expect(items.map((i) => [i.days, i.hours, i.amount])).toEqual([[2, null, null], [null, 4, 2790], [null, 2, 120], [3, null, 900]]);
  expect(by_meter).toBe(true);
  expect((await rent([{ service_id: 2, hours: 4, days: 1 }])).status).toBe(400);
});

test('without expected hours the bill says the meter decides', async () => {
  const { data } = await rent([{ service_id: 1 }]);
  expect((await call(null, 'GET', `/public/slip/${data.track_token}`)).data).toMatchObject({ by_meter: true, total: 0, deposit: 0 });
});

test('wrong lists, addresses, names and numbers are refused and save nothing', async () => {
  const drill = [{ service_id: 2 }];
  for (const items of [
    [], 'x', [{ service_id: 99 }], [{ service_id: 2 }, { service_id: 2 }], [{ service_id: 4, tool_name: SPRAYER }],
    [{ service_id: 4, tool_name: SPRAYER, days: 1, hours: 1 }], [{ service_id: 4, tool_name: SPRAYER, quantity: 3, days: 1 }],
    [{ service_id: 4, tool_name: 'Rocket', days: 1 }], [{ service_id: 4, tool_name: SPRAYER, hours: 25 }],
  ]) expect((await rent(items)).status, JSON.stringify(items)).toBe(400);
  for (const wrong of [
    { tehsil: '' }, { pincode: '45355' }, { pincode: '053551' }, { address_line: 'x'.repeat(121) }, { name: 'H' }, { name: 'Harish 123' },
    { name: 'a'.repeat(51) }, { phone: '1826012345' }, { phone: '98260123456' }, { district: undefined },
  ]) expect((await rent(drill, wrong)).status, JSON.stringify(wrong)).toBe(400);
  expect((await pool.query('SELECT 1 FROM farmers')).rowCount).toBe(0);
  for (const name of ['हरीश शर्मा', "D'Souza A.", 'क्षितिज']) expect((await rent(drill, { name })).status, name).toBe(201);
});

test('a farmer sees and adds the whole request, with the address', async () => {
  const { data } = await rent([{ service_id: 2 }, { service_id: 4, tool_name: SPRAYER, days: 1 }]);
  cookies.farmer = (await call(null, 'POST', '/signup', { name: 'Harish', phone: '9826012345', village: 'Sanwer', pin: '4321' })).cookie;
  const added = await call('farmer', 'POST', '/my/bookings', { track_token: data.bookings[1].track_token });
  expect(added.data.booking_no).toBe(data.bookings.map((b) => b.booking_no).join(', '));
  const mine = (await call('farmer', 'GET', '/my/bookings')).data;
  expect(mine.map((b) => [b.tool_name, b.address.pincode])).toEqual([[SPRAYER, '453551'], [null, '453551']]);
});

test('tools farmers can choose: broken ones are not offered', async () => {
  const list = async () => (await call(null, 'GET', '/public/tools')).data;
  expect((await list())[0]).toEqual({ name: SPRAYER, kind: 'Sprayer', total: 2 });
  await pool.query('UPDATE tools SET broken = true WHERE id IN (1, 2)');
  expect((await list()).map((m) => [m.name, m.total])).toEqual([[SPRAYER, 1], ['Hand Seed Planter', 1], ['Brush Cutter', 1]]);
});

test('hours: a part of a day never costs more than the day', () => {
  expect([1, 5, 6, 24, 25, 30].map((h) => priceForHours(h, 300, 60))).toEqual([60, 300, 300, 300, 360, 600]);
});

test('a tool given for hours: late hours are billed, a few minutes are free', async () => {
  const farmer = (await call('staff', 'POST', '/farmers', { name: 'Harish', phone: '9826012345', village: 'Sanwer' })).data;
  const giveBack = async (minutesLate) => {
    const given = await call('staff', 'POST', '/tool-rentals', { tool_id: 1, farmer_id: farmer.id, hours: 2 });
    expect(given.status).toBe(201);
    await pool.query("UPDATE tool_rentals SET due_at = now() - $1::int * interval '1 minute' WHERE returned_on IS NULL", [minutesLate]);
    return (await call('staff', 'POST', `/tool-rentals/${given.data.rental.id}/return`, {})).data;
  };
  expect(await giveBack(-30)).toMatchObject({ rent: 120, late_hours: 0, bill_amount: 120 });
  expect(await giveBack(10)).toMatchObject({ late_hours: 0, bill_amount: 120 });
  expect(await giveBack(70)).toMatchObject({ rent: 120, late_hours: 1, late_fee: 60, bill_amount: 180 });
  expect(await giveBack(8 * 60)).toMatchObject({ rent: 120, late_hours: 8, late_fee: 180, bill_amount: 300 });
  const [bill] = (await call('staff', 'GET', '/bills')).data;
  expect(bill.items.at(-1)).toMatchObject({ label: `${SPRAYER} #1 (2 hours, 8 late, day price ₹300)`, unit: 'hour', amount: 300 });

  // Staff see on a new booking what the farmer still has to pay
  await rent([{ service_id: 2 }]);
  expect((await call('staff', 'GET', '/bookings')).data[0].farmer.pending_amount).toBe(720);
});

test('everyone starts with one PIN and must choose an own one', async () => {
  const add = (name, phone, role) => call('owner', 'POST', '/users', { name, phone, role });
  expect((await add('Suresh', '9000000009', 'operator')).data.error).toBe('Enter a PIN for this person');
  expect((await call('owner', 'GET', '/start-pin')).data).toEqual({ is_set: false });
  expect((await call('owner', 'PUT', '/start-pin', { pin: '1234' })).status).toBe(400);
  await call('owner', 'PUT', '/start-pin', { pin: '5829' });
  await add('Suresh', '9000000009', 'operator');
  await add('Kavita', '9000000008', 'staff');
  // A new starting PIN counts for everyone who has not changed it yet
  await call('owner', 'PUT', '/start-pin', { pin: '6194' });
  expect((await login('9000000009', '5829')).status).toBe(401);

  for (const [who, phone] of [['suresh', '9000000009'], ['kavita', '9000000008']]) {
    const first = await login(phone, '6194');
    expect(first.data.must_change_pin).toBe(true);
    cookies[who] = first.cookie;
  }
  expect((await call('kavita', 'GET', '/bookings')).status).toBe(403);
  expect((await call('suresh', 'GET', '/my-jobs')).status).toBe(403);
  expect((await call('suresh', 'GET', '/me')).status).toBe(200);

  const change = (current_pin, new_pin, who = 'suresh') => call(who, 'POST', '/change-pin', { current_pin, new_pin });
  expect((await change('0000', '7382')).status).toBe(400);
  for (const wrong of ['6194', '1234', '12']) expect((await change('6194', wrong)).status, wrong).toBe(400);
  const other = (await login('9000000009', '6194')).cookie;
  const changed = await change('6194', '7382');
  expect(changed.data).toEqual({ id: expect.any(Number), name: 'Suresh', phone: '9000000009', role: 'operator', active: true });
  expect((await call('suresh', 'GET', '/my-jobs')).status).toBe(200);
  cookies.other = other;
  expect((await call('other', 'GET', '/me')).status).toBe(401);
  expect((await login('9000000009', '7382')).status).toBe(200);
  // His own PIN stays when the starting PIN changes
  await call('owner', 'PUT', '/start-pin', { pin: '8263' });
  expect((await login('9000000009', '7382')).status).toBe(200);
  expect((await call(null, 'POST', '/change-pin', { current_pin: '1', new_pin: '2' })).status).toBe(401);
});

test('the owner adds people with a PIN for each, without a starting PIN', async () => {
  const add = (body) => call('owner', 'POST', '/users', body);
  for (const [name, phone, role] of [['Suresh', '9000000009', 'operator'], ['Kavita', '9000000008', 'staff']]) {
    expect((await add({ name, phone, role, pin: '1111' })).status).toBe(400);
    expect((await add({ name, phone, role, pin: '58' })).status).toBe(400);
    const made = await add({ name, phone, role, pin: '5829' });
    expect(made).toMatchObject({ status: 201, data: { must_change_pin: true } });
    cookies.person = (await login(phone, '5829')).cookie;
    expect((await call('person', 'POST', '/change-pin', { current_pin: '5829', new_pin: '7382' })).status).toBe(200);
    // Forgotten: the owner types a new one, and the person is logged out
    expect((await call('owner', 'PATCH', `/users/${made.data.id}`, { pin: '6194' })).data.must_change_pin).toBe(true);
    expect((await call('person', 'GET', '/me')).status).toBe(401);
    expect((await login(phone, '7382')).status).toBe(401);
    expect((await login(phone, '6194')).data.must_change_pin).toBe(true);
  }
  // A starting PIN set later does not replace a PIN the owner typed
  await call('owner', 'PUT', '/start-pin', { pin: '8263' });
  expect((await login('9000000009', '6194')).status).toBe(200);
  expect((await call('staff', 'POST', '/users', { name: 'Ajay', phone: '9000000007', role: 'staff', pin: '5829' })).status).toBe(403);
});

test('the owner adds a machine of a known kind, and one of a new kind that farmers can book', async () => {
  const add = (body) => call('owner', 'POST', '/machines', body);
  const swaraj = await add({ name: 'Swaraj 744', type: 'tractor', current_meter: 120, service_every: 250 });
  expect(swaraj).toMatchObject({ status: 201, data: { name: 'Swaraj 744', type: 'tractor', active: true, current_meter: 120 } });
  expect((await add({ name: 'swaraj 744', type: 'tractor' })).status).toBe(409);
  for (const wrong of [{ name: 'X' }, { name: 'New one' }, { name: 'New one', type: 'operator' }, { name: 'New one', type: 'rocket' }]) {
    expect((await add(wrong)).status, JSON.stringify(wrong)).toBe(400);
  }

  const new_type = { name: 'Thresher', price: 1200, price_per: 'hour', needs_tractor: true };
  const both = await Promise.all([1, 2].map((n) => add({ name: `Thresher #${n}`, new_type })));
  expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  const service = (await call(null, 'GET', '/public/services')).data.at(-1);
  expect(service).toMatchObject({ name: 'Thresher', price: 1200, price_per: 'hour' });
  expect((await call('owner', 'GET', '/machine-types')).data.find((t) => t.type === 'thresher')).toMatchObject({ services: 'Thresher', engine: false });
  // A Hindi name works too
  expect((await add({ name: 'पंप 1', new_type: { name: 'पंप', price: 200, price_per: 'hour' } })).data.type).toMatch(/^machine_\d+$/);

  await rent([{ service_id: service.id, hours: 2 }]);
  const booking = (await call('staff', 'GET', '/bookings')).data[0];
  await call('staff', 'PATCH', `/bookings/${booking.id}`, { status: 'confirmed' });
  const at = (h) => new Date(Date.now() + (24 + h) * 3_600_000).toISOString();
  const free = (await call('staff', 'GET', `/free-resources?service_id=${service.id}&start=${at(0)}&end=${at(2)}`)).data;
  expect(free.map((g) => g.type)).toEqual(['tractor', 'thresher', 'operator']);
  const planned = await call('staff', 'POST', '/jobs', { booking_id: booking.id, resource_ids: free.map((g) => g.items[0].id), start: at(0), end: at(2) });
  expect(planned.status).toBe(201);

  const thresher = planned.data.resources.find((r) => r.type === 'thresher');
  expect((await call('owner', 'PATCH', `/machines/${thresher.id}`, { active: false })).status).toBe(409);
  expect((await call('owner', 'PATCH', `/machines/${swaraj.data.id}`, { active: false })).data.active).toBe(false);
  expect((await call('staff', 'GET', '/resources')).data.some((r) => r.name === 'Swaraj 744')).toBe(false);
  expect((await call('owner', 'PATCH', '/machines/501', { active: false })).status).toBe(404); // an operator
});

test('new tools continue the numbers', async () => {
  expect((await call('owner', 'POST', '/tools', { name: 'battery sprayer 16l', kind: 'Sprayer', count: 2 })).status).toBe(201);
  await call('owner', 'POST', '/tools', { name: 'Water Pump', kind: 'Pump' });
  const names = (await call('staff', 'GET', '/tools')).data.sort((a, b) => a.id - b.id).slice(5).map((t) => [t.code, t.name]);
  expect(names).toEqual([['T-06', `${SPRAYER} #3`], ['T-07', `${SPRAYER} #4`], ['T-08', 'Water Pump #1']]);
  expect((await call('owner', 'POST', '/tools', { name: 'Drone', kind: 'Rocket' })).status).toBe(400);
});

test('staff correct an address, and book hours and a named tool on the phone', async () => {
  const farmer = (await call('staff', 'POST', '/farmers', { name: 'Harish', phone: '9826012345', village: 'Sanwer' })).data;
  expect((await call('staff', 'PATCH', `/farmers/${farmer.id}`, { village: 'Hatod', pincode: '12' })).status).toBe(400);
  expect((await call('staff', 'PATCH', `/farmers/${farmer.id}`, { village: 'Hatod', ...ADDRESS })).data).toMatchObject({ village: 'Hatod', address: ADDRESS });
  const booked = await call('staff', 'POST', '/bookings', { farmer_id: farmer.id, service_id: 4, wanted_on: today, hours: 3, tool_name: SPRAYER });
  expect(booked.data).toMatchObject({ hours: 3, days: null, hour_price: 60, tool_name: SPRAYER, address: ADDRESS });
  expect((await call('staff', 'POST', '/bookings', { farmer_id: farmer.id, service_id: 4, wanted_on: today })).status).toBe(400);
  expect((await call('owner', 'PATCH', '/services/4', { price: 350, hour_price: 70 })).data).toMatchObject({ price: 350, hour_price: 70 });
  expect((await call('owner', 'PATCH', '/services/2', { price: 950, hour_price: 70 })).data.hour_price).toBe(null);
});

test('an older database keeps its data when it is set up again', async () => {
  await rent([{ service_id: 2 }]);
  await call('owner', 'PATCH', '/services/4', { price: 300, hour_price: 80 });
  await setupDatabase(process.env.TEST_DATABASE_URL);
  expect((await call('staff', 'GET', '/bookings')).data).toHaveLength(1);
  expect((await call(null, 'GET', '/public/services')).data[3].hour_price).toBe(80);
});
