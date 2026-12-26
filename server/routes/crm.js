import { Router } from 'express';
import { z } from 'zod';
import { addressOf } from '../db/address.js';
import { transaction } from '../db/transaction.js';
import { allow } from '../middleware/allow.js';
import { todayInIndia } from '../services/days.js';
import { farmerInput, partAddressInput, requiredText } from '../services/farmerInput.js';
import { readId, readInput } from '../services/readInput.js';
import { addNote, createTicket, nextFollowUp } from '../services/tickets.js';
import { UserError } from '../services/userError.js';
import { resetFarmerPin } from '../services/users.js';

const text = (max) => z.string().trim().max(max, { error: 'This text is too long' });
const followUpDay = z.iso.date({ error: 'Choose a follow-up date' })
  .refine((day) => day >= todayInIndia(), { error: 'Choose today or a later date' });

const fieldInput = z.object({
  name: requiredText('Enter field name'),
  district: requiredText('Choose district and unit'),
  unit: requiredText('Choose district and unit'),
  amount: z.number({ error: 'Enter a valid amount' })
    .min(0.01, { error: 'Enter a valid amount' }).max(10000, { error: 'Enter a valid amount' }),
});
const pinInput = z.object({
  phone: farmerInput.phone,
  pin: z.string({ error: 'Choose a 4 to 6 digit PIN' }).trim().regex(/^\d{4,6}$/, { error: 'Choose a 4 to 6 digit PIN' }),
});
const listInput = z.object({
  status: z.enum(['due', 'open', 'closed'], { error: 'Wrong filter' }).optional(),
  search: text(100).default(''),
});
const ticketInput = z.object({
  phone: farmerInput.phone,
  name: text(100).nullish(),
  reason: z.enum(['booking', 'payment', 'complaint'], { error: 'Choose a reason' }).default('booking'),
  source: z.enum(['call', 'missed_call'], { error: 'Choose call or missed call' }).default('call'),
  note: text(1000).nullish(),
  follow_up_on: followUpDay.nullish(),
});
const noteInput = z.object({
  note: text(1000).min(1, { error: 'Write a note first' }),
  next: z.enum(['follow_up', 'close'], { error: 'Choose follow up or close' }).default('follow_up'),
  follow_up_on: followUpDay.nullish(),
});

// The website makes a new field for every request, so the same one is shown only once
const SELECT_FARMER = `
  SELECT f.id, f.name, f.phone, f.village, ${addressOf('f')} AS address,
         (SELECT coalesce(json_agg(json_build_object('id', x.id, 'name', x.name, 'district', x.district,
                                                     'unit', x.unit, 'amount', x.amount, 'acres', x.acres)
                                   ORDER BY x.id DESC), '[]')
          FROM (SELECT DISTINCT ON (name, district, unit, amount) * FROM fields
                WHERE farmer_id = f.id ORDER BY name, district, unit, amount, id DESC) x) AS fields,
         (SELECT json_build_object('booking_no', b.booking_no, 'service', s.name, 'wanted_on', b.wanted_on)
          FROM bookings b JOIN services s ON s.id = b.service_id
          WHERE b.farmer_id = f.id ORDER BY b.id DESC LIMIT 1) AS last_booking,
         (SELECT coalesce(sum(i.amount), 0) FROM bill_items i JOIN bills l ON l.id = i.bill_id WHERE l.farmer_id = f.id)
         - (SELECT coalesce(sum(p.amount), 0) FROM payments p JOIN bills l ON l.id = p.bill_id WHERE l.farmer_id = f.id)
           AS pending_amount
  FROM farmers f`;

const SELECT_TICKET = `
  SELECT * FROM (
    SELECT t.id, coalesce(f.name, t.name, 'Unknown') AS name, t.phone, t.farmer_id,
           t.farmer_id IS NOT NULL AS existing_customer, t.reason, t.source, t.status, t.created_at, t.follow_up_on,
           (SELECT n.note FROM ticket_notes n WHERE n.ticket_id = t.id ORDER BY n.id DESC LIMIT 1) AS last_note
    FROM tickets t LEFT JOIN farmers f ON f.id = t.farmer_id
  ) t`;

