import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { createApp } from '../app.js';
import { createPool } from '../db/connection.js';
import { seedResources } from '../db/seedResources.js';
import { seedServices } from '../db/seedServices.js';
import { seedUsers } from '../db/seedUsers.js';
import { setupDatabase } from '../db/setupDatabase.js';

const HOUR = 60 * 60 * 1000;
const indiaDay = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const today = indiaDay(Date.now());
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const RAMESH_DRILL = [101, 301, 501];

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
  base = `http://localhost:${server.address().port}`;
  for (const [who, phone, pin] of [
    ['owner', '9000000001', '1111'], ['staff', '9000000002', '2222'],
    ['ramesh', '9000000003', '3333'], ['mahesh', '9000000004', '4444'],
  ]) {
    cookies[who] ??= (await call(null, 'POST', '/login', { phone, pin })).cookie;
  }
});

afterAll(async () => {
  server?.close();
  await pool?.end();
});

async function call(who, method, path, body) {
  const isForm = body instanceof FormData;
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: { ...(!isForm && { 'Content-Type': 'application/json' }), ...(who && { Cookie: cookies[who] }) },
    body: isForm ? body : body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
}

// A job planned from 2 hours ago until 1 hour from now, unless told otherwise
async function planned({ service_id = 2, resource_ids = RAMESH_DRILL, from = -2, to = 1 } = {}) {
  const { data } = await call(null, 'POST', '/public/rent', {
    name: 'Harish Sharma', phone: '9826012345', village: 'Sanwer', district: 'Indore',
    service_id, amount: 5, unit: 'bigha', crop: '', wanted_on: today, note: '',
  });
  const { id } = (await call('staff', 'GET', '/bookings')).data.find((b) => b.booking_no === data.booking_no);
  await call('staff', 'PATCH', `/bookings/${id}`, { status: 'confirmed' });
  const made = await call('staff', 'POST', '/jobs', {
    booking_id: id, resource_ids,
    start: new Date(Date.now() + from * HOUR).toISOString(), end: new Date(Date.now() + to * HOUR).toISOString(),
  });
  expect(made.status).toBe(201);
  return { id, ...data };
}

function form(changes = {}, photo) {
  const fd = new FormData();
  const values = { end_meter: '105.5', acres: '3', stuck_hours: '0', stuck_reason: '', ...changes };
  for (const [key, value] of Object.entries(values)) fd.append(key, value);
  if (photo) fd.append('photo', new Blob([photo], { type: 'image/png' }), 'field.png');
  return fd;
}

const start = (id, who = 'ramesh', start_meter = 100) => call(who, 'POST', `/jobs/${id}/start`, { start_meter });
const finish = (id, changes, photo, who = 'ramesh') => call(who, 'POST', `/jobs/${id}/finish`, form(changes, photo));
const confirm = (id, body, who = 'ramesh') => call(who, 'POST', `/jobs/${id}/confirm`, body);
const myJobs = async (who, date = today) => (await call(who, 'GET', `/my-jobs?date=${date}`)).data.map((b) => b.id);
const track = async (job) => (await call(null, 'GET', `/public/track/${job.track_token}`)).data.status;

test('a job goes from the schedule to the operator, and everyone sees each new status', async () => {
  const job = await planned({ from: 1, to: 2 }); // finishing before the planned start is fine
  const day = indiaDay(Date.now() + HOUR);
  expect(await myJobs('ramesh', day)).toEqual([job.id]);
  expect(await myJobs('ramesh', '2030-01-01')).toEqual([]);

  const started = await start(job.id);
  expect(started.data).toMatchObject({ status: 'in_progress', job: { start_meter: 100, end_meter: null, amount: null, photo_url: null } });
  expect(await track(job)).toBe('in_progress');

  const finished = await finish(job.id, {}, PNG);
  expect(finished.status).toBe(200);
  expect(finished.data).toMatchObject({
    status: 'finished', job: { end_meter: 105.5, acres: 3, amount: 2700, farmer_confirmed: false },
  });
  expect(await track(job)).toBe('finished');
  expect((await call('staff', 'GET', `/bookings/${job.id}`)).data).toEqual({
    ...finished.data, farmer: { ...finished.data.farmer, pending_amount: 0 }, track_token: job.track_token, same_request: [],
  });

  const agreed = await confirm(job.id, { agreed: true });
  expect(agreed.data).toMatchObject({ status: 'billed', job: { farmer_confirmed: true } });
  expect(await track(job)).toBe('billed');
  expect((await confirm(job.id, { agreed: true })).status).toBe(409);
  expect((await confirm(job.id, { agreed: false, note: 'No' })).status).toBe(409);
  const { rows } = await pool.query('SELECT id, current_meter FROM resources WHERE current_meter IS NOT NULL');
  expect(rows).toEqual([{ id: 101, current_meter: 105.5 }]);
});

