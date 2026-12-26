import { getStore, publicUser, requireAuth, saveStore } from './store.js';

export default [
  [
    'GET',
    '/users',
    () => {
      requireAuth(['owner']);
      return getStore().users.filter((u) => u.role !== 'farmer').map(publicUser);
    },
  ],
  [
    'POST',
    '/users',
    ({ body }) => {
      requireAuth(['owner']);
      const store = getStore();
      const name = String(body?.name ?? '').trim();
      const phone = String(body?.phone ?? '').trim();
      const role = String(body?.role ?? '').trim();
      const pin = body?.pin || store.startPin;

      if (!name) throw { status: 400, message: 'Name is required' };
      if (!/^\d{10}$/.test(phone)) throw { status: 400, message: 'Enter a 10-digit phone number' };
      if (!['staff', 'operator'].includes(role)) {
        throw { status: 400, message: 'Choose staff or operator. There is only one owner.' };
      }
      if (!pin) throw { status: 400, message: 'Enter a PIN for this person' };
      if (store.users.some((u) => u.phone === phone)) {
        throw { status: 409, message: 'Phone number already exists' };
      }

      const user = {
        id: store.seq.user++,
        name,
        phone,
        role,
        pin,
        active: body?.active !== false,
        must_change_pin: true,
      };
      store.users.push(user);
      saveStore();
      return publicUser(user);
    },
  ],
  [
    'PATCH',
    '/users/:id',
    ({ params, body }) => {
      requireAuth(['owner']);
      const store = getStore();
      const user = store.users.find((u) => u.id === Number(params.id));
      if (!user) throw { status: 404, message: 'User not found' };

      if (body?.name !== undefined) {
        const name = String(body.name).trim();
        if (!name) throw { status: 400, message: 'Name cannot be empty' };
        user.name = name;
      }
      if (body?.phone !== undefined) {
        const phone = String(body.phone).trim();
        if (!/^\d{10}$/.test(phone)) throw { status: 400, message: 'Enter a 10-digit phone number' };
        if (store.users.some((u) => u.phone === phone && u.id !== user.id)) {
          throw { status: 409, message: 'Phone number already exists' };
        }
        user.phone = phone;
      }
      if (body?.role !== undefined) {
        if (user.role === 'owner' || !['staff', 'operator'].includes(body.role)) {
          throw { status: 400, message: 'Choose staff or operator. There is only one owner.' };
        }
        user.role = body.role;
      }
      if (body?.reset_pin || body?.pin) {
        if (!body.pin && !store.startPin) throw { status: 400, message: 'Enter a PIN for this person' };
        user.pin = body.pin || store.startPin;
        user.must_change_pin = true;
      }
      if (body?.active !== undefined) {
        user.active = Boolean(body.active);
      }

      saveStore();
      return publicUser(user);
    },
  ],
  [
    'GET',
    '/services',
    () => {
      requireAuth(['owner']);
      return getStore().services.map((s) => ({ ...s }));
    },
  ],
  [
    'PATCH',
    '/services/:id',
    ({ params, body }) => {
      requireAuth(['owner']);
      const store = getStore();
      const service = store.services.find((s) => s.id === Number(params.id));
      if (!service) throw { status: 404, message: 'Service not found' };

      const price = Number(body?.price);
      if (!Number.isFinite(price) || price <= 0) {
        throw { status: 400, message: 'Price must be more than 0' };
      }
      service.price = price;
      if (body.hour_price) service.hour_price = body.hour_price;
      saveStore();
      return { ...service };
    },
  ],
  [
    'GET',
    '/land-units',
    () => {
      requireAuth(['owner']);
      return getStore().landUnits.map((u) => ({ ...u }));
    },
  ],
  [
    'PUT',
    '/land-units',
    ({ body }) => {
      requireAuth(['owner']);
      const store = getStore();
      const district = String(body?.district ?? '').trim();
      const unit = String(body?.unit ?? '').trim().toLowerCase();
      const acresPerUnit = Number(body?.acres_per_unit);

      if (!district) throw { status: 400, message: 'District is required' };
      if (!unit) throw { status: 400, message: 'Unit is required' };
      if (!Number.isFinite(acresPerUnit) || acresPerUnit <= 0) {
        throw { status: 400, message: 'Acres per unit must be more than 0' };
      }

      const existing = store.landUnits.find(
        (item) =>
          item.district.toLowerCase() === district.toLowerCase() &&
          item.unit.toLowerCase() === unit
      );
      if (existing) {
        existing.district = district;
        existing.unit = unit;
        existing.acres_per_unit = acresPerUnit;
        saveStore();
        return { ...existing };
      }

      const added = { district, unit, acres_per_unit: acresPerUnit };
      store.landUnits.push(added);
      saveStore();
      return { ...added };
    },
  ],
  [
    'DELETE',
    '/land-units/:district/:unit',
    ({ params }) => {
      requireAuth(['owner']);
      const store = getStore();
      const district = decodeURIComponent(params.district).toLowerCase();
      const unit = decodeURIComponent(params.unit).toLowerCase();
      const idx = store.landUnits.findIndex(
        (item) =>
          item.district.toLowerCase() === district && item.unit.toLowerCase() === unit
      );
      if (idx === -1) throw { status: 404, message: 'Land unit not found' };
      store.landUnits.splice(idx, 1);
      saveStore();
      return null;
    },
  ],
  [
    'GET',
    '/resources',
    () => {
      requireAuth(['owner', 'staff']);
      return getStore().resources.filter((r) => r.active !== false).map(({ id, name, type }) => ({ id, name, type }));
    },
  ],
  [
    'POST',
    '/expenses',
    ({ body }) => {
      requireAuth(['owner']);
      const store = getStore();
      const resourceId = Number(body?.resource_id);
      const kind = String(body?.kind ?? '').trim();
      const amount = Number(body?.amount);
      const spentOn = String(body?.spent_on ?? '').trim();
      const note = String(body?.note ?? '').trim();

      if (!resourceId) throw { status: 400, message: 'Select a machine' };
      if (!['emi', 'wages', 'repair', 'other'].includes(kind)) {
        throw { status: 400, message: 'Select an expense type' };
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        throw { status: 400, message: 'Enter an amount more than 0' };
      }
      if (!spentOn) throw { status: 400, message: 'Select a date' };

      const id = store.seq.expense++;
      store.expenses.push({ id, resource_id: resourceId, kind, amount, spent_on: spentOn, note });
      saveStore();
      return { id, ok: true };
    },
  ],
];