export function crmRoutes(pool) {
  const router = Router();
  const staff = allow('owner', 'staff');

  const findFarmer = async (where, value) => (await pool.query(`${SELECT_FARMER} WHERE ${where} = $1`, [value])).rows[0];
  const findTicket = async (id) => {
    const { rows } = await pool.query(`${SELECT_TICKET} WHERE id = $1`, [id]);
    if (!rows[0]) throw new UserError(404, 'Ticket not found');
    const notes = await pool.query('SELECT id, note, created_at FROM ticket_notes WHERE ticket_id = $1 ORDER BY id', [id]);
    const account = await pool.query("SELECT 1 FROM users WHERE phone = $1 AND role = 'farmer'", [rows[0].phone]);
    return { ...rows[0], notes: notes.rows, has_account: account.rowCount > 0 };
  };

  // null means a new customer
  router.get('/farmers', staff, async (req, res) => {
    const { phone } = readInput(z.object({ phone: farmerInput.phone }), req.query);
    res.json((await findFarmer('f.phone', phone)) ?? null);
  });

  // A known phone keeps its farmer as it is
  router.post('/farmers', staff, async (req, res) => {
    const farmer = readInput(z.object({ ...farmerInput, ...partAddressInput }), req.body);
    await pool.query(
      `INSERT INTO farmers (name, phone, village, address_line, tehsil, district, pincode)
       VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (phone) DO NOTHING`,
      [farmer.name, farmer.phone, farmer.village, farmer.address_line, farmer.tehsil, farmer.district, farmer.pincode]
    );
    res.status(201).json(await findFarmer('f.phone', farmer.phone));
  });

  // Staff correct the address while the farmer is on the phone. Older bookings keep theirs.
  router.patch('/farmers/:id', staff, async (req, res) => {
    const id = readId(req.params.id, 'Farmer not found');
    const input = readInput(z.object({ village: farmerInput.village, ...partAddressInput }), req.body);
    const { rowCount } = await pool.query(
      'UPDATE farmers SET village = $2, address_line = $3, tehsil = $4, district = $5, pincode = $6 WHERE id = $1',
      [id, input.village, input.address_line, input.tehsil, input.district, input.pincode]
    );
    if (rowCount === 0) throw new UserError(404, 'Farmer not found');
    res.json(await findFarmer('f.id', id));
  });

  router.post('/farmers/reset-pin', staff, async (req, res) => {
    await resetFarmerPin(pool, readInput(pinInput, req.body));
    res.json({ ok: true });
  });

  router.post('/farmers/:id/fields', staff, async (req, res) => {
    const farmer = await findFarmer('f.id', readId(req.params.id, 'Farmer not found'));
    if (!farmer) throw new UserError(404, 'Farmer not found');
    const { name, district, unit, amount } = readInput(fieldInput, req.body);
    const { rows } = await pool.query(
      `INSERT INTO fields (farmer_id, name, district, unit, amount, acres)
       SELECT $1, $2, district, unit, $5, round($5::numeric * acres_per_unit, 2)
       FROM land_units WHERE district = $3 AND unit = $4
       RETURNING id, name, district, unit, amount, acres`,
      [farmer.id, name, district, unit, amount]
    );
    if (!rows[0]) throw new UserError(400, 'Unknown land unit for this district');
    res.status(201).json(rows[0]);
  });

  router.get('/tickets', staff, async (req, res) => {
    const { status = null, search } = readInput(listInput, req.query);
    // '98260 12345' and '+91 98260...' should find the number too
    const digits = search.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
    const { rows } = await pool.query(
      `${SELECT_TICKET}
       WHERE ($1::text IS NULL OR ($1 = 'due' AND status = 'open' AND follow_up_on <= $2::date) OR status = $1)
         AND (strpos(lower(concat_ws(' ', name, last_note)), lower($3)) > 0
              OR (length($4) >= 3 AND strpos(phone, $4) > 0))
       ORDER BY CASE WHEN $1 = 'due' THEN follow_up_on END, id DESC`,
      [status, todayInIndia(), search, digits]
    );
    res.json(rows);
  });

  router.get('/tickets/:id', staff, async (req, res) => {
    res.json(await findTicket(readId(req.params.id, 'Ticket not found')));
  });

  router.post('/tickets', staff, async (req, res) => {
    const input = readInput(ticketInput, req.body);
    const farmer = await findFarmer('f.phone', input.phone);
    const missed = input.source === 'missed_call';
    if (!farmer && !missed && !input.name) throw new UserError(400, 'Enter caller name for a new customer');

    const id = await transaction(pool, async (db) => {
      const ticketId = await createTicket(db, {
        phone: input.phone, name: input.name, farmerId: farmer?.id ?? null,
        reason: input.reason, source: input.source, followUpOn: input.follow_up_on ?? undefined,
      });
      await addNote(db, ticketId, input.note || (missed ? 'Missed call.' : 'Call saved.'));
      return ticketId;
    });
    const { notes: _notes, has_account: _account, ...ticket } = await findTicket(id);
    res.status(201).json(ticket);
  });

  // A new follow-up also opens a closed ticket again
  router.post('/tickets/:id/notes', staff, async (req, res) => {
    const id = readId(req.params.id, 'Ticket not found');
    const { note, next, follow_up_on } = readInput(noteInput, req.body);
    const open = next === 'follow_up';
    await transaction(pool, async (db) => {
      const { rowCount } = await db.query('UPDATE tickets SET status = $2, follow_up_on = $3 WHERE id = $1', [
        id, open ? 'open' : 'closed', open ? follow_up_on ?? nextFollowUp() : null,
      ]);
      if (rowCount === 0) throw new UserError(404, 'Ticket not found');
      await addNote(db, id, note);
    });
    res.json(await findTicket(id));
  });

  // The bell: open tickets due today or missed, by the date in India
  router.get('/follow-ups', staff, async (req, res) => {
    const { rows } = await pool.query(
      `${SELECT_TICKET} WHERE status = 'open' AND follow_up_on <= $1::date ORDER BY follow_up_on, id`,
      [todayInIndia()]
    );
    res.json(rows);
  });

  return router;
}