test('hourly work is priced without the stuck time, and never below zero', async () => {
  const rotavator = { service_id: 1, resource_ids: [101, 201, 501] };
  const first = await planned(rotavator);
  await start(first.id);
  expect((await finish(first.id, { stuck_hours: '1.5' })).status).toBe(400); // no reason
  expect((await finish(first.id, { stuck_hours: '1.5', stuck_reason: 'Mud' })).data.job).toMatchObject({
    amount: 4000, stuck_hours: 1.5, stuck_reason: 'Mud',
  });
  const second = await planned({ ...rotavator, from: 5, to: 6 });
  await start(second.id);
  expect((await finish(second.id, { stuck_hours: '9', stuck_reason: 'Mud' })).data.job.amount).toBe(0);
});

test("an operator never sees or changes another operator's job", async () => {
  const job = await planned();
  expect(await myJobs('mahesh')).toEqual([]);
  expect((await start(job.id, 'mahesh')).status).toBe(404);
  await start(job.id);
  expect((await finish(job.id, {}, PNG, 'mahesh')).status).toBe(404);
  await finish(job.id);
  expect((await confirm(job.id, { agreed: true }, 'mahesh')).status).toBe(404);
  expect((await start(99999)).status).toBe(404);
  expect((await start('abc')).status).toBe(404);
});

test('each role gets only its own job APIs', async () => {
  const { id } = await planned();
  cookies.farmer = (await call(null, 'POST', '/signup', { name: 'Meena', phone: '9826099999', village: 'Hatod', pin: '4321' })).cookie;
  for (const who of ['owner', 'staff', 'farmer', null]) {
    const no = who ? 403 : 401;
    expect((await call(who, 'GET', '/my-jobs')).status).toBe(no);
    expect((await start(id, who)).status).toBe(no);
    expect((await finish(id, {}, PNG, who)).status).toBe(no);
    expect((await confirm(id, { agreed: true }, who)).status).toBe(no);
  }
  for (const who of ['ramesh', 'farmer']) {
    expect((await call(who, 'POST', `/jobs/${id}/resolve`, {})).status).toBe(403);
  }
  await pool.query("DELETE FROM users WHERE role = 'farmer'");
});

test('steps cannot be skipped or done twice, also not at the same moment', async () => {
  const { id } = await planned();
  expect((await finish(id)).status).toBe(409);
  expect((await confirm(id, { agreed: true })).status).toBe(409);
  const starts = await Promise.all([start(id), start(id), start(id)]);
  expect(starts.map((r) => r.status).sort()).toEqual([200, 409, 409]);
  const ends = await Promise.all([finish(id), finish(id)]);
  expect(ends.map((r) => r.status).sort()).toEqual([200, 409]);
  expect((await call('staff', 'PATCH', `/bookings/${id}`, { status: 'cancelled' })).status).toBe(409);
});

test('wrong numbers are refused', async () => {
  const { id } = await planned();
  for (const meter of [-1, 'abc', '', null]) expect((await start(id, 'ramesh', meter)).status).toBe(400);
  await start(id);
  for (const wrong of [{ end_meter: '99' }, { end_meter: '' }, { acres: '0' }, { acres: '' }, { stuck_hours: '-1' }]) {
    expect((await finish(id, wrong)).status, JSON.stringify(wrong)).toBe(400);
  }
  expect((await finish(id)).status).toBe(200);
  expect((await confirm(id, { agreed: false, note: ' ' })).status).toBe(400);
  expect((await confirm(id, {})).status).toBe(400);
});

