import { createApp } from './app.js';
import { createPool } from './db/connection.js';

const pool = createPool(process.env.DATABASE_URL);
const port = Number(process.env.PORT) || 4000;

try {
  await pool.query('SELECT users.village, bookings.user_id, resources.user_id, job_details.finished_at, bookings.ticket_id, schedule.repair_id FROM users, bookings, resources, schedule, job_details, bills, payments, ticket_notes, tool_rentals, repairs, diesel, expenses, spare_parts LIMIT 1');
} catch (err) {
  console.error(`Database is not ready: ${err.message || err.code}`);
  console.error('Check that PostgreSQL is running and DATABASE_URL in .env is right, then run: npm run db:setup');
  process.exit(1);
}

createApp(pool).listen(port, (err) => {
  if (err) throw err;
  console.log(`Server running on http://localhost:${port}`);
});
