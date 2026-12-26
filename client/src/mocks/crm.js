import { todayISO } from '../lib/format.js';
import { getStore, requireAuth, saveStore } from './store.js';

function addDaysISO(baseISO, days) {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function ensureCrm(store) {
  const today = todayISO();
  if (!store.crm) {
    store.crm = {
      seq: { farmer: 16, field: 26, ticket: 6, note: 10, message: 12 },
      farmers: [
        {
          id: 11,
          name: 'Harish Sharma',
          phone: '9826100011',
          village: 'Sanwer',
          fields: [
            { id: 21, name: 'North Plot', district: 'Indore', unit: 'bigha', amount: 5, acres: 3.1 },
            { id: 24, name: 'Roadside Field', district: 'Indore', unit: 'acre', amount: 2, acres: 2 },
          ],
        },
        {
          id: 12,
          name: 'Kailash Patel',
          phone: '9826100012',
          village: 'Hatod',
          fields: [
            { id: 22, name: 'Canal Field', district: 'Indore', unit: 'acre', amount: 4, acres: 4 },
          ],
        },
        {
          id: 13,
          name: 'Babulal Jat',
          phone: '9826100013',
          village: 'Depalpur',
          fields: [
            { id: 23, name: 'Well Field', district: 'Indore', unit: 'acre', amount: 2.5, acres: 2.5 },
          ],
        },
        {
          id: 14,
          name: 'Govind Verma',
          phone: '9826100014',
          village: 'Mhow',
          fields: [
            { id: 25, name: 'East Farm', district: 'Indore', unit: 'bigha', amount: 4, acres: 2.48 },
          ],
        },
        {
          id: 15,
          name: 'Mohan Singh',
          phone: '9826100015',
          village: 'Sanwer',
          fields: [],
        },
      ],
      tickets: [
        {
          id: 1,
          name: 'Harish Sharma',
          phone: '9826100011',
          farmer_id: 11,
          existing_customer: true,
          reason: 'booking',
          source: 'call',
          status: 'open',
          created_at: `${addDaysISO(today, -3)}T09:15:00+05:30`,
          follow_up_on: today,
          last_note: 'Needs rotavator after irrigation. Call back today.',
          notes: [
            { id: 1, note: 'Asked for rates for 5 bigha wheat preparation.', created_at: `${addDaysISO(today, -3)}T09:15:00+05:30` },
            { id: 2, note: 'Needs rotavator after irrigation. Call back today.', created_at: `${addDaysISO(today, -1)}T16:40:00+05:30` },
          ],
        },
        {
          id: 2,
          name: 'Unknown caller',
          phone: '9826199887',
          farmer_id: null,
          existing_customer: false,
          reason: 'booking',
          source: 'missed_call',
          status: 'open',
          created_at: `${addDaysISO(today, -1)}T07:50:00+05:30`,
          follow_up_on: addDaysISO(today, -1),
          last_note: 'Missed call early morning.',
          notes: [
            { id: 3, note: 'Missed call early morning.', created_at: `${addDaysISO(today, -1)}T07:50:00+05:30` },
          ],
        },
        {
          id: 3,
          name: 'Govind Verma',
          phone: '9826100014',
          farmer_id: 14,
          existing_customer: true,
          reason: 'payment',
          source: 'whatsapp',
          status: 'open',
          created_at: `${addDaysISO(today, -2)}T11:20:00+05:30`,
          follow_up_on: addDaysISO(today, 2),
          last_note: 'Promised UPI payment after mandi sale.',
          notes: [
            { id: 4, note: 'Sent bill reminder on WhatsApp.', created_at: `${addDaysISO(today, -2)}T11:20:00+05:30` },
            { id: 5, note: 'Promised UPI payment after mandi sale.', created_at: `${addDaysISO(today, -2)}T14:10:00+05:30` },
          ],
        },
        {
          id: 4,
          name: 'Babulal Jat',
          phone: '9826100013',
          farmer_id: 13,
          existing_customer: true,
          reason: 'complaint',
          source: 'call',
          status: 'open',
          created_at: `${today}T10:05:00+05:30`,
          follow_up_on: today,
          last_note: 'Farmer disagrees on combine harvested acres.',
          notes: [
            { id: 6, note: 'Farmer disagrees on combine harvested acres.', created_at: `${today}T10:05:00+05:30` },
          ],
        },
        {
          id: 5,
          name: 'Kailash Patel',
          phone: '9826100012',
          farmer_id: 12,
          existing_customer: true,
          reason: 'booking',
          source: 'website',
          status: 'closed',
          created_at: `${addDaysISO(today, -5)}T13:00:00+05:30`,
          follow_up_on: null,
          last_note: 'Converted to booking DR-102.',
          notes: [
            { id: 7, note: 'Website enquiry for seed drill.', created_at: `${addDaysISO(today, -5)}T13:00:00+05:30` },
            { id: 8, note: 'Converted to booking DR-102.', created_at: `${addDaysISO(today, -4)}T10:30:00+05:30` },
          ],
        },
      ],
      messages: [
        {
          id: 1,
          phone: '9826100011',
          name: 'Harish Sharma',
          text: 'Namaste Harish ji, booking DR-101 (Tractor with Rotavator) is scheduled for 8:00 AM today.',
          direction: 'out',
          status: 'delivered',
          created_at: `${today}T07:00:00+05:30`,
        },
        {
          id: 2,
          phone: '9826100011',
          name: 'Harish Sharma',
          text: 'Theek hai bhaiya, khet taiyaar hai.',
          direction: 'in',
          status: 'delivered',
          created_at: `${today}T07:12:00+05:30`,
        },
        {
          id: 3,
          phone: '9826100014',
          name: 'Govind Verma',
          text: 'Reminder: ₹6,000 is pending on your Dharti Agri Rentals bill for Rabi 2026.',
          direction: 'out',
          status: 'delivered',
          created_at: `${addDaysISO(today, -2)}T11:20:00+05:30`,
        },
        {
          id: 4,
          phone: '9826100014',
          name: 'Govind Verma',
          text: 'Kal mandi se aakar UPI kar dunga.',
          direction: 'in',
          status: 'delivered',
          created_at: `${addDaysISO(today, -2)}T14:05:00+05:30`,
        },
        {
          id: 5,
          phone: '9826100012',
          name: 'Kailash Patel',
          text: 'Seed drill DR-102 has started in Canal Field.',
          direction: 'out',
          status: 'sent',
          created_at: `${today}T11:32:00+05:30`,
        },
      ],
    };
    saveStore();
  }
  return store.crm;
}

function hydrateFarmer(store, farmer) {
  if (!farmer) return null;
  const farmerBookings = store.bookings
    .filter((b) => b.farmer?.id === farmer.id || b.farmer?.phone === farmer.phone)
    .sort((a, b) => String(b.wanted_on || '').localeCompare(String(a.wanted_on || '')));
  const last = farmerBookings[0] || null;
  const pendingAmount = store.bills
    .filter((bill) => bill.farmer?.id === farmer.id || bill.farmer?.phone === farmer.phone)
    .reduce((sum, bill) => sum + Number(bill.due || 0), 0);

  return {
    id: farmer.id,
    name: farmer.name,
    phone: farmer.phone,
    village: farmer.village,
    address: farmer.address || null,
    fields: (farmer.fields || []).map((f) => ({ ...f })),
    last_booking: last
      ? {
          booking_no: last.booking_no,
          service: last.service?.name || '',
          wanted_on: last.wanted_on,
        }
      : null,
    pending_amount: pendingAmount,
  };
}

const addressFrom = ({ address_line = '', tehsil = '', district = '', pincode = '' }) => ({ address_line, tehsil, district, pincode });

function ticketSummary(ticket) {
  const { notes: _notes, ...rest } = ticket;
  return { ...rest };
}

export default [
  [
    'GET',
    '/farmers',
    ({ query }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const crm = ensureCrm(store);
      const phone = String(query.phone || '').trim();
      if (!phone) {
        return crm.farmers.map((f) => hydrateFarmer(store, f));
      }
      const match = crm.farmers.find((f) => f.phone === phone);
      return match ? hydrateFarmer(store, match) : null;
    },
  ],
  [
    'POST',
    '/farmers',
    ({ body }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const crm = ensureCrm(store);
      const name = String(body?.name ?? '').trim();
      const phone = String(body?.phone ?? '').trim();
      const village = String(body?.village ?? '').trim();

      if (!name) throw { status: 400, message: 'Enter farmer name' };
      if (!/^\d{10}$/.test(phone)) throw { status: 400, message: 'Enter a 10-digit phone number' };
      if (!village) throw { status: 400, message: 'Enter village' };

      const existing = crm.farmers.find((f) => f.phone === phone);
      if (existing) return hydrateFarmer(store, existing);

      const farmer = {
        id: crm.seq.farmer++,
        name,
        phone,
        village,
        address: addressFrom(body),
        fields: [],
      };
      crm.farmers.push(farmer);
      saveStore();
      return hydrateFarmer(store, farmer);
    },
  ],
  [
    'PATCH',
    '/farmers/:id',
    ({ params, body }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const farmer = ensureCrm(store).farmers.find((f) => f.id === Number(params.id));
      if (!farmer) throw { status: 404, message: 'Farmer not found' };
      farmer.village = body.village;
      farmer.address = addressFrom(body);
      saveStore();
      return hydrateFarmer(store, farmer);
    },
  ],
  [
    'POST',
    '/farmers/reset-pin',
    ({ body }) => {
      requireAuth(['owner', 'staff']);
      const account = getStore().users.find((u) => u.role === 'farmer' && u.phone === body?.phone);
      if (!account) throw { status: 404, message: 'This number has no farmer account' };
      account.pin = body.pin;
      saveStore();
      return { ok: true };
    },
  ],
  [
    'POST',
    '/farmers/:id/fields',
    ({ params, body }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const crm = ensureCrm(store);
      const farmer = crm.farmers.find((f) => f.id === Number(params.id));
      if (!farmer) throw { status: 404, message: 'Farmer not found' };

      const name = String(body?.name ?? '').trim();
      const district = String(body?.district ?? '').trim();
      const unit = String(body?.unit ?? '').trim();
      const amount = Number(body?.amount);

      if (!name) throw { status: 400, message: 'Enter field name' };
      if (!district || !unit) throw { status: 400, message: 'Choose district and unit' };
      if (!Number.isFinite(amount) || amount <= 0) throw { status: 400, message: 'Enter a valid amount' };

      const lu = store.landUnits.find((u) => u.district === district && u.unit === unit);
      if (!lu) throw { status: 400, message: 'Unknown land unit for this district' };

      const field = {
        id: crm.seq.field++,
        name,
        district,
        unit,
        amount,
        acres: Number((amount * lu.acres_per_unit).toFixed(2)),
      };
      farmer.fields.push(field);
      saveStore();
      return { ...field };
    },
  ],
  [
    'GET',
    '/tickets',
    ({ query }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const crm = ensureCrm(store);
      const today = todayISO();
      const status = String(query.status || '').trim();
      const search = String(query.search || '').trim().toLowerCase();

      return crm.tickets
        .filter((t) => {
          if (status === 'due') {
            if (t.status !== 'open') return false;
            if (!t.follow_up_on || t.follow_up_on > today) return false;
          } else if (status === 'open' || status === 'closed') {
            if (t.status !== status) return false;
          }
          if (search) {
            const hay = `${t.name} ${t.phone} ${t.last_note || ''}`.toLowerCase();
            if (!hay.includes(search)) return false;
          }
          return true;
        })
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        .map(ticketSummary);
    },
  ],
  [
    'GET',
    '/tickets/:id',
    ({ params }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const crm = ensureCrm(store);
      const ticket = crm.tickets.find((t) => t.id === Number(params.id));
      if (!ticket) throw { status: 404, message: 'Ticket not found' };
      return {
        ...ticket,
        notes: (ticket.notes || []).map((n) => ({ ...n })),
        has_account: store.users.some((u) => u.role === 'farmer' && u.phone === ticket.phone),
      };
    },
  ],
  [
    'POST',
    '/tickets',
    ({ body }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const crm = ensureCrm(store);
      const phone = String(body?.phone ?? '').trim();
      const source = body?.source || 'call';
      const reason = body?.reason || 'booking';
      const note = String(body?.note ?? '').trim();

      if (!/^\d{10}$/.test(phone)) throw { status: 400, message: 'Enter a 10-digit phone number' };

      const farmer = crm.farmers.find((f) => f.phone === phone) || null;
      const providedName = String(body?.name ?? '').trim();
      if (!farmer && source !== 'missed_call' && !providedName) {
        throw { status: 400, message: 'Enter caller name for a new customer' };
      }

      const now = new Date().toISOString();
      const followUp = body?.follow_up_on || addDaysISO(todayISO(), 3);
      const initialNote = note || (source === 'missed_call' ? 'Missed call logged.' : 'Call logged.');

      const ticket = {
        id: crm.seq.ticket++,
        name: farmer ? farmer.name : providedName || 'Missed call',
        phone,
        farmer_id: farmer ? farmer.id : null,
        existing_customer: Boolean(farmer),
        reason,
        source,
        status: 'open',
        created_at: now,
        follow_up_on: followUp,
        last_note: initialNote,
        notes: [{ id: crm.seq.note++, note: initialNote, created_at: now }],
      };
      crm.tickets.unshift(ticket);
      saveStore();
      return ticketSummary(ticket);
    },
  ],
  [
    'POST',
    '/tickets/:id/notes',
    ({ params, body }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const crm = ensureCrm(store);
      const ticket = crm.tickets.find((t) => t.id === Number(params.id));
      if (!ticket) throw { status: 404, message: 'Ticket not found' };

      const note = String(body?.note ?? '').trim();
      const next = body?.next || 'follow_up';
      if (!note) throw { status: 400, message: 'Write a note first' };

      const now = new Date().toISOString();
      ticket.notes.push({ id: crm.seq.note++, note, created_at: now });
      ticket.last_note = note;

      if (next === 'close') {
        ticket.status = 'closed';
        ticket.follow_up_on = null;
      } else {
        ticket.status = 'open';
        ticket.follow_up_on = body?.follow_up_on || addDaysISO(todayISO(), 3);
      }

      saveStore();
      return {
        ...ticket,
        notes: ticket.notes.map((n) => ({ ...n })),
      };
    },
  ],
  [
    'GET',
    '/follow-ups',
    () => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const crm = ensureCrm(store);
      const today = todayISO();
      return crm.tickets
        .filter((t) => t.status === 'open' && t.follow_up_on && t.follow_up_on <= today)
        .sort((a, b) => String(a.follow_up_on).localeCompare(String(b.follow_up_on)))
        .map(ticketSummary);
    },
  ],
  [
    'GET',
    '/messages',
    () => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const crm = ensureCrm(store);
      return crm.messages.map((m) => ({ ...m }));
    },
  ],
];
