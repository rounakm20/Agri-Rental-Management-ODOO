import { todayISO } from '../lib/format.js';
import { getStore, requireAuth, saveStore } from './store.js';

function addDaysISO(baseISO, days) {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function ensureBookingsSeed(store) {
  if (store.part2BookingsSeeded) return;
  const today = todayISO();

  const extras = [
    {
      id: 104,
      booking_no: 'DR-104',
      track_token: 'demo-track-4',
      source: 'website',
      farmer: { id: 14, name: 'Govind Verma', phone: '9826100014', village: 'Mhow' },
      field: { id: 25, name: 'East Farm', district: 'Indore', unit: 'bigha', amount: 4, acres: 2.48 },
      service: { id: 1, name: 'Tractor with Rotavator', price: 1000, price_per: 'hour' },
      crop: 'Soybean',
      wanted_on: addDaysISO(today, 1),
      days: null,
      price: 1000,
      status: 'requested',
      queue_position: 1,
      ticket_id: null,
      starts_at: null,
      ends_at: null,
      resources: [],
      operator_user_id: null,
      job: null,
    },
    {
      id: 105,
      booking_no: 'DR-105',
      track_token: 'demo-track-5',
      source: 'call',
      farmer: { id: 11, name: 'Harish Sharma', phone: '9826100011', village: 'Sanwer' },
      field: { id: 24, name: 'Roadside Field', district: 'Indore', unit: 'acre', amount: 2, acres: 2 },
      service: { id: 2, name: 'Seed Drill', price: 900, price_per: 'acre' },
      crop: 'Wheat',
      wanted_on: today,
      days: null,
      price: 900,
      status: 'confirmed',
      queue_position: 1,
      ticket_id: 1,
      starts_at: null,
      ends_at: null,
      resources: [],
      operator_user_id: null,
      job: null,
    },
    {
      id: 106,
      booking_no: 'DR-106',
      track_token: 'demo-track-6',
      source: 'call',
      farmer: { id: 15, name: 'Mohan Singh', phone: '9826100015', village: 'Sanwer' },
      field: null,
      service: { id: 4, name: 'Small Tools', price: 300, price_per: 'day' },
      crop: '',
      wanted_on: today,
      days: 2,
      price: 300,
      status: 'confirmed',
      queue_position: 2,
      ticket_id: null,
      starts_at: null,
      ends_at: null,
      resources: [],
      operator_user_id: null,
      job: null,
    },
    {
      id: 107,
      booking_no: 'DR-107',
      track_token: 'demo-track-7',
      source: 'call',
      farmer: { id: 13, name: 'Babulal Jat', phone: '9826100013', village: 'Depalpur' },
      field: { id: 23, name: 'Well Field', district: 'Indore', unit: 'acre', amount: 2.5, acres: 2.5 },
      service: { id: 3, name: 'Combine Harvester', price: 2000, price_per: 'acre' },
      crop: 'Wheat',
      wanted_on: addDaysISO(today, -1),
      days: null,
      price: 2000,
      status: 'disputed',
      queue_position: 1,
      ticket_id: 4,
      starts_at: `${addDaysISO(today, -1)}T09:00:00+05:30`,
      ends_at: `${addDaysISO(today, -1)}T12:00:00+05:30`,
      resources: [
        { id: 401, name: 'Combine Harvester #1', type: 'harvester' },
        { id: 502, name: 'Mahesh Choudhary', type: 'operator' },
      ],
      operator_user_id: 4,
      job: {
        start_meter: 836,
        end_meter: 839.2,
        acres: 3.1,
        stuck_hours: 0.5,
        stuck_reason: 'Wet patch near east bund',
        photo_url: 'https://placehold.co/600x400/e7e5e4/1c1917?text=Meter+Photo+839.2',
        amount: 6200,
        dispute_note: 'Farmer says actual harvested area is 2.5 acres, not 3.1 acres.',
      },
    },
  ];

  for (const ex of extras) {
    if (!store.bookings.some((b) => b.id === ex.id)) {
      store.bookings.push(ex);
    }
  }
  store.seq.booking = Math.max(store.seq.booking || 105, 108);
  store.part2BookingsSeeded = true;
  saveStore();
}

function stripInternal(b) {
  const { operator_user_id: _op, note: _note, ...rest } = b;
  const store = getStore();
  const due = store.bills.filter((bill) => bill.farmer.phone === b.farmer.phone).reduce((sum, bill) => sum + bill.due, 0);
  const same = store.bookings.filter((o) => o.request && o.request === b.request && o.id !== b.id);
  return {
    ...rest,
    farmer: { ...b.farmer, pending_amount: due },
    same_request: same.map((o) => ({ id: o.id, booking_no: o.booking_no, status: o.status, name: o.tool_name || o.service.name })),
  };
}

export default [
  [
    'GET',
    '/bookings',
    ({ query }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      ensureBookingsSeed(store);

      const status = String(query.status || '').trim();
      const serviceId = query.service_id ? Number(query.service_id) : null;

      return store.bookings
        .filter((b) => {
          if (status && status !== 'all' && b.status !== status) return false;
          if (serviceId && b.service?.id !== serviceId) return false;
          return true;
        })
        .sort((a, b) => {
          if (status === 'confirmed') {
            return (a.queue_position ?? 999) - (b.queue_position ?? 999);
          }
          return b.id - a.id;
        })
        .map(stripInternal);
    },
  ],
  [
    'GET',
    '/bookings/:id',
    ({ params }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      ensureBookingsSeed(store);
      const b = store.bookings.find((item) => item.id === Number(params.id));
      if (!b) throw { status: 404, message: 'Booking not found' };
      return stripInternal(b);
    },
  ],
  [
    'POST',
    '/bookings',
    ({ body }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      ensureBookingsSeed(store);

      const service = store.services.find((s) => s.id === Number(body?.service_id));
      if (!service) throw { status: 400, message: 'Select a service' };

      const farmers = store.crm?.farmers || [];
      const farmer = farmers.find((f) => f.id === Number(body?.farmer_id));
      if (!farmer) throw { status: 400, message: 'Select a farmer' };

      const isTool = service.price_per === 'day';
      let field = null;
      let days = null;

      if (isTool) {
        days = Number(body?.days) || null;
        if (!days && !body?.hours) throw { status: 400, message: 'Choose for how many days or hours' };
      } else {
        field = (farmer.fields || []).find((f) => f.id === Number(body?.field_id));
        if (!field) throw { status: 400, message: 'Select a saved field' };
      }

      const wantedOn = String(body?.wanted_on || todayISO()).trim();
      const confirmedCount = store.bookings.filter((b) => b.status === 'confirmed').length;
      const id = store.seq.booking++;

      const booking = {
        id,
        booking_no: `DR-${id}`,
        track_token: `trk-${id}`,
        source: body?.ticket_id ? 'call' : 'call',
        farmer: { id: farmer.id, name: farmer.name, phone: farmer.phone, village: farmer.village },
        field: field ? { ...field } : null,
        service: { ...service },
        crop: isTool ? '' : String(body?.crop ?? '').trim(),
        wanted_on: wantedOn,
        days,
        hours: Number(body?.hours) || null,
        hour_price: isTool && body?.hours ? service.hour_price : null,
        tool_name: body?.tool_name || null,
        address: farmer.address || null,
        price: service.price,
        status: 'confirmed',
        queue_position: confirmedCount + 1,
        ticket_id: body?.ticket_id ? Number(body.ticket_id) : null,
        starts_at: null,
        ends_at: null,
        resources: [],
        operator_user_id: null,
        job: null,
      };
      store.bookings.push(booking);
      saveStore();
      return stripInternal(booking);
    },
  ],
  [
    'PATCH',
    '/bookings/:id',
    ({ params, body }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      ensureBookingsSeed(store);
      const b = store.bookings.find((item) => item.id === Number(params.id));
      if (!b) throw { status: 404, message: 'Booking not found' };

      const nextStatus = body?.status;
      if (nextStatus !== 'confirmed' && nextStatus !== 'cancelled') {
        throw { status: 400, message: 'Only confirmed or cancelled allowed' };
      }
      b.status = nextStatus;
      if (nextStatus === 'confirmed' && !b.queue_position) {
        const count = store.bookings.filter((x) => x.status === 'confirmed').length;
        b.queue_position = count;
      }
      saveStore();
      return stripInternal(b);
    },
  ],
  [
    'POST',
    '/bookings/:id/move-up',
    ({ params, body }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      ensureBookingsSeed(store);
      const reason = String(body?.reason ?? '').trim();
      if (!reason) throw { status: 400, message: 'Please write a reason to move to front' };

      const b = store.bookings.find((item) => item.id === Number(params.id));
      if (!b) throw { status: 404, message: 'Booking not found' };

      const confirmed = store.bookings
        .filter((x) => x.status === 'confirmed' && x.id !== b.id)
        .sort((x, y) => (x.queue_position ?? 999) - (y.queue_position ?? 999));

      b.queue_position = 1;
      b.move_up_reason = reason;
      confirmed.forEach((item, idx) => {
        item.queue_position = idx + 2;
      });
      saveStore();
      return stripInternal(b);
    },
  ],
  [
    'POST',
    '/jobs/:booking_id/resolve',
    ({ params, body }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      ensureBookingsSeed(store);
      const b = store.bookings.find((item) => item.id === Number(params.booking_id));
      if (!b) throw { status: 404, message: 'Booking not found' };

      const acres = Number(body?.acres ?? b.job?.acres ?? 0);
      const endMeter = Number(body?.end_meter ?? b.job?.end_meter ?? 0);
      const stuckHours = Number(body?.stuck_hours ?? b.job?.stuck_hours ?? 0);
      const note = String(body?.note ?? '').trim();

      if (!note) throw { status: 400, message: 'Add a short resolution note' };

      const startMeter = Number(b.job?.start_meter ?? 0);
      const billableHours = Math.max(0, Number((endMeter - startMeter - stuckHours).toFixed(2)));

      let amount = 0;
      if (b.service.price_per === 'hour') {
        amount = Math.round(billableHours * b.price);
      } else if (b.service.price_per === 'acre') {
        amount = Math.round(acres * b.price);
      } else {
        amount = Math.round((b.days || 1) * b.price);
      }

      b.status = 'billed';
      b.job = {
        ...(b.job || {}),
        end_meter: endMeter,
        acres,
        stuck_hours: stuckHours,
        amount,
        dispute_note: note,
      };

      // Add billed item to farmer's bill if one exists
      const bill = store.bills.find((x) => x.farmer?.phone === b.farmer?.phone);
      if (bill) {
        const qty = b.service.price_per === 'hour' ? billableHours : b.service.price_per === 'acre' ? acres : b.days || 1;
        bill.items.push({
          id: Date.now(),
          label: `${b.service.name} (${b.booking_no})`,
          quantity: qty,
          unit: b.service.price_per,
          price: b.price,
          amount,
          date: todayISO(),
        });
        bill.total = bill.items.reduce((s, it) => s + Number(it.amount || 0), 0);
        bill.due = Math.max(0, bill.total - bill.paid);
      }

      saveStore();
      return stripInternal(b);
    },
  ],
];
