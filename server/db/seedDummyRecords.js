import { randomBytes } from 'node:crypto';
import { addDays, dayInIndia, daysBetween } from '../services/days.js';
import { FIRST_PHONE, LAST_PHONE } from '../services/dummyPhones.js';
import { addToBill } from '../services/makeBill.js';
import { priceForHours } from '../services/toolPrice.js';
import { DEPOSIT } from '../services/toolRentals.js';
import { transaction } from './transaction.js';

// Made-up customers and three months of work, so the pages look full in a demo.
// Every dummy customer has a phone from 9000000101 to 9000000199. That is how they are found
// again for removing. No WhatsApp message is ever saved here.
const SETTING = 'dummy_records';
const HOUR = 60 * 60 * 1000;
const GAP = HOUR; // the same driving gap as in services/bookMachines.js

const FIRST_NAMES = ['Mahendra', 'Suresh', 'Kamla', 'Dinesh', 'Gopal', 'Savitri', 'Jagdish', 'Rakesh', 'Manohar', 'Laxmi',
  'Bherulal', 'Santosh', 'Pushpa', 'Kailash', 'Narayan', 'Vikram', 'Radheshyam', 'Anil', 'Geeta', 'Mohan',
  'Balram', 'Prakash', 'Shanti', 'Ishwar', 'Devendra'];
const LAST_NAMES = ['Patel', 'Chouhan', 'Malviya', 'Solanki', 'Parmar', 'Jat', 'Rathore', 'Kushwaha', 'Dangi', 'Sisodiya'];
const PLACES = [ // village, tehsil, district, pincode
  ['Sanwer', 'Sanwer', 'Indore', '453551'], ['Mhow', 'Mhow', 'Indore', '453441'],
  ['Depalpur', 'Depalpur', 'Indore', '453115'], ['Hatod', 'Hatod', 'Indore', '453111'],
  ['Badnagar', 'Badnagar', 'Ujjain', '456771'], ['Tarana', 'Tarana', 'Ujjain', '456665'],
  ['Sonkatch', 'Sonkatch', 'Dewas', '455118'], ['Bagli', 'Bagli', 'Dewas', '455227'],
  ['Badnawar', 'Badnawar', 'Dhar', '454660'], ['Dharampuri', 'Dharampuri', 'Dhar', '454449'],
];
const FIELD_NAMES = ['Home Field', 'River Side', 'Well Field', 'Road Side', 'East Field'];
const LANDMARKS = ['Near Hanuman Mandir', 'Main Road', 'Near Panchayat Bhawan', 'School ke paas', 'Bus Stand ke paas'];

const ROTAVATOR = 1, DRILL = 2, HARVESTER = 3, TOOLS = 4; // ids from seedServices.js
const CROPS = {
  [ROTAVATOR]: ['Wheat', 'Garlic', 'Potato', 'Onion'], [DRILL]: ['Wheat', 'Gram', 'Mustard'], [HARVESTER]: ['Soybean', 'Maize'],
};
const HOURS_PER_ACRE = { [ROTAVATOR]: 1.1, [DRILL]: 0.9, [HARVESTER]: 0.7 };

// Always the same "random" numbers, so a mistake can be repeated and found
function randomFrom(seed) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const between = (from, to) => from + Math.floor(next() * (to - from + 1));
  const pick = (list) => list[between(0, list.length - 1)];
  const shuffle = (list) => list.map((item) => [next(), item]).sort((a, b) => a[0] - b[0]).map(([, item]) => item);
  return { next, between, pick, shuffle };
}

const round1 = (n) => Math.round(n * 10) / 10;
const at = (day, hour) => new Date(Date.parse(`${day}T00:00:00+05:30`) + hour * HOUR);
const token = () => randomBytes(16).toString('base64url');

