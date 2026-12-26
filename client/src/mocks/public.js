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
    'POST',
    '/public/rent',
    ({ body }) => {
      const store = getStore();
      const name = String(body?.name ?? '').trim();
      const phone = String(body?.phone ?? '').trim();
      const village = String(body?.village ?? '').trim();
      const serviceId = Number(body?.service_id);
      const wantedOn = String(body?.wanted_on ?? '').trim();

      if (!name) throw { status: 400, message: 'Please enter your name' };
      if (!/^\d{10}$/.test(phone)) throw { status: 400, message: 'Enter a 10-digit phone number' };
      if (!village) throw { status: 400, message: 'Please enter your village' };
      if (!wantedOn) throw { status: 400, message: 'Please choose a date' };

      const service = store.services.find((s) => s.id === serviceId);
      if (!service) throw { status: 400, message: 'Please choose a machine' };

      const isTool = service.price_per === 'day';
      let field = null;
      let days = null;

      if (isTool) {
        days = Number(body?.days);
        if (!Number.isFinite(days) || days < 1) {
          throw { status: 400, message: 'Enter at least 1 day' };
        }
      } else {
        const district = String(body?.district ?? '').trim();
        const unit = String(body?.unit ?? '').trim();
        const amount = Number(body?.amount);
        if (!district || !unit || !Number.isFinite(amount) || amount <= 0) {
          throw { status: 400, message: 'Enter district, unit, and land size' };
        }
        const lu = store.landUnits.find(
          (item) => item.district === district && item.unit === unit
        );
        if (!lu) {
          throw { status: 400, message: 'Invalid land unit for selected district' };
        }
        const acres = Number((amount * lu.acres_per_unit).toFixed(2));
        field = {
          id: store.seq.booking,
          name: village,
          district,
          unit,
          amount,
          acres,
        };
      }

      const account = getSessionUser();
      const id = store.seq.booking++;
      const bookingNo = `DR-${id}`;
      const trackToken = makeToken();

      const requestedCount = store.bookings.filter(
        (b) => b.service.id === service.id && (b.status === 'requested' || b.status === 'confirmed')
      ).length;

      store.bookings.push({
        id,
        booking_no: bookingNo,
        track_token: trackToken,
        source: 'website',
        farmer: { id: 900 + id, name, phone, village },
        field,
        service: { ...service },
        crop: isTool ? '' : String(body?.crop ?? '').trim(),
        wanted_on: wantedOn,
        days,
        price: service.price,
        status: 'requested',
        queue_position: requestedCount + 1,
        ticket_id: null,
        starts_at: null,
        ends_at: null,
        resources: [],
        operator_user_id: null,
        user_id: account?.role === 'farmer' ? account.id : null,
        job: null,
        note: String(body?.note ?? '').trim(),
      });
      saveStore();

      return { booking_no: bookingNo, track_token: trackToken };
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
