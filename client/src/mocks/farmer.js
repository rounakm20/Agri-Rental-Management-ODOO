import { trackView } from './public.js';
import { getStore, publicUser, requireAuth, saveStore, setSessionUser } from './store.js';

export default [
  [
    'POST',
    '/signup',
    ({ body }) => {
      const store = getStore();
      const { name, phone, village, pin } = body;
      if (!name || !/^\d{10}$/.test(phone) || !village || !/^\d{4,6}$/.test(pin)) {
        throw { status: 400, message: 'Enter your name, phone, village and a 4 to 6 digit PIN' };
      }
      if (store.users.some((u) => u.phone === phone)) {
        throw { status: 409, message: 'This number already has an account. Please log in.' };
      }
      const user = { id: store.seq.user++, name, phone, village, role: 'farmer', pin, active: true };
      store.users.push(user);
      saveStore();
      setSessionUser(user.id);
      return publicUser(user);
    },
  ],
  [
    'GET',
    '/my/bookings',
    () => {
      const user = requireAuth(['farmer']);
      return getStore()
        .bookings.filter((b) => b.user_id === user.id)
        .sort((a, b) => b.id - a.id)
        .map((b) => ({ track_token: b.track_token, address: b.address || null, ...trackView(b) }));
    },
  ],
  [
    'GET',
    '/my/bills',
    () => {
      const user = requireAuth(['farmer']);
      return getStore().bills.filter((b) => b.farmer.phone === user.phone);
    },
  ],
  [
    'POST',
    '/my/bookings',
    ({ body }) => {
      const user = requireAuth(['farmer']);
      const booking = getStore().bookings.find(
        (b) =>
          b.track_token === body?.track_token &&
          b.farmer.phone === user.phone &&
          (!b.user_id || b.user_id === user.id)
      );
      if (!booking) {
        throw { status: 404, message: 'No booking with this link was found for your phone number' };
      }
      const all = getStore().bookings.filter((b) => b === booking || (b.request && b.request === booking.request));
      for (const b of all) b.user_id = user.id;
      saveStore();
      return { booking_no: all.map((b) => b.booking_no).join(', ') };
    },
  ],
];
