import { todayISO } from '../lib/format.js';
import { getStore, requireAuth, saveStore } from './store.js';

function ensureBillsSeed(store) {
  if (store.part2BillsSeeded) return;
  const extras = [
    {
      id: 2,
      farmer: { id: 14, name: 'Govind Verma', phone: '9826100014', village: 'Mhow' },
      season: 'Rabi 2026',
      total: 6000,
      paid: 0,
      due: 6000,
      public_token: 'demo-bill-2',
      items: [
        { id: 11, label: 'Combine Harvester (DR-091)', quantity: 3, unit: 'acre', price: 2000, amount: 6000, date: '2026-12-14' },
      ],
      payments: [],
    },
    {
      id: 3,
      farmer: { id: 12, name: 'Kailash Patel', phone: '9826100012', village: 'Hatod' },
      season: 'Rabi 2026',
      total: 3600,
      paid: 3600,
      due: 0,
      public_token: 'demo-bill-3',
      items: [
        { id: 12, label: 'Seed Drill (DR-084)', quantity: 4, unit: 'acre', price: 900, amount: 3600, date: '2026-12-10' },
      ],
      payments: [
        { id: 2, amount: 3600, method: 'cash', paid_on: '2026-12-11' },
      ],
    },
    {
      id: 4,
      farmer: { id: 13, name: 'Babulal Jat', phone: '9826100013', village: 'Depalpur' },
      season: 'Rabi 2026',
      total: 5000,
      paid: 2000,
      due: 3000,
      public_token: 'demo-bill-4',
      items: [
        { id: 13, label: 'Combine Harvester (DR-097)', quantity: 2.5, unit: 'acre', price: 2000, amount: 5000, date: '2026-12-20' },
      ],
      payments: [
        { id: 3, amount: 2000, method: 'upi', paid_on: '2026-12-21' },
      ],
    },
  ];

  for (const ex of extras) {
    if (!store.bills.some((b) => b.id === ex.id)) {
      store.bills.push(ex);
    }
  }
  store.part2BillsSeeded = true;
  saveStore();
}

export default [
  [
    'GET',
    '/bills',
    ({ query }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      ensureBillsSeed(store);

      const status = String(query.status || '').trim();
      const village = String(query.village || '').trim().toLowerCase();

      return store.bills
        .filter((b) => {
          if (status === 'due' && Number(b.due) <= 0) return false;
          if (status === 'paid' && Number(b.due) > 0) return false;
          if (village && String(b.farmer?.village || '').toLowerCase() !== village) return false;
          return true;
        })
        .sort((a, b) => Number(b.due) - Number(a.due))
        .map((b) => ({
          ...b,
          items: b.items.map((i) => ({ ...i })),
          payments: b.payments.map((p) => ({ ...p })),
        }));
    },
  ],
  [
    'GET',
    '/bills/:id',
    ({ params }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      ensureBillsSeed(store);
      const b = store.bills.find((x) => x.id === Number(params.id));
      if (!b) throw { status: 404, message: 'Bill not found' };
      return {
        ...b,
        items: b.items.map((i) => ({ ...i })),
        payments: b.payments.map((p) => ({ ...p })),
      };
    },
  ],
  [
    'POST',
    '/bills/:id/payments',
    ({ params, body }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      ensureBillsSeed(store);
      const b = store.bills.find((x) => x.id === Number(params.id));
      if (!b) throw { status: 404, message: 'Bill not found' };

      const amount = Number(body?.amount);
      const method = body?.method === 'upi' ? 'upi' : 'cash';
      const paidOn = body?.paid_on || todayISO();

      if (!Number.isFinite(amount) || amount <= 0) {
        throw { status: 400, message: 'Enter a valid amount' };
      }
      if (amount > b.due) {
        throw { status: 400, message: `Amount cannot exceed due balance (₹${b.due})` };
      }

      b.payments.push({
        id: Date.now(),
        amount,
        method,
        paid_on: paidOn,
      });
      b.paid = b.payments.reduce((s, p) => s + Number(p.amount || 0), 0);
      b.due = Math.max(0, b.total - b.paid);
      saveStore();

      return {
        ...b,
        items: b.items.map((i) => ({ ...i })),
        payments: b.payments.map((p) => ({ ...p })),
      };
    },
  ],
  [
    'POST',
    '/bills/:id/remind',
    ({ params }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      ensureBillsSeed(store);
      const b = store.bills.find((x) => x.id === Number(params.id));
      if (!b) throw { status: 404, message: 'Bill not found' };

      if (store.crm?.messages) {
        store.crm.messages.push({
          id: store.crm.seq.message++,
          phone: b.farmer.phone,
          name: b.farmer.name,
          text: `Reminder: ₹${b.due} is pending for ${b.season}. View bill: /bill/${b.public_token}`,
          direction: 'out',
          status: 'sent',
          created_at: new Date().toISOString(),
        });
        saveStore();
      }
      return null;
    },
  ],
];
