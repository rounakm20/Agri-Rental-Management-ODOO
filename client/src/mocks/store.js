import { todayISO } from '../lib/format.js';

const STORAGE_KEY = 'dharti_mock_state_v2';
const SESSION_KEY = 'dharti_mock_user_id';

function seedData() {
  const today = todayISO();

  return {
    seq: {
      booking: 105,
      user: 5,
      diesel: 1,
      breakdown: 1,
      expense: 1,
      bill: 3,
    },
    users: [
      { id: 1, name: 'Rajesh Patidar', phone: '9000000001', pin: '1111', role: 'owner', active: true },
      { id: 2, name: 'Sunita Verma', phone: '9000000002', pin: '2222', role: 'staff', active: true },
      { id: 3, name: 'Ramesh Yadav', phone: '9000000003', pin: '3333', role: 'operator', active: true },
      { id: 4, name: 'Mahesh Choudhary', phone: '9000000004', pin: '4444', role: 'operator', active: true },
    ],
    services: [
      { id: 1, name: 'Tractor with Rotavator', price: 1000, price_per: 'hour' },
      { id: 2, name: 'Seed Drill', price: 900, price_per: 'acre' },
      { id: 3, name: 'Combine Harvester', price: 2000, price_per: 'acre' },
      { id: 4, name: 'Small Tools', price: 300, price_per: 'day', hour_price: 60 },
    ],
    landUnits: [
      { district: 'Indore', unit: 'bigha', acres_per_unit: 0.62 },
      { district: 'Indore', unit: 'acre', acres_per_unit: 1 },
      { district: 'Indore', unit: 'hectare', acres_per_unit: 2.47 },
      { district: 'Ujjain', unit: 'bigha', acres_per_unit: 0.6 },
      { district: 'Ujjain', unit: 'acre', acres_per_unit: 1 },
      { district: 'Dewas', unit: 'bigha', acres_per_unit: 0.58 },
      { district: 'Dewas', unit: 'acre', acres_per_unit: 1 },
      { district: 'Dhar', unit: 'bigha', acres_per_unit: 0.63 },
      { district: 'Dhar', unit: 'acre', acres_per_unit: 1 },
    ],
    resources: [
      { id: 101, name: 'Mahindra 575 DI (MP-09-AB-1122)', type: 'tractor' },
      { id: 102, name: 'John Deere 5050D (MP-09-CD-3344)', type: 'tractor' },
      { id: 201, name: 'Rotavator 6ft #1', type: 'rotavator' },
      { id: 301, name: 'Seed Drill 9-Tyne #1', type: 'seed_drill' },
      { id: 401, name: 'Combine Harvester #1', type: 'harvester' },
      { id: 501, name: 'Ramesh Yadav', type: 'operator', user_id: 3 },
      { id: 502, name: 'Mahesh Choudhary', type: 'operator', user_id: 4 },
    ],
    bookings: [
      {
        id: 101,
        booking_no: 'DR-101',
        track_token: 'demo-track-1',
        source: 'website',
        farmer: { id: 11, name: 'Harish Sharma', phone: '9826100011', village: 'Sanwer' },
        field: { id: 21, name: 'North Plot', district: 'Indore', unit: 'bigha', amount: 5, acres: 3.1 },
        service: { id: 1, name: 'Tractor with Rotavator', price: 1000, price_per: 'hour' },
        crop: 'Wheat',
        wanted_on: today,
        days: null,
        price: 1000,
        status: 'scheduled',
        queue_position: 1,
        ticket_id: null,
        starts_at: `${today}T08:00:00+05:30`,
        ends_at: `${today}T11:00:00+05:30`,
        resources: [
          { id: 101, name: 'Mahindra 575 DI (MP-09-AB-1122)', type: 'tractor' },
          { id: 201, name: 'Rotavator 6ft #1', type: 'rotavator' },
          { id: 501, name: 'Ramesh Yadav', type: 'operator' },
        ],
        operator_user_id: 3,
        job: null,
      },
      {
        id: 102,
        booking_no: 'DR-102',
        track_token: 'demo-track-2',
        source: 'call',
        farmer: { id: 12, name: 'Kailash Patel', phone: '9826100012', village: 'Hatod' },
        field: { id: 22, name: 'Canal Field', district: 'Indore', unit: 'acre', amount: 4, acres: 4 },
        service: { id: 2, name: 'Seed Drill', price: 900, price_per: 'acre' },
        crop: 'Soybean',
        wanted_on: today,
        days: null,
        price: 900,
        status: 'in_progress',
        queue_position: 2,
        ticket_id: null,
        starts_at: `${today}T11:30:00+05:30`,
        ends_at: `${today}T14:30:00+05:30`,
        resources: [
          { id: 102, name: 'John Deere 5050D (MP-09-CD-3344)', type: 'tractor' },
          { id: 301, name: 'Seed Drill 9-Tyne #1', type: 'seed_drill' },
          { id: 501, name: 'Ramesh Yadav', type: 'operator' },
        ],
        operator_user_id: 3,
        job: {
          start_meter: 1245.5,
          end_meter: null,
          acres: null,
          stuck_hours: 0,
          stuck_reason: '',
          photo_url: null,
          amount: null,
          dispute_note: '',
        },
      },
      {
        id: 103,
        booking_no: 'DR-103',
        track_token: 'demo-track-3',
        source: 'whatsapp',
        farmer: { id: 13, name: 'Babulal Jat', phone: '9826100013', village: 'Depalpur' },
        field: { id: 23, name: 'Well Field', district: 'Indore', unit: 'acre', amount: 2.5, acres: 2.5 },
        service: { id: 3, name: 'Combine Harvester', price: 2000, price_per: 'acre' },
        crop: 'Wheat',
        wanted_on: today,
        days: null,
        price: 2000,
        status: 'finished',
        queue_position: 3,
        ticket_id: null,
        starts_at: `${today}T15:00:00+05:30`,
        ends_at: `${today}T17:30:00+05:30`,
        resources: [
          { id: 401, name: 'Combine Harvester #1', type: 'harvester' },
          { id: 501, name: 'Ramesh Yadav', type: 'operator' },
        ],
        operator_user_id: 3,
        job: {
          start_meter: 840,
          end_meter: 842.5,
          acres: 2.5,
          stuck_hours: 0,
          stuck_reason: '',
          photo_url: null,
          amount: 5000,
          dispute_note: '',
        },
      },
    ],
    bills: [
      {
        id: 1,
        farmer: { id: 11, name: 'Harish Sharma', phone: '9826100011', village: 'Sanwer' },
        season: 'Rabi 2026',
        total: 7600,
        paid: 3000,
        due: 4600,
        public_token: 'demo-bill-1',
        items: [
          { id: 1, label: 'Tractor with Rotavator (DR-088)', quantity: 4, unit: 'hour', price: 1000, amount: 4000, date: '2026-12-12' },
          { id: 2, label: 'Seed Drill (DR-095)', quantity: 4, unit: 'acre', price: 900, amount: 3600, date: '2026-12-18' },
        ],
        payments: [
          { id: 1, amount: 3000, method: 'upi', paid_on: '2026-12-19' },
        ],
      },
    ],
    diesel: [],
    breakdowns: [],
    expenses: [],
  };
}

