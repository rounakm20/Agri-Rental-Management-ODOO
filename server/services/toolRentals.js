import { transaction } from '../db/transaction.js';
import { addToBill } from './makeBill.js';
import { addDays, daysBetween, todayInIndia } from './days.js';
import { UserError } from './userError.js';

export const DEPOSIT = 1000;

// Gives a tool to a farmer. The tool is locked first, so two people cannot give it at once.
export function giveTool(pool, { tool_id, farmer_id, days, condition_out, booking_id = null }) {
  return transaction(pool, async (db) => {
    let price;
    if (booking_id) {
      const { rows } = await db.query(
        `SELECT b.status, b.farmer_id, b.price, s.price_per FROM bookings b JOIN services s ON s.id = b.service_id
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
    } else {
      const farmer = await db.query('SELECT 1 FROM farmers WHERE id = $1', [farmer_id]);
      if (farmer.rowCount === 0) throw new UserError(400, 'Select a farmer');
      price = (await db.query("SELECT price FROM services WHERE price_per = 'day' ORDER BY id LIMIT 1")).rows[0].price;
    }

    const tool = (await db.query('SELECT broken FROM tools WHERE id = $1 FOR UPDATE', [tool_id])).rows[0];
    if (!tool) throw new UserError(404, 'Tool not found');
    const out = await db.query('SELECT 1 FROM tool_rentals WHERE tool_id = $1 AND returned_on IS NULL', [tool_id]);
    if (tool.broken || out.rowCount > 0) throw new UserError(409, 'Tool is not available right now');

    const today = todayInIndia();
    await db.query(
      `INSERT INTO tool_rentals (tool_id, farmer_id, booking_id, price, taken_on, due_on, condition_out, deposit)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [tool_id, farmer_id, booking_id, price, today, addDays(today, days), condition_out, DEPOSIT]
    );
    if (booking_id) await db.query("UPDATE bookings SET status = 'in_progress' WHERE id = $1", [booking_id]);
  });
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
    const days = daysBetween(rental.taken_on, rental.due_on);
    const lateDays = Math.max(0, daysBetween(rental.due_on, today));
    const rent = days * rental.price;
    const lateFee = lateDays * rental.price;
    const extraDamage = Math.max(0, damage_amount - rental.deposit);
    const billAmount = rent + lateFee + extraDamage;

    await db.query('UPDATE tool_rentals SET returned_on = $2, condition_in = $3, damage = $4 WHERE id = $1', [
      rentalId, today, condition_in, damage_amount,
    ]);
    if (/broken/i.test(condition_in)) await db.query('UPDATE tools SET broken = true WHERE id = $1', [rental.tool_id]);

    const details = [
      `${days} day${days > 1 ? 's' : ''}`,
      lateDays > 0 && `${lateDays} late`,
      extraDamage > 0 && `damage ₹${extraDamage}`,
    ].filter(Boolean);
    await addToBill(db, {
      farmerId: rental.farmer_id, bookingId: rental.booking_id, toolRentalId: rentalId,
      label: `${rental.name} (${details.join(', ')})`,
      quantity: days + lateDays, unit: 'day', price: rental.price, amount: billAmount, doneOn: today,
    });
    if (rental.booking_id) await db.query("UPDATE bookings SET status = 'billed' WHERE id = $1", [rental.booking_id]);

    return {
      rent, late_days: lateDays, late_fee: lateFee, damage: damage_amount,
      deposit_back: Math.max(0, rental.deposit - damage_amount), bill_amount: billAmount,
    };
  });
}