test('only real photos are kept, and only the team can open them', async () => {
  const { id } = await planned();
  await start(id);
  const countFiles = async () => (await pool.query('SELECT count(*)::int AS n FROM files')).rows[0].n;
  const before = await countFiles();
  expect((await finish(id, {}, Buffer.from('<script>alert(1)</script>'))).status).toBe(400);
  const tooBig = await finish(id, {}, Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]));
  expect([tooBig.status, tooBig.data.error]).toEqual([400, 'The photo must be JPG, PNG or WebP, up to 5 MB']);
  expect((await finish(id, { end_meter: '1' }, PNG)).status).toBe(400);
  expect(await countFiles()).toBe(before); // nothing left behind

  const { photo_url } = (await finish(id, {}, PNG)).data.job;
  expect(photo_url).toMatch(/^\/uploads\/[0-9a-f-]{36}\.png$/);
  const open = (who) => fetch(base + photo_url, { headers: who ? { Cookie: cookies[who] } : {} });
  expect((await open(null)).status).toBe(401);
  const seen = await open('staff');
  expect([seen.status, seen.headers.get('content-type')]).toEqual([200, 'image/png']);
  expect(Buffer.from(await seen.arrayBuffer())).toEqual(PNG);
  // iPhones play a voice note only if the server can send a part of a file
  const part = await fetch(base + photo_url, { headers: { Cookie: cookies.staff, Range: 'bytes=1-3' } });
  expect([part.status, part.headers.get('content-range'), await part.text()]).toEqual([206, `bytes 1-3/${PNG.length}`, 'PNG']);
  expect((await fetch(base + photo_url, { headers: { Cookie: cookies.staff, Range: 'bytes=99-' } })).status).toBe(416);
  expect((await fetch(`${base}/uploads/x.png`, { headers: { Cookie: cookies.staff } })).status).toBe(404);
});

test('the board gets the real end time, unless the next job has it', async () => {
  const endOf = async (id) => new Date((await call('staff', 'GET', `/bookings/${id}`)).data.ends_at).getTime();
  const early = await planned({ from: -2, to: 3 });
  await start(early.id);
  await finish(early.id);
  expect(Math.abs((await endOf(early.id)) - Date.now())).toBeLessThan(30_000);

  const late = await planned({ resource_ids: [102, 301, 502], from: 5, to: 6 });
  await start(late.id, 'mahesh');
  // As if it was planned long ago, with another job on that tractor since then
  await pool.query("UPDATE schedule SET starts_at = now() - interval '9 hours', ends_at = now() - interval '6 hours' WHERE booking_id = $1", [late.id]);
  await pool.query("INSERT INTO schedule (resource_id, kind, starts_at, ends_at) VALUES (102, 'repair', now() - interval '3 hours', now() + interval '1 hour')");
  const plannedEnd = await endOf(late.id);
  expect((await finish(late.id, {}, null, 'mahesh')).status).toBe(200);
  expect(await endOf(late.id)).toBe(plannedEnd);
});

test('staff settle a complaint once with new numbers', async () => {
  const job = await planned();
  await start(job.id);
  await finish(job.id);
  const settle = (body) => call('staff', 'POST', `/jobs/${job.id}/resolve`, { acres: 2.5, end_meter: 105, stuck_hours: 0, note: 'Measured again', ...body });
  expect((await settle()).status).toBe(409);
  const wrong = await confirm(job.id, { agreed: false, note: 'Acres are less' });
  expect(wrong.data).toMatchObject({ status: 'disputed', job: { dispute_note: 'Acres are less' } });
  expect(await track(job)).toBe('disputed');
  expect((await settle({ note: '' })).status).toBe(400);
  expect((await settle({ end_meter: 50 })).status).toBe(400);
  expect((await settle()).data).toMatchObject({ status: 'billed', job: { acres: 2.5, amount: 2250, farmer_confirmed: true } });
  expect((await settle()).status).toBe(409);
});