let cachedState = null;

export function getStore() {
  if (cachedState) return cachedState;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      cachedState = JSON.parse(raw);
      return cachedState;
    }
  } catch {
    // ignore storage errors
  }
  cachedState = seedData();
  saveStore();
  return cachedState;
}

export function saveStore() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cachedState));
  } catch {
    // ignore storage errors
  }
}

export function publicUser(user) {
  if (!user) return null;
  const { pin: _pin, ...rest } = user;
  return rest;
}

export function getSessionUser() {
  try {
    const rawId = window.localStorage.getItem(SESSION_KEY);
    if (!rawId) return null;
    const id = Number(rawId);
    const store = getStore();
    return store.users.find((u) => u.id === id && u.active) || null;
  } catch {
    return null;
  }
}

export function setSessionUser(id) {
  try {
    if (id === null || id === undefined) {
      window.localStorage.removeItem(SESSION_KEY);
    } else {
      window.localStorage.setItem(SESSION_KEY, String(id));
    }
  } catch {
    // ignore storage errors
  }
}

export function requireAuth(roles) {
  const user = getSessionUser();
  if (!user) {
    throw { status: 401, message: 'Please log in first' };
  }
  if (roles && !roles.includes(user.role)) {
    throw { status: 403, message: 'Not allowed' };
  }
  return user;
}
