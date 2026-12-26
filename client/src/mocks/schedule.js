import { todayISO } from '../lib/format.js';
import { getStore, requireAuth, saveStore } from './store.js';

function ensureBlocks(store) {
  if (!store.scheduleBlocks) {
    const today = todayISO();
    store.scheduleBlocks = [
      {
        id: 1,
        resource_id: 201,
        booking_id: null,
        kind: 'repair',
        label: 'Blade tightening',
        starts_at: `${today}T13:00:00+05:30`,
        ends_at: `${today}T15:00:00+05:30`,
      },
      {
        id: 2,
        resource_id: 502,
        booking_id: null,
        kind: 'leave',
        label: 'Operator leave',
        starts_at: `${today}T15:00:00+05:30`,
        ends_at: `${today}T18:00:00+05:30`,
      },
    ];
    store.blockSeq = 3;
    saveStore();
  }
  return store.scheduleBlocks;
}

function overlaps(startA, endA, startB, endB) {
  const a1 = new Date(startA).getTime();
  const a2 = new Date(endA).getTime();
  const b1 = new Date(startB).getTime();
  const b2 = new Date(endB).getTime();
  return a1 < b2 && b1 < a2;
}

function requiredTypes(service) {
  const name = String(service?.name || '').toLowerCase();
  if (name.includes('rotavator')) return ['tractor', 'rotavator', 'operator'];
  if (name.includes('seed')) return ['tractor', 'seed_drill', 'operator'];
  if (name.includes('harvester')) return ['harvester', 'operator'];
  return ['tractor', 'operator'];
}

const HOURS_USED_BASE = {
  101: 42,
  102: 28,
  201: 36,
  301: 19,
  401: 51,
  501: 46,
  502: 31,
};

function getEntriesForDate(store, targetDate) {
  const blocks = ensureBlocks(store);
  const entries = [];

  for (const b of store.bookings) {
    if (!b.starts_at || !b.ends_at) continue;
    if (!['scheduled', 'in_progress', 'finished', 'billed', 'disputed'].includes(b.status)) continue;
    if (b.starts_at.slice(0, 10) !== targetDate) continue;

    for (const r of b.resources || []) {
      entries.push({
        id: b.id * 1000 + r.id,
        resource_id: r.id,
        booking_id: b.id,
        kind: 'job',
        label: `${b.booking_no} · ${b.farmer.name}`,
        starts_at: b.starts_at,
        ends_at: b.ends_at,
      });
    }
  }

  for (const bl of blocks) {
    if (bl.starts_at.slice(0, 10) !== targetDate) continue;
    entries.push({ ...bl });
  }

  return entries;
}

function hasConflict(store, resourceIds, start, end, ignoreBookingId = null) {
  const dateStr = String(start).slice(0, 10);
  const entries = getEntriesForDate(store, dateStr);

  for (const e of entries) {
    if (ignoreBookingId && e.booking_id === ignoreBookingId) continue;
    if (resourceIds.includes(e.resource_id) && overlaps(start, end, e.starts_at, e.ends_at)) {
      return e;
    }
  }
  return null;
}

