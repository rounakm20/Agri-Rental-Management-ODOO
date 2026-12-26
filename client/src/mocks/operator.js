import { todayISO } from '../lib/format.js';
import { getStore, requireAuth, saveStore } from './store.js';

function stripInternal(booking) {
  const { operator_user_id: _op, track_token: _tok, note: _note, ...rest } = booking;
  return rest;
}

function readFormOrObj(body, key) {
  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    return body.get(key);
  }
  return body?.[key];
}

export default [
  [
    'GET',
    '/my-jobs',
    ({ query }) => {
      const user = requireAuth(['operator', 'owner']);
      const store = getStore();
      const targetDate = query.date || todayISO();

      return store.bookings
        .filter((b) => {
          const isMine = user.role === 'owner' || b.operator_user_id === user.id;
          const matchesDate = !targetDate || b.wanted_on === targetDate;
          const visibleStatus = ['scheduled', 'in_progress', 'finished', 'billed', 'disputed'].includes(
            b.status
          );
          return isMine && matchesDate && visibleStatus;
        })
        .sort((a, b) => String(a.starts_at || '').localeCompare(String(b.starts_at || '')))
        .map(stripInternal);
    },
  ],
  [
    'POST',
    '/jobs/:booking_id/start',
    ({ params, body }) => {
      const user = requireAuth(['operator', 'owner']);
      const store = getStore();
      const booking = store.bookings.find((b) => b.id === Number(params.booking_id));
      if (!booking) throw { status: 404, message: 'Job not found' };
      if (user.role === 'operator' && booking.operator_user_id !== user.id) {
        throw { status: 403, message: 'Not allowed' };
      }

      const startMeter = Number(body?.start_meter);
      if (!Number.isFinite(startMeter) || startMeter < 0) {
        throw { status: 400, message: 'Enter a valid start meter reading' };
      }

      booking.status = 'in_progress';
      booking.job = {
        start_meter: startMeter,
        end_meter: null,
        acres: booking.field?.acres ?? null,
        stuck_hours: 0,
        stuck_reason: '',
        photo_url: null,
        amount: null,
        dispute_note: '',
      };
      saveStore();
      return stripInternal(booking);
    },
  ],
  [
    'POST',
    '/jobs/:booking_id/finish',
    ({ params, body }) => {
      const user = requireAuth(['operator', 'owner']);
      const store = getStore();
      const booking = store.bookings.find((b) => b.id === Number(params.booking_id));
      if (!booking) throw { status: 404, message: 'Job not found' };
      if (user.role === 'operator' && booking.operator_user_id !== user.id) {
        throw { status: 403, message: 'Not allowed' };
      }
      if (!booking.job || booking.job.start_meter === null) {
        throw { status: 400, message: 'Start the job before finishing' };
      }

      const endMeter = Number(readFormOrObj(body, 'end_meter'));
      const acres = Number(readFormOrObj(body, 'acres'));
      const stuckHours = Number(readFormOrObj(body, 'stuck_hours') || 0);
      const stuckReason = String(readFormOrObj(body, 'stuck_reason') || '').trim();
      const photo = readFormOrObj(body, 'photo');

      if (!Number.isFinite(endMeter) || endMeter < booking.job.start_meter) {
        throw { status: 400, message: 'End meter cannot be lower than start meter' };
      }
      if (!Number.isFinite(acres) || acres <= 0) {
        throw { status: 400, message: 'Enter valid acres' };
      }
      if (!Number.isFinite(stuckHours) || stuckHours < 0) {
        throw { status: 400, message: 'Enter valid stuck hours' };
      }
      if (stuckHours > 0 && !stuckReason) {
        throw { status: 400, message: 'Please enter a reason for stuck hours' };
      }

      const rawHours = Math.max(0, endMeter - booking.job.start_meter);
      const billableHours = Math.max(0, Number((rawHours - stuckHours).toFixed(2)));

      let amount = 0;
      if (booking.service.price_per === 'hour') {
        amount = Math.round(billableHours * booking.price);
      } else if (booking.service.price_per === 'acre') {
        amount = Math.round(acres * booking.price);
      } else {
        amount = Math.round((booking.days || 1) * booking.price);
      }

      let photoUrl = booking.job.photo_url;
      if (photo && typeof photo === 'object' && typeof photo.name === 'string') {
        photoUrl = `mock-upload://${photo.name}`;
      }

      booking.status = 'finished';
      booking.job = {
        ...booking.job,
        end_meter: endMeter,
        acres,
        stuck_hours: stuckHours,
        stuck_reason: stuckReason,
        photo_url: photoUrl,
        amount,
      };
      saveStore();
      return stripInternal(booking);
    },
  ],
  [
    'POST',
    '/jobs/:booking_id/confirm',
    ({ params, body }) => {
      const user = requireAuth(['operator', 'owner']);
      const store = getStore();
      const booking = store.bookings.find((b) => b.id === Number(params.booking_id));
      if (!booking) throw { status: 404, message: 'Job not found' };
      if (user.role === 'operator' && booking.operator_user_id !== user.id) {
        throw { status: 403, message: 'Not allowed' };
      }
      if (booking.status !== 'finished') {
        throw { status: 400, message: 'Finish the job before confirming' };
      }

      const agreed = Boolean(body?.agreed);
      const note = String(body?.note ?? '').trim();

      if (!agreed && !note) {
        throw { status: 400, message: 'Please write what is wrong' };
      }

      booking.status = agreed ? 'billed' : 'disputed';
      booking.job = {
        ...booking.job,
        dispute_note: agreed ? '' : note,
      };
      saveStore();
      return stripInternal(booking);
    },
  ],
  [
    'POST',
    '/diesel',
    ({ body }) => {
      requireAuth(['operator', 'owner', 'staff']);
      const store = getStore();
      const litres = Number(body?.litres);
      const cost = Number(body?.cost);
      if (!body?.resource_id) throw { status: 400, message: 'Select a machine' };
      if (!Number.isFinite(litres) || litres <= 0) throw { status: 400, message: 'Enter valid litres' };
      if (!Number.isFinite(cost) || cost <= 0) throw { status: 400, message: 'Enter valid cost' };

      const id = store.seq.diesel++;
      store.diesel.push({
        id,
        resource_id: Number(body.resource_id),
        booking_id: body.booking_id ? Number(body.booking_id) : null,
        litres,
        cost,
        created_at: new Date().toISOString(),
      });
      saveStore();
      return { id, ok: true };
    },
  ],
  [
    'POST',
    '/breakdowns',
    ({ body }) => {
      requireAuth(['operator', 'owner', 'staff']);
      const store = getStore();
      const note = String(body?.note ?? '').trim();
      if (!body?.resource_id) throw { status: 400, message: 'Select a machine' };
      if (!note) throw { status: 400, message: 'Describe the problem' };

      const id = store.seq.breakdown++;
      store.breakdowns.push({
        id,
        resource_id: Number(body.resource_id),
        booking_id: body.booking_id ? Number(body.booking_id) : null,
        note,
        status: 'open',
        reported_at: new Date().toISOString(),
      });
      saveStore();
      return { id, ok: true };
    },
  ],
];
