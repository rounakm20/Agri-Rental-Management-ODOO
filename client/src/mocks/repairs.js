import { getStore, requireAuth, saveStore } from './store.js';

function ensureRepairs(store) {
  if (!store.repairsData) {
    store.repairsData = {
      serviceDue: [
        { resource_id: 101, hours_since_service: 270, service_every: 250 },
        { resource_id: 401, hours_since_service: 215, service_every: 200 },
        { resource_id: 102, hours_since_service: 180, service_every: 250 },
        { resource_id: 201, hours_since_service: 95, service_every: 120 },
      ],
      spareParts: [
        { id: 1, name: 'Rotavator Blade (L-type)', stock: 6, min_stock: 10 },
        { id: 2, name: 'Engine Oil Filter', stock: 4, min_stock: 5 },
        { id: 3, name: 'Diesel Fuel Filter', stock: 12, min_stock: 5 },
        { id: 4, name: 'Seed Drill Pipe', stock: 2, min_stock: 4 },
        { id: 5, name: 'Harvester V-Belt', stock: 5, min_stock: 2 },
      ],
    };
    if (!store.breakdowns.length) {
      store.breakdowns.push(
        {
          id: 1,
          resource_id: 201,
          booking_id: null,
          note: 'Side gearbox seal leaking slightly',
          status: 'open',
          reported_at: '2026-12-24T10:30:00+05:30',
          fixed_at: null,
          cost: null,
        },
        {
          id: 2,
          resource_id: 102,
          booking_id: null,
          note: 'Rear left tyre puncture repaired',
          status: 'fixed',
          reported_at: '2026-12-18T14:10:00+05:30',
          fixed_at: '2026-12-18T17:45:00+05:30',
          cost: 650,
        }
      );
      store.seq.breakdown = 3;
    }
    saveStore();
  }
  return store.repairsData;
}

export default [
  [
    'GET',
    '/repairs',
    () => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      ensureRepairs(store);
      return store.breakdowns
        .map((bd) => {
          const res = store.resources.find((r) => r.id === bd.resource_id);
          return {
            id: bd.id,
            resource: { id: bd.resource_id, name: res?.name || `Resource #${bd.resource_id}` },
            note: bd.note,
            status: bd.status || 'open',
            reported_at: bd.reported_at,
            fixed_at: bd.fixed_at || null,
            cost: bd.cost ?? null,
          };
        })
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
          return String(b.reported_at).localeCompare(String(a.reported_at));
        });
    },
  ],
  [
    'POST',
    '/repairs/:id/fix',
    ({ params, body }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      ensureRepairs(store);
      const bd = store.breakdowns.find((x) => x.id === Number(params.id));
      if (!bd) throw { status: 404, message: 'Repair record not found' };

      const cost = Math.max(0, Number(body?.cost || 0));
      const note = String(body?.note || '').trim();
      bd.status = 'fixed';
      bd.fixed_at = new Date().toISOString();
      bd.cost = cost;
      if (note) bd.note = `${bd.note} — Fixed: ${note}`;
      saveStore();

      const res = store.resources.find((r) => r.id === bd.resource_id);
      return {
        id: bd.id,
        resource: { id: bd.resource_id, name: res?.name || `Resource #${bd.resource_id}` },
        note: bd.note,
        status: bd.status,
        reported_at: bd.reported_at,
        fixed_at: bd.fixed_at,
        cost: bd.cost,
      };
    },
  ],
  [
    'GET',
    '/service-due',
    () => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const data = ensureRepairs(store);
      return data.serviceDue
        .map((s) => {
          const res = store.resources.find((r) => r.id === s.resource_id);
          return {
            resource: { id: s.resource_id, name: res?.name || `Resource #${s.resource_id}` },
            hours_since_service: s.hours_since_service,
            service_every: s.service_every,
            overdue_by: Math.max(0, s.hours_since_service - s.service_every),
          };
        })
        .sort((a, b) => b.overdue_by - a.overdue_by);
    },
  ],
  [
    'POST',
    '/service-done',
    ({ body }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const data = ensureRepairs(store);
      const resourceId = Number(body?.resource_id);
      const item = data.serviceDue.find((s) => s.resource_id === resourceId);
      if (!item) throw { status: 404, message: 'Machine not found' };
      item.hours_since_service = 0;
      saveStore();
      return { ok: true };
    },
  ],
  [
    'GET',
    '/spare-parts',
    () => {
      requireAuth(['owner', 'staff']);
      return ensureRepairs(getStore()).spareParts.map((p) => ({ ...p }));
    },
  ],
  [
    'PATCH',
    '/spare-parts/:id',
    ({ params, body }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const data = ensureRepairs(store);
      const part = data.spareParts.find((p) => p.id === Number(params.id));
      if (!part) throw { status: 404, message: 'Part not found' };
      const stock = Number(body?.stock);
      if (!Number.isFinite(stock) || stock < 0) {
        throw { status: 400, message: 'Enter a valid stock count' };
      }
      part.stock = Math.round(stock);
      saveStore();
      return { ...part };
    },
  ],
];
