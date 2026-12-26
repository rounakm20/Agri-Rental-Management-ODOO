import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { createApp } from '../app.js';
import { createPool } from '../db/connection.js';
import { seedResources } from '../db/seedResources.js';
import { seedServices } from '../db/seedServices.js';
import { seedUsers } from '../db/seedUsers.js';
import { setupDatabase } from '../db/setupDatabase.js';
import { addDays, todayInIndia } from '../services/days.js';
import { sendQueued } from '../services/whatsapp.js';

const today = todayInIndia();
const PHONE = '9826012345';
const REAL = {
  MESSAGE_MODE: 'whatsapp', WHATSAPP_TOKEN: 'test-token', WHATSAPP_PHONE_NUMBER_ID: '555', WHATSAPP_API_VERSION: 'v1.0',
  WHATSAPP_APP_SECRET: 'test-app-secret', WHATSAPP_VERIFY_TOKEN: 'test-verify',
};
let pool;
let server;
let base;
let meta; // stands in for Meta, so nothing ever leaves this computer
let metaCalls;
let metaAnswer;
let uploads;
const cookies = {};

beforeAll(async () => {
  process.env.SESSION_SECRET ||= 'test-secret';
  uploads = await mkdtemp(join(tmpdir(), 'dharti-audio-'));
  process.env.UPLOAD_DIR = uploads;
  await setupDatabase(process.env.TEST_DATABASE_URL);
  pool = createPool(process.env.TEST_DATABASE_URL);
  await pool.query('TRUNCATE users, session CASCADE');
  await seedUsers(pool);
  meta = createServer(async (req, res) => {
    let body = '';
    for await (const part of req) body += part;
    metaCalls.push({ method: req.method, url: req.url, auth: req.headers.authorization, body: body && JSON.parse(body) });
    const { status = 200, data } = metaAnswer(req);
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(Buffer.isBuffer(data) ? data : JSON.stringify(data));
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => meta.once('listening', resolve));
  process.env.WHATSAPP_API_URL = `http://127.0.0.1:${meta.address().port}`;
});

beforeEach(async () => {
  server?.close();
  for (const name of [...Object.keys(REAL), 'MECHANIC_PHONE']) delete process.env[name];
  metaCalls = [];
  metaAnswer = () => ({ data: { messages: [{ id: `wamid.${metaCalls.length}` }] } });
  await pool.query('TRUNCATE messages, bot_chats, tickets, bookings, fields, farmers, services, land_units, resources CASCADE');
  await seedServices(pool);
  await seedResources(pool);
  server = createApp(pool).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}/api`;
  for (const [who, phone, pin] of [['staff', '9000000002', '2222'], ['ramesh', '9000000003', '3333']]) {
    cookies[who] ??= (await call(null, 'POST', '/login', { phone, pin })).cookie;
  }
});

afterAll(async () => {
  server?.close();
  meta?.close();
  await pool?.end();
  await rm(uploads, { recursive: true, force: true });
});

async function call(who, method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(who && { Cookie: cookies[who] }) },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null, cookie: res.headers.get('set-cookie')?.split(';')[0] };
}
const staff = (method, path, body) => call('staff', method, path, body);
const messages = async () => (await staff('GET', '/messages')).data;
const last = async () => (await messages()).at(-1);
const write = async (text, option_id) => {
  expect((await staff('POST', '/messages/test', { phone: PHONE, text, option_id })).status).toBe(201);
  return last();
};
const sent = async (template) => (await pool.query('SELECT phone, text FROM messages WHERE template = $1 ORDER BY id', [template])).rows;

test('a new farmer books in the chat, and staff confirm it', async () => {
  const hello = await write('Hi');
  expect(hello).toMatchObject({ direction: 'out', status: 'saved', phone: PHONE });
  expect(hello.options.map((o) => o.title)).toEqual(['ट्रैक्टर और रोटावेटर', 'सीड ड्रिल', 'कंबाइन हार्वेस्टर', 'छोटे औजार']);
  expect((await write('सीड ड्रिल', 'service:2')).text).toMatch(/नाम/);
  expect((await write('Harish Sharma')).text).toMatch(/गांव/);
  expect((await write('Sanwer')).options.map((o) => o.title)).toContain('Indore');
  expect((await write('Indore')).text).toMatch(/जमीन कितनी/);
  expect((await write('५ बीघा')).options.map((o) => o.title)).toEqual(['आज', 'कल', 'परसों']);
  const check = await write('2');
  expect(check.text).toMatch(/सीड ड्रिल\nगांव: Sanwer\n3.1 एकड़/);
  expect(check.text).toContain('₹2,790');
  const done = await write('हां, भेजें', 'yes');

  const [booking] = (await staff('GET', '/bookings')).data;
  expect(booking).toMatchObject({
    status: 'requested', source: 'whatsapp', wanted_on: addDays(today, 1),
    farmer: { name: 'Harish Sharma', phone: PHONE, village: 'Sanwer' }, field: { unit: 'bigha', amount: 5, acres: 3.1 },
  });
  expect(done.text).toContain(booking.booking_no);
  const token = /\/track\/([\w-]+)/.exec(done.text)[1];
  expect((await call(null, 'GET', `/public/track/${token}`)).data.booking_no).toBe(booking.booking_no);
  expect((await staff('GET', `/tickets/${booking.ticket_id}`)).data).toMatchObject({ source: 'whatsapp', status: 'open' });
  await staff('PATCH', `/bookings/${booking.id}`, { status: 'confirmed' });
  expect((await last()).text).toBe('नमस्ते Harish Sharma जी, आपकी सीड ड्रिल की बुकिंग पक्की है। कतार में आपका नंबर 1 है।');
});

test('a known farmer only picks the field, and can also take a new one or a tool', async () => {
  const farmer = (await staff('POST', '/farmers', { name: 'Harish', phone: PHONE, village: 'Sanwer' })).data;
  const field = (await staff('POST', `/farmers/${farmer.id}/fields`, { name: 'North', district: 'Indore', unit: 'acre', amount: 4 })).data;
  await write('नमस्ते');
  expect((await write('harvester chahiye')).options.map((o) => o.title)).toEqual(['North', 'नया खेत']);
  await write('North');
  expect((await write('कल')).text).toContain('₹8,000');
  await write('yes');
  expect((await staff('GET', '/bookings')).data[0].field.id).toBe(field.id);

  await write('Hi');
  await write('1');
  await write('नया खेत');
  await write('1');
  expect((await write('2 acre')).options).toHaveLength(3);
  expect((await write('आज')).text).toContain('प्रति घंटा');
  expect((await write('नहीं')).text).toMatch(/रद्द/);

  await write('Hi');
  expect((await write('औजार')).text).toMatch(/कितने दिन/);
  await write('2');
  expect((await write('आज')).text).toContain('₹600');
  await write('हां');
  expect((await staff('GET', '/bookings')).data).toHaveLength(2);
  expect((await staff('GET', '/bookings')).data[0]).toMatchObject({ days: 2, field: null });
});

test('dates in the past are asked again, and two misses give the chat to staff', async () => {
  await write('Hi');
  expect((await write('blah blah')).text).toMatch(/समझ नहीं आया/);
  expect((await write('still blah')).text).toMatch(/टीम आपको फोन/);
  const [ticket] = (await staff('GET', '/follow-ups')).data;
  expect(ticket).toMatchObject({ source: 'whatsapp', phone: PHONE, reason: 'booking', name: 'Unknown' });
  expect(ticket.last_note).toContain('still blah');

  // A question outside a booking joins the same open ticket
  expect((await write('मेरा बिल कितना है?')).text).toMatch(/टीम को मिल गया/);
  expect((await staff('GET', '/tickets')).data).toHaveLength(1);
  expect((await staff('GET', `/tickets/${ticket.id}`)).data.notes).toHaveLength(2);

  await write('hi');
  for (const text of ['4', 'Ram', 'Hatod', '1']) await write(text);
  for (const wrong of ['01/01/2020', '31/02']) {
    expect((await write(wrong)).text).toMatch(/समझ नहीं आया|टीम आपको/);
  }
  await write('hi');
  expect((await write('रद्द')).text).toMatch(/रद्द कर दिया/);
});

test('two quick taps on "yes" make one booking', async () => {
  await write('Hi');
  for (const text of ['4', 'Ram Singh', 'Hatod', '1', 'आज']) await write(text);
  await Promise.all([1, 2].map(() => staff('POST', '/messages/test', { phone: PHONE, text: 'हां, भेजें', option_id: 'yes' })));
  expect((await staff('GET', '/bookings')).data).toHaveLength(1);
});

test('farmers hear about every step of the work', async () => {
  process.env.MECHANIC_PHONE = '9000000008';
  await call(null, 'POST', '/public/rent', {
    name: 'Harish', phone: PHONE, village: 'Sanwer', district: 'Indore', service_id: 2, amount: 5, unit: 'bigha', wanted_on: today,
  });
  const [{ id, booking_no }] = (await staff('GET', '/bookings')).data;
  expect(await sent('request_received')).toEqual([{
    phone: PHONE, text: `नमस्ते Harish जी, आपका अनुरोध मिल गया है। बुकिंग नंबर: ${booking_no}। हम जल्द ही फोन करेंगे।`,
  }]);
  await staff('PATCH', `/bookings/${id}`, { status: 'confirmed' });
  const time = (hours) => new Date(Date.now() + hours * 3_600_000).toISOString();
  const plan = (resource_ids) => staff('POST', '/jobs', { booking_id: id, resource_ids, start: time(1), end: time(2) });
  await plan([101, 301, 501]);
  expect((await sent('machine_scheduled'))[0].text).toMatch(/^आपकी मशीन .+ बजे आएगी। ऑपरेटर: Ramesh Yadav जी।$/);
  await staff('POST', '/breakdowns', { resource_id: 101, note: 'Gearbox\n leaking' });
  expect(await sent('breakdown')).toHaveLength(1);
  expect(await sent('mechanic_alert')).toEqual([{ phone: '9000000008', text: expect.stringContaining('Gearbox leaking') }]);
  await plan([102, 301, 501]);
  await call('ramesh', 'POST', `/jobs/${id}/start`, { start_meter: 10 });
  const body = new FormData();
  for (const [key, value] of Object.entries({ end_meter: '12', acres: '3' })) body.append(key, value);
  await fetch(`${base}/jobs/${id}/finish`, { method: 'POST', headers: { Cookie: cookies.ramesh }, body });
  expect((await sent('job_finished'))[0].text).toContain('3 एकड़, राशि ₹2,700');
  await call('ramesh', 'POST', `/jobs/${id}/confirm`, { agreed: true });

  const [bill] = (await staff('GET', '/bills')).data;
  expect((await staff('POST', `/bills/${bill.id}/remind`)).status).toBe(204);
  expect((await sent('payment_reminder'))[0].text).toContain(`/bill/${bill.public_token}`);
  expect((await staff('POST', `/bills/${bill.id}/remind`)).status).toBe(409);
  expect((await call('ramesh', 'POST', `/bills/${bill.id}/remind`)).status).toBe(403);
  expect(metaCalls).toEqual([]); // fake mode sends nothing
});

test('a harvest reminds staff about the straw reaper', async () => {
  const farmer = (await staff('POST', '/farmers', { name: 'Harish', phone: PHONE, village: 'Sanwer' })).data;
  const field = (await staff('POST', `/farmers/${farmer.id}/fields`, { name: 'N', district: 'Indore', unit: 'acre', amount: 4 })).data;
  const { id } = (await staff('POST', '/bookings', { farmer_id: farmer.id, field_id: field.id, service_id: 3, wanted_on: today })).data;
  await pool.query("UPDATE bookings SET status = 'disputed' WHERE id = $1", [id]);
  await pool.query('INSERT INTO job_details (booking_id, start_meter, finished_at) VALUES ($1, 5, now())', [id]);
  await staff('POST', `/jobs/${id}/resolve`, { acres: 4, end_meter: 9, stuck_hours: 0, note: 'ok' });
  expect((await staff('GET', '/tickets')).data[0].last_note).toMatch(/straw reaper/);
});

test('moving a booking to the front keeps the others in order', async () => {
  const farmer = (await staff('POST', '/farmers', { name: 'Harish', phone: PHONE, village: 'Sanwer' })).data;
  const ids = [];
  for (let i = 0; i < 3; i++) ids.push((await staff('POST', '/bookings', { farmer_id: farmer.id, service_id: 4, days: 1, wanted_on: today })).data.id);
  expect((await staff('POST', `/bookings/${ids[2]}/move-up`, {})).status).toBe(400);
  expect((await staff('POST', `/bookings/${ids[2]}/move-up`, { reason: 'Rain' })).data.queue_position).toBe(1);
  expect((await staff('GET', '/bookings?status=confirmed')).data.map((b) => b.id)).toEqual([ids[2], ids[0], ids[1]]);
  await staff('PATCH', `/bookings/${ids[0]}`, { status: 'cancelled' });
  expect((await staff('POST', `/bookings/${ids[0]}/move-up`, { reason: 'x' })).status).toBe(409);
  expect((await call('ramesh', 'POST', `/bookings/${ids[1]}/move-up`, { reason: 'x' })).status).toBe(403);
  expect((await pool.query('SELECT reason FROM queue_moves')).rows).toEqual([{ reason: 'Rain' }]);
});

test("staff reset a farmer's PIN, but never a staff PIN", async () => {
  cookies.farmer = (await call(null, 'POST', '/signup', { name: 'Meena', phone: '9826099999', village: 'Hatod', pin: '4321' })).cookie;
  const reset = (phone, pin, who = 'staff') => call(who, 'POST', '/farmers/reset-pin', { phone, pin });
  expect((await reset('9826099999', '1')).status).toBe(400);
  expect((await reset('9000000001', '9999')).status).toBe(404);
  expect((await reset('9826099999', '8888', 'farmer')).status).toBe(403);
  expect((await reset('9826099999', '8888')).status).toBe(200);
  expect((await call('farmer', 'GET', '/me')).status).toBe(401);
  expect((await call(null, 'POST', '/login', { phone: '9826099999', pin: '8888' })).status).toBe(200);
  await pool.query("DELETE FROM users WHERE role = 'farmer'");
});

// From here on: the code for real WhatsApp, against the stand-in

test('waiting messages are sent once, and a refusal does not touch the booking', async () => {
  Object.assign(process.env, REAL);
  await staff('POST', '/farmers', { name: 'Harish', phone: PHONE, village: 'Sanwer' });
  const farmer = (await staff('GET', `/farmers?phone=${PHONE}`)).data;
  const book = () => staff('POST', '/bookings', { farmer_id: farmer.id, service_id: 4, days: 1, wanted_on: today });
  expect((await book()).status).toBe(201);
  expect((await last()).status).toBe('queued');
  await Promise.all([sendQueued(pool), sendQueued(pool)]);
  expect(metaCalls).toEqual([{
    method: 'POST', url: '/v1.0/555/messages', auth: 'Bearer test-token',
    body: {
      messaging_product: 'whatsapp', recipient_type: 'individual', to: `+91${PHONE}`, type: 'template',
      template: {
        name: 'booking_confirmed', language: { code: 'hi' },
        components: [{ type: 'body', parameters: [
          { type: 'text', parameter_name: 'name', text: 'Harish' },
          { type: 'text', parameter_name: 'service', text: 'छोटे औजार' },
          { type: 'text', parameter_name: 'position', text: '1' },
        ] }],
      },
    },
  }]);
  expect((await last()).status).toBe('sent');

  metaAnswer = () => ({ status: 400, data: { error: { code: 131026, message: 'x', error_data: { details: 'Not on WhatsApp' } } } });
  const second = (await book()).data;
  await sendQueued(pool);
  expect(await last()).toMatchObject({ status: 'failed', error: '131026: Not on WhatsApp' });
  expect((await staff('GET', `/bookings/${second.id}`)).data.status).toBe('confirmed');
});

const signed = (value, secret = REAL.WHATSAPP_APP_SECRET) => {
  const body = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ id: '1', changes: [{ field: 'messages', value: { metadata: { phone_number_id: '555' }, ...value } }] }],
  });
  return fetch(`${base}/webhooks/whatsapp`, {
    method: 'POST', body,
    headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': `sha256=${createHmac('sha256', secret).update(body).digest('hex')}` },
  });
};
const from = (id, message) => ({
  contacts: [{ wa_id: `91${PHONE}`, profile: { name: 'Harish S' } }], messages: [{ from: `91${PHONE}`, id, ...message }],
});

test('Meta can check the address, and only with the right token', async () => {
  const check = (token) => fetch(`${base}/webhooks/whatsapp?hub.mode=subscribe&hub.challenge=1158201444&hub.verify_token=${token}`);
  expect((await check('undefined')).status).toBe(403); // nothing is set up yet
  Object.assign(process.env, REAL);
  expect((await check('wrong')).status).toBe(403);
  const right = await check('test-verify');
  expect([right.status, await right.text()]).toEqual([200, '1158201444']);
});

test('a wrong signature is refused, and a repeated message is answered once', async () => {
  const hi = from('wamid.in1', { type: 'text', text: { body: 'Hi' } });
  expect((await signed(hi, '')).status).toBe(401); // no secret is set up yet
  Object.assign(process.env, REAL);
  expect((await signed(hi, 'other')).status).toBe(401);
  expect((await fetch(`${base}/webhooks/whatsapp`, { method: 'POST', body: '{}' })).status).toBe(401);
  expect(await messages()).toEqual([]);

  expect((await signed(hi)).status).toBe(200);
  expect((await signed(hi)).status).toBe(200);
  const list = await messages();
  expect(list.map((m) => [m.direction, m.status, m.name])).toEqual([['in', 'received', 'Harish S'], ['out', 'queued', 'Harish S']]);
  await sendQueued(pool);
  const { interactive } = metaCalls[0].body;
  expect(interactive).toMatchObject({ type: 'list', action: { button: 'चुनें' } });
  expect(interactive.action.sections[0].rows[1]).toEqual({ id: 'service:2', title: 'सीड ड्रिल', description: '₹900 / एकड़' });

  await signed(from('wamid.in2', { type: 'interactive', interactive: { type: 'list_reply', list_reply: { id: 'service:4', title: 'छोटे औजार' } } }));
  expect((await last()).text).toMatch(/नाम/);
  // For another number of the same business, or from another country
  await signed({ ...from('wamid.in3', { type: 'text', text: { body: 'Hi' } }), metadata: { phone_number_id: '999' } });
  await signed({ messages: [{ from: '16505551234', id: 'wamid.in4', type: 'text', text: { body: 'Hi' } }] });
  expect(await messages()).toHaveLength(4);
});

test('delivery news moves a message forward, never back', async () => {
  Object.assign(process.env, REAL);
  await signed(from('wamid.in1', { type: 'text', text: { body: 'Hi' } }));
  await sendQueued(pool);
  const news = (status, more) => signed({ statuses: [{ id: 'wamid.1', status, ...more }] });
  await news('read');
  await news('delivered');
  expect((await last()).status).toBe('read');
  await news('failed', { errors: [{ code: 131047, title: 'x', error_data: { details: 'More than 24 hours' } }] });
  expect(await last()).toMatchObject({ status: 'failed', error: '131047: More than 24 hours' });
});

test('a voice note becomes a ticket with the recording, which only the team can open', async () => {
  Object.assign(process.env, REAL);
  const sound = Buffer.from('OggS-test');
  metaAnswer = (req) => ({
    data: req.url === '/file' ? sound : { url: `${process.env.WHATSAPP_API_URL}/file`, mime_type: 'audio/ogg; codecs=opus', file_size: '9' },
  });
  expect((await signed(from('wamid.v1', { type: 'audio', audio: { id: 'media1', voice: true } }))).status).toBe(200);
  expect(metaCalls.map((c) => [c.url, c.auth])).toEqual([['/v1.0/media1', 'Bearer test-token'], ['/file', 'Bearer test-token']]);
  const [ticket] = (await staff('GET', '/follow-ups')).data;
  const link = /\/uploads\/[\w-]+\.ogg/.exec(ticket.last_note)[0];
  const open = (who) => fetch(base.replace('/api', '') + link, { headers: who ? { Cookie: cookies[who] } : {} });
  expect((await open(null)).status).toBe(401);
  expect(Buffer.from(await (await open('staff')).arrayBuffer())).toEqual(sound);

  metaAnswer = () => ({ status: 404, data: {} });
  await signed(from('wamid.v2', { type: 'audio', audio: { id: 'media2' } }));
  expect((await staff('GET', `/tickets/${ticket.id}`)).data.notes.at(-1).note).toMatch(/could not be saved/);
  await signed(from('wamid.p1', { type: 'image', image: { id: 'x' } }));
  expect((await staff('GET', '/tickets')).data).toHaveLength(1);
});

test('test messages are off with real WhatsApp, and only for staff', async () => {
  expect((await staff('GET', '/message-mode')).data).toEqual({ mode: 'fake' });
  for (const [method, path] of [['GET', '/messages'], ['GET', '/message-mode'], ['POST', '/messages/test']]) {
    expect((await call('ramesh', method, path)).status).toBe(403);
    expect((await call(null, method, path)).status).toBe(401);
  }
  expect((await staff('POST', '/messages/test', { phone: PHONE, text: ' ' })).status).toBe(400);
  Object.assign(process.env, REAL);
  expect((await staff('POST', '/messages/test', { phone: PHONE, text: 'Hi' })).status).toBe(409);
  expect((await staff('GET', '/message-mode')).data).toEqual({ mode: 'whatsapp' });
});
