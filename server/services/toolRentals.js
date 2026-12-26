import { transaction } from '../db/transaction.js';
import { addToBill } from './makeBill.js';
import { addDays, dayInIndia, daysBetween, todayInIndia } from './days.js';
import { priceForHours } from './toolPrice.js';
import { UserError } from './userError.js';

export const DEPOSIT = 1000;
const HOUR = 60 * 60 * 1000;
const FREE_LATE = 15 * 60 * 1000; // a few minutes late cost nothing

// Gives a tool to a farmer. The tool is locked first, so two people cannot give it at once.
export function giveTool(pool, { tool_id, farmer_id, days = null, hours = null, condition_out, booking_id = null }) {
  return transaction(pool, async (db) => {
    let price;
    let hourPrice;
    if (booking_id) {
      const { rows } = await db.query(
        `SELECT b.status, b.farmer_id, b.price, coalesce(b.hour_price, s.hour_price) AS hour_price, s.price_per FROM bookings b JOIN services s ON s.id = b.service_id
         WHERE b.id = $1 FOR UPDATE OF b`,
        [booking_id]
      );
      const booking = rows[0];
      if (!booking || booking.price_per !== 'day') throw new UserError(400, 'This booking is not for a small tool');
      if (booking.farmer_id !== farmer_id) throw new UserError(400, 'This booking belongs to another farmer');
      if (booking.status !== 'confirmed') {
        throw new UserError(409, `This booking is ${booking.status.replace('_', ' ')}`);
      }
      price = booking.price;
      hourPrice = booking.hour_price;
    } else {
      const farmer = await db.query('SELECT 1 FROM farmers WHERE id = $1', [farmer_id]);
      if (farmer.rowCount === 0) throw new UserError(400, 'Select a farmer');
      const service = (await db.query("SELECT price, hour_price FROM services WHERE price_per = 'day' ORDER BY id LIMIT 1")).rows[0];
      price = service.price;
      hourPrice = service.hour_price;
    }
    if (hours && !hourPrice) throw new UserError(400, 'This tool can only be rented by the day');

    const tool = (await db.query('SELECT broken FROM tools WHERE id = $1 FOR UPDATE', [tool_id])).rows[0];
    if (!tool) throw new UserError(404, 'Tool not found');
    const out = await db.query('SELECT 1 FROM tool_rentals WHERE tool_id = $1 AND returned_on IS NULL', [tool_id]);
    if (tool.broken || out.rowCount > 0) throw new UserError(409, 'Tool is not available right now');

    const today = todayInIndia();
    const dueAt = hours ? new Date(Date.now() + hours * HOUR) : null;
    await db.query(
      `INSERT INTO tool_rentals (tool_id, farmer_id, booking_id, price, taken_on, due_on, condition_out, deposit, hours, hour_price, due_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [tool_id, farmer_id, booking_id, price, today, dueAt ? dayInIndia(dueAt) : addDays(today, days), condition_out, DEPOSIT,
        hours, hours ? hourPrice : null, dueAt]
    );
    if (booking_id) await db.query("UPDATE bookings SET status = 'in_progress' WHERE id = $1", [booking_id]);
  });
}

const count = (n, unit) => `${n} ${unit}${n > 1 ? 's' : ''}`;

function chargeDays(rental, today) {
  const days = daysBetween(rental.taken_on, rental.due_on);
  const lateDays = Math.max(0, daysBetween(rental.due_on, today));
  return {
    rent: days * rental.price, lateFee: lateDays * rental.price, lateDays, lateHours: 0,
    quantity: days + lateDays, unit: 'day', price: rental.price,
    details: [count(days, 'day'), lateDays > 0 && `${lateDays} late`],
  };
}

// Late hours are added to the booked ones, so a whole day is never more than the day price
function chargeHours(rental) {
  const late = Date.now() - new Date(rental.due_at).getTime() - FREE_LATE;
  const lateHours = Math.max(0, Math.ceil(late / HOUR));
  const hours = rental.hours + lateHours;
  const cost = (n) => priceForHours(n, rental.price, rental.hour_price);
  return {
    rent: cost(rental.hours), lateFee: cost(hours) - cost(rental.hours), lateDays: 0, lateHours,
    quantity: hours, unit: 'hour', price: rental.hour_price,
    details: [
      count(rental.hours, 'hour'), lateHours > 0 && `${lateHours} late`,
      cost(hours) < hours * rental.hour_price && `day price ₹${rental.price}`,
    ],
  };
}

// Rent and late fee go on the bill. Damage is cut from the deposit, and only
// what is above the deposit goes on the bill too.
export function returnTool(pool, { rentalId, condition_in, damage_amount }) {
  return transaction(pool, async (db) => {
    const { rows } = await db.query(
      `SELECT r.*, t.name FROM tool_rentals r JOIN tools t ON t.id = r.tool_id WHERE r.id = $1 FOR UPDATE`,
      [rentalId]
    );
    const rental = rows[0];
    if (!rental) throw new UserError(404, 'Rental not found');
    if (rental.returned_on) throw new UserError(409, 'This tool is already returned');

    const today = todayInIndia();
    const { rent, lateFee, lateDays, lateHours, ...line } = rental.hours ? chargeHours(rental) : chargeDays(rental, today);
    const extraDamage = Math.max(0, damage_amount - rental.deposit);
    const billAmount = rent + lateFee + extraDamage;

    await db.query('UPDATE tool_rentals SET returned_on = $2, condition_in = $3, damage = $4 WHERE id = $1', [
      rentalId, today, condition_in, damage_amount,
    ]);
    if (/broken/i.test(condition_in)) await db.query('UPDATE tools SET broken = true WHERE id = $1', [rental.tool_id]);

    const details = [
      ...line.details,
      extraDamage > 0 && `damage ₹${extraDamage}`,
    ].filter(Boolean);
    await addToBill(db, {
      farmerId: rental.farmer_id, bookingId: rental.booking_id, toolRentalId: rentalId,
      label: `${rental.name} (${details.join(', ')})`,
      quantity: line.quantity, unit: line.unit, price: line.price, amount: billAmount, doneOn: today,
    });
    if (rental.booking_id) await db.query("UPDATE bookings SET status = 'billed' WHERE id = $1", [rental.booking_id]);

    return {
      rent, late_days: lateDays, late_hours: lateHours, late_fee: lateFee, damage: damage_amount,
      deposit_back: Math.max(0, rental.deposit - damage_amount), bill_amount: billAmount,
    };
  });
}