async function insert(db, table, row) {
  const names = Object.keys(row);
  const { rows } = await db.query(
    `INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
    Object.values(row)
  );
  return rows[0];
}

// Gives back how many rows were added, or null when the dummy records are already there
export function addDummyRecords(pool, now = new Date()) {
  return transaction(pool, async (db) => {
    const first = await db.query("INSERT INTO app_settings (name, value) VALUES ($1, '{}') ON CONFLICT DO NOTHING", [SETTING]);
    if (first.rowCount === 0) return null;
    const taken = await db.query(
      `SELECT 1 FROM farmers WHERE phone BETWEEN $1 AND $2 UNION ALL SELECT 1 FROM tickets WHERE phone BETWEEN $1 AND $2 LIMIT 1`,
      [FIRST_PHONE, LAST_PHONE]
    );
    if (taken.rowCount > 0) throw new Error(`Someone already uses a phone number from ${FIRST_PHONE} to ${LAST_PHONE}`);
    await db.query('LOCK TABLE resources, schedule, tools, tool_rentals IN SHARE ROW EXCLUSIVE MODE');
    return fill(db, now);
  });
}

async function fill(db, now) {
  const { next, between, pick, shuffle } = randomFrom(2026);
  const today = dayInIndia(now);
  const dayAt = (offset) => addDays(today, offset);
  const all = async (sql, values) => (await db.query(sql, values)).rows;

  const services = new Map((await all('SELECT * FROM services')).map((s) => [s.id, s]));
  const needs = await all('SELECT * FROM service_needs');
  // The people of the dummy team (9000000011 ...) get the dummy work, if there are any. So a real
  // operator never sees a dummy job.
  const everything = await all(`SELECT r.*, coalesce(u.phone LIKE '90000000%', false) AS made_up
                                FROM resources r LEFT JOIN users u ON u.id = r.user_id WHERE r.active ORDER BY r.id`);
  const madeUpOperators = everything.some((m) => m.made_up);
  const machines = everything.filter((m) => m.type !== 'operator' || m.made_up || !madeUpOperators);
  for (const id of [ROTAVATOR, DRILL, HARVESTER, TOOLS]) {
    if (!services.has(id)) throw new Error('Run npm run db:seed first, the services are missing');
  }
  const staff = (await all("SELECT id FROM users WHERE active AND role IN ('staff', 'owner') ORDER BY phone LIKE '90000000%' DESC, role = 'owner', id LIMIT 1"))[0]?.id ?? null;
  const ofType = (type) => machines.filter((m) => m.type === type);
  const typesOf = (serviceId) => needs.filter((n) => n.service_id === serviceId).map((n) => n.resource_type);

  // Farmers and their fields
  const landUnits = await all("SELECT * FROM land_units WHERE unit = 'bigha'");
  const farmers = [];
  for (let i = 0; i < 50; i++) {
    const [village, tehsil, district, pincode] = PLACES[i % PLACES.length];
    const farmer = await insert(db, 'farmers', {
      name: `${FIRST_NAMES[i % 25]} ${LAST_NAMES[(i * 3 + Math.floor(i / 25)) % 10]}`, phone: String(Number(FIRST_PHONE) + i),
      village, address_line: pick(LANDMARKS), tehsil, district, pincode,
    });
    const land = landUnits.find((u) => u.district === district);
    if (!land) throw new Error(`No bigha size saved for ${district}`);
    const amount = between(4, 13);
    farmer.field = await insert(db, 'fields', {
      farmer_id: farmer.id, name: pick(FIELD_NAMES), district, unit: 'bigha', amount,
      acres: Math.round(amount * land.acres_per_unit * 100) / 100,
    });
    farmers.push(farmer);
  }
  let turn = 0;
  const order = [...shuffle(farmers), ...shuffle(farmers), ...shuffle(farmers)];
  const nextFarmer = () => order[turn++ % order.length];

  // What is already on the board, so nothing is ever booked twice
  const busy = new Map(machines.map((m) => [m.id, []]));
  for (const row of await all('SELECT resource_id, starts_at, ends_at FROM schedule')) {
    busy.get(row.resource_id)?.push([row.starts_at, row.ends_at]);
  }
  const isFree = (id, start, end, gap) => busy.get(id).every(([from, to]) => to - 0 + gap <= start - 0 || end - 0 + gap <= from - 0);
  const take = (ids, start, end) => ids.forEach((id) => busy.get(id).push([start, end]));

  const findSlot = (serviceId, start, end) => {
    const ids = typesOf(serviceId).map((type) => shuffle(ofType(type)).find((m) => isFree(m.id, start, end, GAP))?.id);
    if (ids.length === 0 || ids.includes(undefined)) return null;
    take(ids, start, end);
    return { ids, start, end };
  };
  // Tries random days and start times until machines and an operator are free
  const place = (serviceId, farmer, from, to) => {
    const hours = Math.min(8, Math.max(2, Math.round(farmer.field.acres * HOURS_PER_ACRE[serviceId] * 2) / 2));
    for (let i = 0; i < 400; i++) {
      const day = dayAt(between(from, to));
      const start = at(day, between(7, 17));
      const end = new Date(start - 0 + hours * HOUR);
      const over = from >= 0 ? start - now < 2 * HOUR : end > now;
      if (over || end > at(day, 20)) continue;
      const slot = findSlot(serviceId, start, end);
      if (slot) return slot;
    }
    throw new Error('No free machine time found for the dummy jobs');
  };

  const added = { repairs: [], expenses: [], diesel: [], schedule: [], meters: [] };

  // Repairs come first, so the jobs go around them. The last one is still open.
  const engines = [...ofType('tractor'), ...ofType('harvester')];
  const repairPlan = [
    ['harvester', -70, 15, 'Cutter bar blade broken', 'New blades fitted', 6500],
    ['tractor', -52, 13, 'Clutch plate slipping', 'Clutch plate changed', 8200],
    ['rotavator', -38, 12, 'Three blades broken', 'Blades changed', 2400],
    ['seed_drill', -24, 14, 'Seed pipe blocked and cracked', 'Two pipes changed', 900],
    ['tractor', -12, 15, 'Hydraulic oil leak', 'Oil seal changed', 1800],
    ['harvester', -1, 16, 'V-belt is torn', null, null],
  ];
  for (const [type, offset, hour, problem, fix, cost] of repairPlan) {
    const machine = pick(ofType(type));
    if (!machine) throw new Error(`There is no active ${type.replace('_', ' ')}`);
    const start = at(dayAt(offset), hour);
    const end = fix ? new Date(start - 0 + 20 * HOUR) : at(dayAt(offset + 2), 0);
    const repair = await insert(db, 'repairs', {
      resource_id: machine.id, note: fix ? `${problem} — Fixed: ${fix}` : problem, status: fix ? 'fixed' : 'open',
      cost, reported_at: start, reported_by: staff, fixed_at: fix ? end : null,
    });
    added.repairs.push(repair.id);
    if (isFree(machine.id, start, end, 0)) {
      take([machine.id], start, end);
      await insert(db, 'schedule', { resource_id: machine.id, kind: 'repair', note: problem, repair_id: repair.id, starts_at: start, ends_at: end });
    }
  }
  for (const offset of [-17, -6, 2]) {
    const start = at(dayAt(offset), 6);
    const end = at(dayAt(offset), 21);
    const operator = shuffle(ofType('operator')).find((o) => isFree(o.id, start, end, 0));
    if (!operator) continue;
    take([operator.id], start, end);
    added.schedule.push((await insert(db, 'schedule', {
      resource_id: operator.id, kind: 'leave', note: 'Family function', starts_at: start, ends_at: end,
    })).id);
  }

  // Machine jobs: done, running and planned
  const bookings = [];
  const addJob = (serviceId, status, from, to) => {
    const farmer = nextFarmer();
    const slot = place(serviceId, farmer, from, to);
    const created = new Date(Math.min(slot.start - between(50, 190) * HOUR, now - between(5, 60) * HOUR));
    bookings.push({ farmer, serviceId, status, slot, wanted: dayInIndia(slot.start), created });
  };
  // The running job started an hour ago
  const running = nextFarmer();
  const runningStart = new Date(now - HOUR);
  const runningSlot = [ROTAVATOR, DRILL].reduce(
    (slot, id) => slot ?? ((found) => found && { ...found, serviceId: id })(findSlot(id, runningStart, new Date(now - 0 + 3 * HOUR))), null
  );
  if (!runningSlot) throw new Error('No machine is free right now for the running dummy job');
  bookings.push({
    farmer: running, serviceId: runningSlot.serviceId, status: 'in_progress', slot: runningSlot, wanted: dayInIndia(runningStart),
    created: new Date(runningStart - 70 * HOUR),
  });
  for (let i = 0; i < 10; i++) addJob(HARVESTER, 'billed', i < 5 ? -85 : -54, i < 5 ? -58 : -36);
  for (let i = 0; i < 50; i++) addJob(i % 2 ? DRILL : ROTAVATOR, 'billed', i < 14 ? -60 : -30, i < 14 ? -31 : -1);
  for (let i = 0; i < 8; i++) addJob(i % 2 ? DRILL : ROTAVATOR, 'scheduled', i < 2 ? 0 : 1, i < 2 ? 1 : 8);
  // The four latest ones are not on a bill yet
  const done = bookings.filter((b) => b.status === 'billed').sort((a, b) => a.slot.end - b.slot.end);
  done.slice(-2).forEach((b) => { b.status = 'finished'; });
  done.slice(-4, -2).forEach((b) => { b.status = 'disputed'; });

  // Bookings without a machine yet
  const addWaiting = (count, status, isTool) => {
    for (let i = 0; i < count; i++) {
      const old = status === 'cancelled';
      const created = new Date(now - (old ? between(100, 1500) : status === 'requested' ? between(2, 46) : between(50, 120)) * HOUR);
      bookings.push({
        farmer: nextFarmer(), serviceId: isTool ? TOOLS : pick([ROTAVATOR, DRILL]), status, created,
        wanted: old ? addDays(dayInIndia(created), between(2, 5)) : dayAt(between(1, 9)),
      });
    }
  };
  addWaiting(6, 'requested', false);
  addWaiting(6, 'confirmed', false);
  addWaiting(5, 'cancelled', false);
  addWaiting(2, 'requested', true);
  addWaiting(1, 'confirmed', true);
  addWaiting(1, 'cancelled', true);

  // Small tools: 3 are out now, one of them late, and 17 came back
  const tools = await all(
    `SELECT id, name FROM tools t WHERE NOT broken
       AND NOT EXISTS (SELECT 1 FROM tool_rentals r WHERE r.tool_id = t.id AND r.returned_on IS NULL) ORDER BY id`
  );
  if (tools.length < 3) throw new Error('At least 3 small tools must be here in the shed');
  const model = (tool) => tool.name.replace(/\s*#\d+$/, '');
  const toolService = services.get(TOOLS);
  const canHours = Boolean(toolService.hour_price);
  const toolBusy = new Map(tools.map((t) => [t.id, []]));
  for (const r of await all('SELECT tool_id, taken_on, returned_on FROM tool_rentals')) {
    toolBusy.get(r.tool_id)?.push([r.taken_on, r.returned_on]);
  }
  const rentals = [
    { tool: tools[0], taken: dayAt(-1), days: 2, booked: true },
    { tool: tools[1], taken: dayAt(-4), days: 2, booked: true },
    canHours
      ? { tool: tools[2], taken: dayInIndia(new Date(now - HOUR)), hours: 5, dueAt: new Date(now - 0 + 4 * HOUR) }
      : { tool: tools[2], taken: today, days: 1 },
  ];
  rentals.forEach((r) => toolBusy.get(r.tool.id).push([r.taken, '9999-12-31']));
  for (let tries = 0; rentals.length < 20; tries++) {
    if (tries > 5000) throw new Error('No free tool found for the dummy rentals');
    const tool = pick(tools);
    const taken = dayAt(-between(5, 80));
    const hours = canHours && next() < 0.35 ? between(2, 7) : null;
    const days = hours ? null : between(1, 4);
    const late = !hours && next() < 0.25 ? between(1, 2) : 0;
    const returned = hours ? taken : addDays(taken, days + late);
    if (returned > today || toolBusy.get(tool.id).some(([from, to]) => from <= returned && to >= taken)) continue;
    toolBusy.get(tool.id).push([taken, returned]);
    const damage = rentals.length === 9 ? 200 : 0;
    rentals.push({ tool, taken, days, hours, late, returned, damage, booked: rentals.length < 11, dueAt: hours ? at(taken, 9 + hours) : null });
  }
  for (const rental of rentals) {
    rental.farmer = nextFarmer();
    if (!rental.booked) continue;
    rental.booking = {
      farmer: rental.farmer, serviceId: TOOLS, status: rental.returned ? 'billed' : 'in_progress', wanted: rental.taken,
      created: new Date(at(rental.taken, 9) - between(24, 70) * HOUR), days: rental.days, hours: rental.hours, toolName: model(rental.tool),
    };
    bookings.push(rental.booking);
  }

  // Website and WhatsApp requests always come with a ticket, phone bookings do not
  bookings.sort((a, b) => a.created - b.created);
  const online = [...bookings.filter((b) => b.status === 'requested'), ...shuffle(bookings.filter((b) => b.status !== 'requested')).slice(0, 12)];
  const tickets = [];
  const seen = new Set();
  for (const booking of bookings) {
    const known = seen.has(booking.farmer.id);
    seen.add(booking.farmer.id);
    booking.source = 'call';
    if (!online.includes(booking)) continue;
    booking.source = next() < 0.6 ? 'website' : 'whatsapp';
    const open = booking.status === 'requested';
    booking.ticket = {
      phone: booking.farmer.phone, name: booking.farmer.name, farmer_id: known ? booking.farmer.id : null, reason: 'booking',
      source: booking.source, created: booking.created, followUp: open ? addDays(dayInIndia(booking.created), 3) : null,
      notes: () => {
        const from = booking.source === 'website' ? 'Website' : 'WhatsApp';
        const what = booking.toolName ?? services.get(booking.serviceId).name;
        const lines = [`${from} request for ${booking.wanted}: ${booking.saved.booking_no} ${what}.`];
        if (!open) lines.push(`Booking ${booking.saved.booking_no} ${booking.status === 'cancelled' ? 'cancelled' : 'confirmed'}.`);
        return lines;
      },
    };
    tickets.push(booking.ticket);
  }
  // After each harvest staff ask about the straw, the same as in services/makeBill.js
  for (const booking of bookings.filter((b) => b.serviceId === HARVESTER)) {
    tickets.push({
      phone: booking.farmer.phone, name: booking.farmer.name, farmer_id: booking.farmer.id, reason: 'booking', source: 'call',
      created: booking.slot.end, followUp: null,
      notes: () => [`Harvest done (${booking.saved.booking_no}). Ask if they want the straw reaper.`, 'Asked. Not needed this time.'],
    });
  }
  const [complaint1, complaint2] = bookings.filter((b) => b.status === 'disputed').map((b) => b.farmer);
  const calls = [ // farmer (null = new customer), source, reason, hours ago, follow-up in days (null = closed), notes
    [complaint1, 'call', 'complaint', 40, 0, ['Farmer says the hours on the bill are too many.']],
    [complaint2, 'call', 'complaint', 70, -1, ['Farmer says less land was sown. Check with the operator.']],
    [nextFarmer(), 'call', 'payment', 75, 0, ['Will pay after selling the crop at the mandi. Call again.']],
    [nextFarmer(), 'call', 'payment', 120, -2, ['Asked for the bill link again.']],
    [null, 'missed_call', 'booking', 3, 3, ['Missed call.']],
    [null, 'missed_call', 'booking', 20, 2, ['Missed call.']],
    [null, 'call', 'booking', 50, 1, ['Wants the price of the harvester for 12 bigha.']],
    [nextFarmer(), 'call', 'booking', 400, null, ['Asked about seed drill price.', 'Will book next season.']],
    [nextFarmer(), 'call', 'payment', 700, null, ['Asked how to pay by UPI.', 'Paid, thank you.']],
    [null, 'missed_call', 'booking', 900, null, ['Missed call.', 'Called back, wrong number.']],
  ];
  calls.forEach(([farmer, source, reason, hoursAgo, followIn, notes], i) => tickets.push({
    phone: farmer?.phone ?? String(Number(LAST_PHONE) - i), name: farmer?.name ?? (source === 'call' ? 'Ramlal Meena' : null),
    farmer_id: farmer?.id ?? null, reason, source, created: new Date(now - hoursAgo * HOUR),
    followUp: followIn === null ? null : dayAt(followIn), notes: () => notes,
  }));
  tickets.sort((a, b) => a.created - b.created);
  for (const t of tickets) {
    t.id = (await insert(db, 'tickets', {
      phone: t.phone, name: t.name, farmer_id: t.farmer_id, reason: t.reason, source: t.source,
      status: t.followUp ? 'open' : 'closed', created_at: t.created, follow_up_on: t.followUp,
    })).id;
  }

  for (const b of bookings) {
    const service = services.get(b.serviceId);
    const isTool = b.serviceId === TOOLS;
    if (isTool && !b.toolName) Object.assign(b, { toolName: model(pick(tools)), days: between(1, 3) });
    const { farmer } = b;
    b.saved = await insert(db, 'bookings', {
      track_token: token(), source: b.source, farmer_id: farmer.id, field_id: isTool ? null : farmer.field.id, service_id: b.serviceId,
      contact_name: farmer.name, village: farmer.village, address_line: farmer.address_line, tehsil: farmer.tehsil,
      district: farmer.district, pincode: farmer.pincode, crop: isTool ? '' : pick(CROPS[b.serviceId]), wanted_on: b.wanted,
      days: b.days ?? null, hours: b.hours ?? null, hour_price: b.hours ? service.hour_price : null, tool_name: b.toolName ?? null,
      price: service.price, status: b.status, created_at: b.created,
      queue_at: new Date(Math.min(b.created - 0 + 2 * HOUR, now)), ticket_id: b.ticket?.id ?? null,
    });
  }
  for (const t of tickets) {
    const notes = t.notes();
    for (let i = 0; i < notes.length; i++) {
      await insert(db, 'ticket_notes', { ticket_id: t.id, note: notes[i], created_at: new Date(Math.min(t.created - 0 + i * 2 * HOUR, now)) });
    }
  }

  // The board, the meter readings and the diesel, from the oldest job to the newest
  const jobs = bookings.filter((b) => b.slot).sort((a, b) => a.slot.start - b.slot.start);
  const typeOf = new Map(machines.map((m) => [m.id, m.type]));
  const engineOf = (b) => b.slot.ids.find((id) => ['tractor', 'harvester'].includes(typeOf.get(id)));
  for (const b of jobs.filter((job) => job.slot.end <= now)) {
    const planned = (b.slot.end - b.slot.start) / HOUR;
    b.stuck = next() < 0.12 ? 0.5 : 0;
    b.meterHours = round1(planned - 0.1 * between(0, 3));
  }
  // A machine that already has a meter reading ends exactly there again
  const meter = new Map(engines.map((m, i) => {
    const used = jobs.filter((b) => b.meterHours && engineOf(b) === m.id).reduce((sum, b) => sum + b.meterHours, 0);
    return [m.id, m.current_meter === null ? 1240 + i * 385 : round1(Math.max(0, m.current_meter - used))];
  }));
  const startMeter = new Map(meter);
  const items = [];
  for (const b of jobs) {
    for (const id of b.slot.ids) {
      await insert(db, 'schedule', { resource_id: id, booking_id: b.saved.id, kind: 'job', starts_at: b.slot.start, ends_at: b.slot.end });
    }
    if (b.status === 'scheduled') continue;
    const engine = engineOf(b);
    const start = meter.get(engine);
    if (b.status === 'in_progress') {
      await insert(db, 'job_details', { booking_id: b.saved.id, start_meter: start });
      continue;
    }
    const end = round1(start + b.meterHours);
    meter.set(engine, end);
    const { price, price_per: unit, name } = services.get(b.serviceId);
    const quantity = unit === 'hour' ? round1(b.meterHours - b.stuck) : b.farmer.field.acres;
    const amount = Math.round(quantity * price);
    await insert(db, 'job_details', {
      booking_id: b.saved.id, start_meter: start, end_meter: end, acres: b.farmer.field.acres, stuck_hours: b.stuck,
      stuck_reason: b.stuck ? 'Field was wet' : '', amount, farmer_confirmed: b.status === 'billed',
      dispute_note: b.status === 'disputed' ? 'Farmer does not agree with the numbers' : '', finished_at: b.slot.end,
    });
    if (b.status === 'billed') {
      items.push({
        farmerId: b.farmer.id, bookingId: b.saved.id, label: `${name} (${b.saved.booking_no})`,
        quantity, unit, price, amount, doneOn: dayInIndia(b.slot.end),
      });
    }
  }
  for (const m of engines) {
    if (m.current_meter !== null) continue;
    // The first tractor needs a service now, the others only count from their first job
    const reading = meter.get(m.id);
    const last = m.last_service_meter ?? (m === engines[0] && m.service_every ? round1(reading - m.service_every - 12) : startMeter.get(m.id));
    await db.query('UPDATE resources SET current_meter = $2, last_service_meter = $3 WHERE id = $1', [m.id, reading, last]);
    added.meters.push({ id: m.id, last_service_meter: m.last_service_meter });
  }

  const operatorUser = new Map(machines.map((m) => [m.id, m.user_id]));
  const fuelled = shuffle(jobs.filter((b) => b.meterHours)).slice(0, 30).sort((a, b) => a.slot.start - b.slot.start);
  for (const b of fuelled) {
    const litres = Math.round(b.meterHours * (b.serviceId === HARVESTER ? 9 : 5));
    added.diesel.push((await insert(db, 'diesel', {
      resource_id: engineOf(b), booking_id: b.saved.id, litres, cost: litres * 92,
      user_id: b.slot.ids.map((id) => operatorUser.get(id)).find(Boolean) ?? staff, created_at: b.slot.start,
    })).id);
  }

  // Money that goes out every month: the 5th of the last three months
  const fifths = [];
  for (let day = today; fifths.length < 3; day = addDays(day, -1)) if (day.endsWith('-05')) fifths.unshift(day);
  const loans = [ofType('tractor')[0], ofType('tractor').at(-1), ofType('harvester')[0]];
  const expenses = [
    ...fifths.flatMap((day) => loans.map((m, i) => [m.id, 'emi', [7500, 9000, 12000][i], day, 'Monthly EMI'])),
    ...fifths.slice(1).map((day) => [loans[0].id, 'wages', 9000, day, 'Operator wages']),
    [loans[0].id, 'other', 3200, dayAt(-41), 'Tyre repair and air'], [loans[1].id, 'other', 5400, dayAt(-27), 'Insurance'],
    [loans[1].id, 'repair', 2600, dayAt(-9), 'Service: engine oil and filters'],
  ].sort((a, b) => (a[3] < b[3] ? -1 : 1));
  for (const [resource_id, kind, amount, spent_on, note] of expenses) {
    added.expenses.push((await insert(db, 'expenses', { resource_id, kind, amount, spent_on, note, user_id: staff })).id);
  }

  // Tools, with the same bill text as in services/toolRentals.js
  rentals.sort((a, b) => (a.taken < b.taken ? -1 : 1));
  for (const r of rentals) {
    const rental = await insert(db, 'tool_rentals', {
      tool_id: r.tool.id, farmer_id: r.farmer.id, booking_id: r.booking?.saved.id ?? null, price: toolService.price, taken_on: r.taken,
      due_on: r.hours ? dayInIndia(r.dueAt) : addDays(r.taken, r.days), returned_on: r.returned ?? null, condition_out: 'Good',
      condition_in: r.returned ? (r.damage ? 'Scratched' : 'Good') : null, deposit: DEPOSIT, damage: r.damage ?? 0,
      hours: r.hours ?? null, hour_price: r.hours ? toolService.hour_price : null, due_at: r.dueAt ?? null,
    });
    if (!r.returned) continue;
    const count = (n, unit) => `${n} ${unit}${n > 1 ? 's' : ''}`;
    const { price, hour_price: hourPrice } = toolService;
    const amount = r.hours ? priceForHours(r.hours, price, hourPrice) : (r.days + r.late) * price;
    const text = r.hours
      ? [count(r.hours, 'hour'), amount < r.hours * hourPrice && `day price ₹${price}`]
      : [count(r.days, 'day'), r.late > 0 && `${r.late} late`];
    items.push({
      farmerId: r.farmer.id, bookingId: r.booking?.saved.id ?? null, toolRentalId: rental.id,
      label: `${r.tool.name} (${text.filter(Boolean).join(', ')})`,
      quantity: r.hours ?? r.days + r.late, unit: r.hours ? 'hour' : 'day', price: r.hours ? hourPrice : price, amount, doneOn: r.returned,
    });
  }

  items.sort((a, b) => (a.doneOn < b.doneOn ? -1 : a.doneOn > b.doneOn ? 1 : 0));
  for (const item of items) await addToBill(db, item);
  const farmerIds = farmers.map((f) => f.id);
  await db.query(
    `UPDATE bills b SET created_at = (SELECT min(done_on) + time '18:00' FROM bill_items WHERE bill_id = b.id) AT TIME ZONE 'Asia/Kolkata'
     WHERE farmer_id = ANY($1::int[])`,
    [farmerIds]
  );

  // 40 payments. Most old bills are paid, some are paid in part and some not at all.
  const bills = await all(
    `SELECT b.id, sum(i.amount) AS due, max(i.done_on) AS last FROM bills b JOIN bill_items i ON i.bill_id = b.id
     WHERE b.farmer_id = ANY($1::int[]) GROUP BY b.id ORDER BY last, b.id`,
    [farmerIds]
  );
  const payments = [];
  const pay = (bill, amount) => {
    if (payments.length >= 40 || amount < 1) return;
    bill.due -= amount;
    const days = Math.min(between(0, 12), daysBetween(bill.last, today));
    payments.push({ bill_id: bill.id, amount, method: next() < 0.55 ? 'upi' : 'cash', paid_on: addDays(bill.last, days) });
  };
  const half = (due) => (due >= 400 ? Math.round(due / 200) * 100 : Math.ceil(due / 2));
  for (const bill of bills) {
    const luck = next();
    if (luck < 0.2) continue;
    if (luck < 0.45) pay(bill, half(bill.due));
    else pay(bill, bill.due);
  }
  for (const bill of bills) if (bill.due > 0) pay(bill, half(bill.due));
  payments.sort((a, b) => (a.paid_on < b.paid_on ? -1 : 1));
  for (const payment of payments) {
    await insert(db, 'payments', { ...payment, user_id: staff, created_at: new Date(Math.min(at(payment.paid_on, 17), now)) });
  }

  await db.query('UPDATE app_settings SET value = $2 WHERE name = $1', [SETTING, JSON.stringify(added)]);
  return {
    farmers: farmers.length, bookings: bookings.length, tickets: tickets.length, payments: payments.length, 'tool rentals': rentals.length,
    repairs: added.repairs.length, diesel: added.diesel.length, expenses: added.expenses.length,
  };
}

// Takes away only the dummy records, with everything that was done on them later.
// Gives back false when there are none.
export function removeDummyRecords(pool) {
  return transaction(pool, async (db) => {
    const { rows } = await db.query('DELETE FROM app_settings WHERE name = $1 RETURNING value', [SETTING]);
    if (!rows[0]) return false;
    const { repairs, expenses, diesel, schedule, meters } = JSON.parse(rows[0].value);
    const ids = async (sql, values = [FIRST_PHONE, LAST_PHONE]) => (await db.query(sql, values)).rows.map((row) => row.id);
    const remove = (table, column, list) => db.query(`DELETE FROM ${table} WHERE ${column} = ANY($1::int[])`, [list]);

    const farmers = await ids('SELECT id FROM farmers WHERE phone BETWEEN $1 AND $2');
    const bookings = await ids('SELECT id FROM bookings WHERE farmer_id = ANY($1::int[]) FOR UPDATE', [farmers]);
    const bills = await ids('SELECT id FROM bills WHERE farmer_id = ANY($1::int[])', [farmers]);
    const tickets = await ids('SELECT id FROM tickets WHERE phone BETWEEN $1 AND $2');
    const allRepairs = await ids('SELECT id FROM repairs WHERE id = ANY($1::int[]) OR booking_id = ANY($2::int[])', [repairs, bookings]);

    await remove('payments', 'bill_id', bills);
    await remove('bill_items', 'bill_id', bills);
    await remove('bills', 'id', bills);
    await remove('tool_rentals', 'farmer_id', farmers);
    await remove('diesel', 'id', diesel);
    await remove('diesel', 'booking_id', bookings);
    await remove('expenses', 'id', expenses);
    await remove('schedule', 'id', schedule);
    await remove('schedule', 'booking_id', bookings);
    await remove('schedule', 'repair_id', allRepairs);
    await remove('repairs', 'id', allRepairs);
    await remove('queue_moves', 'booking_id', bookings);
    await db.query('DELETE FROM files WHERE name IN (SELECT photo FROM job_details WHERE booking_id = ANY($1::int[]))', [bookings]);
    await remove('job_details', 'booking_id', bookings);
    await remove('bookings', 'id', bookings);
    await remove('ticket_notes', 'ticket_id', tickets);
    await remove('tickets', 'id', tickets);
    await remove('fields', 'farmer_id', farmers);
    await remove('farmers', 'id', farmers);
    await db.query('DELETE FROM messages WHERE phone BETWEEN $1 AND $2', [FIRST_PHONE, LAST_PHONE]);
    await db.query('DELETE FROM bot_chats WHERE phone BETWEEN $1 AND $2', [FIRST_PHONE, LAST_PHONE]);

    // The meter is empty again, unless the machine did a real job in the meantime
    for (const { id, last_service_meter } of meters) {
      await db.query(
        `UPDATE resources SET current_meter = NULL, last_service_meter = $2 WHERE id = $1
           AND NOT EXISTS (SELECT 1 FROM schedule sc JOIN job_details j ON j.booking_id = sc.booking_id WHERE sc.resource_id = $1)`,
        [id, last_service_meter]
      );
    }
    return true;
  });
}
