import { getSessionUser, getStore, publicUser, requireAuth, saveStore } from './store.js';
import { ensureTools, toolCode, toolModel } from './tools.js';

const kindOf = {
  tractor: ['Tractor with Rotavator, Seed Drill', true], rotavator: ['Tractor with Rotavator', false],
  seed_drill: ['Seed Drill', false], harvester: ['Combine Harvester', true],
};
const types = (store) => ({ ...kindOf, ...store.machineTypes });
const view = ({ id, name, type, active = true, current_meter = null, service_every = null }) =>
  ({ id, name, type, active, current_meter, service_every });

export default [
  ['GET', '/start-pin', () => {
    requireAuth(['owner']);
    return { is_set: Boolean(getStore().startPin) };
  }],
  ['PUT', '/start-pin', ({ body }) => {
    requireAuth(['owner']);
    const store = getStore();
    if (/^(\d)\1+$/.test(body.pin) || '01234567890'.includes(body.pin)) {
      throw { status: 400, message: 'This PIN is too easy to guess. Choose another one.' };
    }
    store.startPin = body.pin;
    for (const user of store.users) if (user.must_change_pin) user.pin = body.pin;
    saveStore();
    return { is_set: true };
  }],
  ['POST', '/change-pin', ({ body }) => {
    requireAuth();
    const user = getSessionUser();
    if (user.pin !== body.current_pin) throw { status: 400, message: 'The current PIN is wrong' };
    user.pin = body.new_pin;
    delete user.must_change_pin;
    saveStore();
    return publicUser(user);
  }],
  ['GET', '/machines', () => {
    requireAuth(['owner']);
    return getStore().resources.filter((r) => r.type !== 'operator').map(view);
  }],
  ['GET', '/machine-types', () => {
    requireAuth(['owner']);
    return Object.entries(types(getStore())).map(([type, [services, engine]]) => ({ type, services, engine }));
  }],
  ['POST', '/machines', ({ body }) => {
    requireAuth(['owner']);
    const store = getStore();
    if (store.resources.some((r) => r.name.toLowerCase() === body.name.toLowerCase())) {
      throw { status: 409, message: 'A machine with this name is already there' };
    }
    let { type } = body;
    if (body.new_type) {
      const { name, price, price_per, needs_tractor } = body.new_type;
      const id = Math.max(...store.services.map((s) => s.id)) + 1;
      type = `machine_${id}`;
      store.services.push({ id, name, price, price_per, hour_price: null });
      store.machineTypes = { ...store.machineTypes, [type]: [name, !needs_tractor] };
    }
    const machine = { ...body, new_type: undefined, id: Math.max(...store.resources.map((r) => r.id)) + 1, type, active: true };
    store.resources.push(machine);
    saveStore();
    return view(machine);
  }],
  ['PATCH', '/machines/:id', ({ params, body }) => {
    requireAuth(['owner']);
    const machine = getStore().resources.find((r) => r.id === Number(params.id));
    if (!machine) throw { status: 404, message: 'Machine not found' };
    Object.assign(machine, body);
    saveStore();
    return view(machine);
  }],
  ['POST', '/tools', ({ body }) => {
    requireAuth(['owner']);
    const tools = ensureTools(getStore());
    const model = toolModel(body.name);
    const last = tools.filter((t) => toolModel(t.name) === model).length;
    for (let i = 1; i <= body.count; i++) {
      const id = Math.max(...tools.map((t) => t.id)) + 1;
      tools.push({ id, code: toolCode(id), name: `${model} #${last + i}`, kind: body.kind, status: 'in', rental: null });
    }
    saveStore();
    return { ok: true };
  }],
];
