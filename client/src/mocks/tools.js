import { estimate } from '../lib/estimate.js';
import { todayISO } from '../lib/format.js';
import { getStore, requireAuth, saveStore } from './store.js';

function addDaysISO(baseISO, days) {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export const toolModel = (name) => name.replace(/\s*#\d+$/, '');
export const toolCode = (id) => `T-${String(id).padStart(2, '0')}`;

export function ensureTools(store) {
  if (!store.tools) {
    const today = todayISO();
    store.toolSeq = 10;
    store.tools = [
      {
        id: 1,
        name: 'Battery Sprayer 16L #1',
        kind: 'Sprayer',
        status: 'out',
        rental: {
          id: 1,
          farmer: { id: 14, name: 'Govind Verma', phone: '9826100014' },
          taken_on: addDaysISO(today, -5),
          due_on: addDaysISO(today, -2),
          late_days: 2,
          condition_out: 'Good, full battery',
          booking_id: null,
        },
      },
      {
        id: 2,
        name: 'Power Weeder #1',
        kind: 'Weeder',
        status: 'out',
        rental: {
          id: 2,
          farmer: { id: 12, name: 'Kailash Patel', phone: '9826100012' },
          taken_on: addDaysISO(today, -1),
          due_on: addDaysISO(today, 1),
          late_days: 0,
          condition_out: 'Clean blades',
          booking_id: null,
        },
      },
      {
        id: 3,
        name: 'Battery Sprayer 16L #2',
        kind: 'Sprayer',
        status: 'in',
        rental: null,
      },
      {
        id: 4,
        name: 'Hand Seed Planter #1',
        kind: 'Planter',
        status: 'in',
        rental: null,
      },
      {
        id: 5,
        name: 'Brush Cutter #1',
        kind: 'Cutter',
        status: 'broken',
        rental: null,
      },
    ];
    saveStore();
  }
  return store.tools;
}

export default [
  [
    'GET',
    '/tools',
    () => {
      requireAuth(['owner', 'staff']);
      const tools = ensureTools(getStore());
      return [...tools]
        .sort((a, b) => {
          const lateA = a.rental?.late_days ?? -1;
          const lateB = b.rental?.late_days ?? -1;
          if (lateA !== lateB) return lateB - lateA;
          const order = { out: 0, broken: 1, in: 2 };
          return (order[a.status] ?? 3) - (order[b.status] ?? 3);
        })
        .map((t) => ({ ...t, code: toolCode(t.id), rental: t.rental ? { ...t.rental, is_late: t.rental.late_days > 0 } : null }));
    },
  ],
  [
    'POST',
    '/tool-rentals',
    ({ body }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const tools = ensureTools(store);
      const tool = tools.find((t) => t.id === Number(body?.tool_id));
      if (!tool) throw { status: 404, message: 'Tool not found' };
      if (tool.status !== 'in') {
        throw { status: 409, message: 'Tool is not available right now' };
      }

      const farmer = (store.crm?.farmers || []).find((f) => f.id === Number(body?.farmer_id));
      if (!farmer) throw { status: 400, message: 'Select a farmer' };

      const hours = Number(body?.hours) || null;
      const days = Number(body?.days);
      if (!hours && !(days >= 1)) throw { status: 400, message: 'Choose for how many days or hours' };

      const today = todayISO();
      const bookingId = body?.booking_id ? Number(body.booking_id) : null;

      tool.status = 'out';
      tool.rental = {
        id: store.toolSeq++,
        farmer: { id: farmer.id, name: farmer.name, phone: farmer.phone },
        taken_on: today,
        due_on: hours ? today : addDaysISO(today, days),
        hours,
        due_at: hours ? new Date(Date.now() + hours * 3_600_000).toISOString() : null,
        late_days: 0,
        condition_out: String(body?.condition_out || 'Good').trim(),
        booking_id: bookingId,
      };

      if (bookingId) {
        const b = store.bookings.find((x) => x.id === bookingId);
        if (b) {
          b.status = 'in_progress';
        }
      }
      saveStore();
      return { ...tool, rental: { ...tool.rental } };
    },
  ],
  [
    'POST',
    '/tool-rentals/:id/return',
    ({ params, body }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const tools = ensureTools(store);
      const tool = tools.find((t) => t.rental?.id === Number(params.id));
      if (!tool || !tool.rental) throw { status: 404, message: 'Rental not found' };

      const rental = tool.rental;
      const damage = Math.max(0, Number(body?.damage_amount || 0));
      const conditionIn = String(body?.condition_in || 'Good').trim();

      const taken = new Date(rental.taken_on).getTime();
      const due = new Date(rental.due_on).getTime();
      const bookedDays = Math.max(1, Math.round((due - taken) / 86400000));
      const lateDays = Number(rental.late_days || 0);
      const service = store.services.find((s) => s.price_per === 'day');
      const rent = estimate({ ...service, days: bookedDays, hours: rental.hours }).amount;
      const lateFee = lateDays * 300;
      const deposit = 1000;
      // Damage is cut from the deposit. Rent, late fee and damage above the deposit go on the bill.
      const depositBack = Math.max(0, deposit - damage);
      const billAmount = rent + lateFee + Math.max(0, damage - deposit);

      if (rental.booking_id) {
        const b = store.bookings.find((x) => x.id === rental.booking_id);
        if (b) b.status = 'billed';
      }

      if (billAmount > 0) {
        const existingBill = store.bills.find((b) => b.farmer?.phone === rental.farmer?.phone);
        if (existingBill) {
          existingBill.items.push({
            id: Date.now(),
            label: `${tool.name} (${bookedDays}d${lateDays ? ` + ${lateDays}d late` : ''})`,
            quantity: bookedDays + lateDays,
            unit: 'day',
            price: 300,
            amount: billAmount,
            date: todayISO(),
          });
          existingBill.total = existingBill.items.reduce((s, i) => s + Number(i.amount || 0), 0);
          existingBill.due = Math.max(0, existingBill.total - existingBill.paid);
        }
      }

      tool.status = conditionIn.toLowerCase().includes('broken') ? 'broken' : 'in';
      tool.rental = null;
      saveStore();

      return {
        rent,
        late_days: lateDays,
        late_fee: lateFee,
        damage,
        deposit_back: depositBack,
        bill_amount: billAmount,
      };
    },
  ],
  [
    'POST',
    '/tools/:id/fixed',
    ({ params }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const tool = ensureTools(store).find((t) => t.id === Number(params.id));
      if (!tool) throw { status: 404, message: 'Tool not found' };
      if (tool.status === 'broken') tool.status = 'in';
      saveStore();
      return { ...tool };
    },
  ],
];
