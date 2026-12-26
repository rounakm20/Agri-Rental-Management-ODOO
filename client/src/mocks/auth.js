import { getSessionUser, getStore, publicUser, setSessionUser } from './store.js';

export default [
  [
    'POST',
    '/login',
    ({ body }) => {
      const phone = String(body?.phone ?? '').trim();
      const pin = String(body?.pin ?? '').trim();
      if (!/^\d{10}$/.test(phone) || !pin) {
        throw { status: 400, message: 'Enter a 10-digit phone number and PIN' };
      }
      const store = getStore();
      const user = store.users.find((u) => u.phone === phone && u.pin === pin);
      if (!user) {
        throw { status: 401, message: 'Wrong phone number or PIN' };
      }
      if (!user.active) {
        throw { status: 403, message: 'This account is inactive' };
      }
      if (body?.role && body.role !== user.role) {
        throw { status: 409, message: 'This number has a different role' };
      }
      setSessionUser(user.id);
      return publicUser(user);
    },
  ],
  [
    'GET',
    '/me',
    () => {
      const user = getSessionUser();
      if (!user) {
        throw { status: 401, message: 'Not logged in' };
      }
      return publicUser(user);
    },
  ],
  [
    'POST',
    '/logout',
    () => {
      setSessionUser(null);
      return null;
    },
  ],
];
