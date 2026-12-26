import { estimate } from '../lib/estimate.js';
import { ensureTools, toolModel } from './tools.js';
import { getSessionUser, getStore, saveStore } from './store.js';

function makeToken() {
  return `trk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

// What a farmer sees about a booking, here and in "My bookings"
export function trackView(b) {
  const operator = (b.resources || []).find((r) => r.type === 'operator');
  return {
    booking_no: b.booking_no,
    service: b.service.name,
    village: b.farmer.village,
    acres: b.field ? b.field.acres : null,
    days: b.days ?? null,
    hours: b.hours ?? null,
    tool_name: b.tool_name ?? null,
    wanted_on: b.wanted_on,
    status: b.status,
    queue_position: b.queue_position,
    starts_at: b.starts_at,
    operator_name: operator ? operator.name : null,
  };
}

export default [
  ['GET', '/public/services', () => getStore().services.map((s) => ({ ...s }))],
  ['GET', '/public/land-units', () => getStore().landUnits.map((u) => ({ ...u }))],
  [
    'GET',
    '/public/tools',
    () => {
      const models = new Map();
      for (const tool of ensureTools(getStore())) {
        if (tool.status === 'broken') continue;
        const name = toolModel(tool.name);
        const model = models.get(name) || { name, kind: tool.kind, total: 0 };
        model.total += 1;
        models.set(name, model);
      }
      return [...models.values()];
    },
  ],
  [
    'POST',
    '/public/rent',
    ({ body }) => {
      const store = getStore();
      const { name, phone, village, address_line = '', tehsil = '', district = '', pincode = '', wanted_on, note = '' } = body;
      if (!name || !/^\d{10}$/.test(phone) || !village || !wanted_on || !body.items?.length) {
        throw { status: 400, message: 'Please fill in the form again' };
      }
      const account = getSessionUser();
      const request = makeToken(); // the bookings of one request belong together
      const bookings = [];
      for (const { service_id, quantity = 1, tool_name = null, days = null, hours = null } of body.items) {
        const service = store.services.find((s) => s.id === service_id);
        const isTool = service.price_per === 'day';
        const size = store.landUnits.find((u) => u.district === district && u.unit === body.unit)?.acres_per_unit || 0;
        for (let i = 0; i < quantity; i++) {
          const id = store.seq.booking++;
          const booking = {
            id,
            booking_no: `DR-${id}`,
            track_token: makeToken(),
            request,
            created_at: new Date().toISOString(),
            source: 'website',
            farmer: { id: 900 + id, name, phone, village },
            contact_name: name,
            village,
            address: { address_line, tehsil, district, pincode },
            field: isTool ? null : {
              id, name: village, district, unit: body.unit, amount: body.amount, acres: Number((body.amount * size).toFixed(2)),
            },
            service: { ...service },
            crop: isTool ? '' : body.crop || '',
            wanted_on,
            days,
            hours,
            hour_price: isTool && hours ? service.hour_price : null,
            tool_name,
            price: service.price,
            status: 'requested',
            queue_position: null,
            ticket_id: null,
            starts_at: null,
            ends_at: null,
            resources: [],
            operator_user_id: null,
            user_id: account?.role === 'farmer' ? account.id : null,
            job: null,
            note,
          };
          store.bookings.push(booking);
          bookings.push({ booking_no: booking.booking_no, track_token: booking.track_token });
        }
      }
      saveStore();
      return { ...bookings[0], bookings };
    },
  ],
  [
    'GET',
    '/public/slip/:token',
    ({ params }) => {
      const store = getStore();
      const chosen = store.bookings.find((b) => b.track_token === params.token);
      if (!chosen) throw { status: 404, message: 'Booking not found' };
      const all = chosen.request ? store.bookings.filter((b) => b.request === chosen.request) : [chosen];
      const items = all.map((b) => ({
        booking_no: b.booking_no, service: b.service.name, tool_name: b.tool_name || null, status: b.status, wanted_on: b.wanted_on,
        days: b.days, hours: b.hours, ...estimate({ ...b.service, price: b.price, hour_price: b.hour_price, days: b.days, hours: b.hours, acres: b.field?.acres }),
      }));
      const kept = items.filter((item) => item.status !== 'cancelled');
      return {
        name: chosen.farmer.name, village: chosen.farmer.village, address: chosen.address || null,
        created_at: chosen.created_at || chosen.wanted_on, items,
        total: kept.reduce((sum, item) => sum + (item.amount || 0), 0),
        by_meter: kept.some((item) => item.amount === null),
        deposit: all.filter((b) => b.service.price_per === 'day' && b.status !== 'cancelled').length * 1000,
      };
    },
  ],
  [
    'GET',
    '/public/track/:token',
    ({ params }) => {
      const store = getStore();
      const b = store.bookings.find((item) => item.track_token === params.token);
      if (!b) throw { status: 404, message: 'Booking not found' };

      return trackView(b);
    },
  ],
  [
    'GET',
    '/public/bill/:token',
    ({ params }) => {
      const store = getStore();
      const bill = store.bills.find((item) => item.public_token === params.token);
      if (!bill) throw { status: 404, message: 'Bill not found' };

      // Strip phone numbers for public response per API contract
      return {
        id: bill.id,
        farmer: {
          id: bill.farmer.id,
          name: bill.farmer.name,
          village: bill.farmer.village,
        },
        season: bill.season,
        total: bill.total,
        paid: bill.paid,
        due: bill.due,
        public_token: bill.public_token,
        items: bill.items.map((it) => ({ ...it })),
        payments: bill.payments.map((p) => ({ ...p })),
      };
    },
  ],
];