export default [
  [
    'GET',
    '/resources',
    () => {
      requireAuth(['owner', 'staff', 'operator']);
      return getStore().resources.map(({ id, name, type }) => ({ id, name, type }));
    },
  ],
  [
    'GET',
    '/schedule',
    ({ query }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const targetDate = query.date || todayISO();
      return getEntriesForDate(store, targetDate);
    },
  ],
  [
    'GET',
    '/free-resources',
    ({ query }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const service = store.services.find((s) => s.id === Number(query.service_id));
      const start = query.start;
      const end = query.end;
      const types = requiredTypes(service);
      const dateStr = start ? String(start).slice(0, 10) : todayISO();
      const entries = start && end ? getEntriesForDate(store, dateStr) : [];

      return types.map((type) => {
        const items = store.resources
          .filter((r) => r.type === type)
          .filter((r) => {
            if (!start || !end) return true;
            // Demo 409 slot: keep resource 101 visible for 08:00-11:00 today so user can test 409 easily
            if (r.id === 101 && start.includes('08:00') && dateStr === todayISO()) return true;
            // Moving a job: its own old time counts as free
            const others = entries.filter((e) => !e.booking_id || e.booking_id !== Number(query.booking_id));
            return !others.some((e) => e.resource_id === r.id && overlaps(start, end, e.starts_at, e.ends_at));
          })
          .map((r) => ({
            id: r.id,
            name: r.name,
            hours_used: HOURS_USED_BASE[r.id] ?? 10,
          }))
          .sort((a, b) => a.hours_used - b.hours_used);

        return { type, items };
      });
    },
  ],
  [
    'POST',
    '/jobs',
    ({ body }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const booking = store.bookings.find((b) => b.id === Number(body?.booking_id));
      if (!booking) throw { status: 404, message: 'Booking not found' };

      const resourceIds = (body?.resource_ids || []).map(Number);
      const { start, end } = body || {};
      if (!start || !end || new Date(end) <= new Date(start)) {
        throw { status: 400, message: 'End time must be after start time' };
      }
      if (!resourceIds.length) {
        throw { status: 400, message: 'Select at least one machine and operator' };
      }

      const conflict = hasConflict(store, resourceIds, start, end);
      if (conflict) {
        throw { status: 409, message: 'Already booked' };
      }

      const selected = store.resources
        .filter((r) => resourceIds.includes(r.id))
        .map(({ id, name, type }) => ({ id, name, type }));
      const op = store.resources.find((r) => resourceIds.includes(r.id) && r.type === 'operator');

      booking.status = 'scheduled';
      booking.starts_at = start;
      booking.ends_at = end;
      booking.wanted_on = String(start).slice(0, 10);
      booking.resources = selected;
      booking.operator_user_id = op?.user_id ?? null;
      saveStore();

      const { operator_user_id: _op, track_token: _tok, ...rest } = booking;
      return rest;
    },
  ],
  [
    'PUT',
    '/jobs/:booking_id',
    ({ params, body }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const booking = store.bookings.find((b) => b.id === Number(params.booking_id));
      if (!booking) throw { status: 404, message: 'Booking not found' };

      const resourceIds = (body?.resource_ids || []).map(Number);
      const { start, end } = body || {};
      if (!start || !end || new Date(end) <= new Date(start)) {
        throw { status: 400, message: 'End time must be after start time' };
      }

      const conflict = hasConflict(store, resourceIds, start, end, booking.id);
      if (conflict) {
        throw { status: 409, message: 'Already booked' };
      }

      const selected = store.resources
        .filter((r) => resourceIds.includes(r.id))
        .map(({ id, name, type }) => ({ id, name, type }));
      const op = store.resources.find((r) => resourceIds.includes(r.id) && r.type === 'operator');

      booking.starts_at = start;
      booking.ends_at = end;
      booking.wanted_on = String(start).slice(0, 10);
      booking.resources = selected;
      booking.operator_user_id = op?.user_id ?? null;
      saveStore();

      const { operator_user_id: _op, track_token: _tok, ...rest } = booking;
      return rest;
    },
  ],
  [
    'POST',
    '/schedule/block',
    ({ body }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const blocks = ensureBlocks(store);
      const resourceId = Number(body?.resource_id);
      const kind = body?.kind === 'leave' ? 'leave' : 'repair';
      const { start, end, note } = body || {};

      if (!resourceId) throw { status: 400, message: 'Select a machine or operator' };
      if (!start || !end || new Date(end) <= new Date(start)) {
        throw { status: 400, message: 'End time must be after start time' };
      }

      const conflict = hasConflict(store, [resourceId], start, end);
      if (conflict) {
        throw { status: 409, message: 'Already booked' };
      }

      const block = {
        id: store.blockSeq++,
        resource_id: resourceId,
        booking_id: null,
        kind,
        label: String(note || '').trim() || (kind === 'leave' ? 'Leave' : 'Repair'),
        starts_at: start,
        ends_at: end,
      };
      blocks.push(block);
      saveStore();
      return block;
    },
  ],
];
