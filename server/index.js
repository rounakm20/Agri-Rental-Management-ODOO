import { createApp } from './app.js';
import { createPool } from './db/connection.js';
import { isRealMode } from './services/messages.js';
import { missingSettings, startSending } from './services/whatsapp.js';

const pool = createPool(process.env.DATABASE_URL);
const port = Number(process.env.PORT) || 4000;

try {
  await pool.query('SELECT users.must_change_pin, tool_rentals.due_at, farmers.pincode, bookings.tool_name, services.hour_price, bookings.user_id, resources.active, job_details.finished_at, bookings.ticket_id, schedule.repair_id FROM users, app_settings, farmers, services, bookings, resources, schedule, job_details, bills, payments, ticket_notes, tool_rentals, repairs, diesel, expenses, spare_parts, files, messages, bot_chats, queue_moves LIMIT 1');
} catch (err) {
  console.error(`Database is not ready: ${err.message || err.code}`);
  console.error('Check that PostgreSQL is running and DATABASE_URL in .env is right, then run: npm run db:setup');
  process.exit(1);
}

let stopSending = async () => {};
if (isRealMode()) {
  const missing = missingSettings();
  if (missing.length > 0) {
    console.error(`MESSAGE_MODE is whatsapp, but these are missing in .env: ${missing.join(', ')}`);
    process.exit(1);
  }
  stopSending = await startSending(pool);
}

const server = createApp(pool).listen(port, (err) => {
  if (err) throw err;
  console.log(`Server running on http://localhost:${port}`);
  console.log(isRealMode() ? 'WhatsApp messages are really sent' : 'WhatsApp is in fake mode, nothing is sent');
});

// A host sends SIGTERM before it stops the old version. Open requests get time to finish.
process.once('SIGTERM', () => {
  setTimeout(() => process.exit(1), 20_000).unref();
  server.close(async () => {
    await stopSending();
    await pool.end();
    process.exit(0);
  });
});
