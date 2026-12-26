# Dharti Agri Rentals: server

Built so far:

- Login: `POST /api/login`, `GET /api/me`, `POST /api/logout`
- Farmer's booking without login: `GET /api/public/services`, `GET /api/public/land-units`, `POST /api/public/rent`, `GET /api/public/track/:token`
- Bookings for owner and staff: `GET /api/bookings`, `GET /api/bookings/:id`, `PATCH /api/bookings/:id` to confirm or cancel

## Set up

1. Install PostgreSQL 16 or newer and remember the password you set.
2. Copy `.env.example` to `.env` if there is no `.env`. Put the password in both database URLs, and a long random text in `SESSION_SECRET`.
3. Run these in this folder:

```
npm install
npm run db:setup
npm run db:seed
npm run dev
```

`db:setup` creates the database and tables. `db:seed` adds the demo logins, services and land units. Both are safe to run again. If you set up the database before the booking part was added, run both once more.

`npm test` clears the database in `TEST_DATABASE_URL`, so never point it at the real one.

## Use this server on the website

In `client/.env` keep `VITE_USE_MOCK=true` and switch on the parts you want. All other pages keep using demo data. Restart the client after the change.

- `VITE_REAL_LOGIN=true`: login
- `VITE_REAL_BOOKING=true`: prices, land units, the rent form and the track page

With both on, the staff Bookings page shows the saved bookings, and staff can confirm or cancel them. Confirming puts a booking at the end of the queue for its machine. The other staff pages (Schedule, Tickets, Tools, Bills, Dashboard) still show demo data, so saved bookings do not appear there yet.

A booking also has `contact_name`, `village` and `note`, which are not in the API contract. They hold what the farmer typed on the form.

To see the saved bookings in PostgreSQL:

```sql
SELECT b.booking_no, f.name, f.phone, b.village, s.name AS service, b.wanted_on, b.status
FROM bookings b
JOIN farmers f ON f.id = b.farmer_id
JOIN services s ON s.id = b.service_id
ORDER BY b.id DESC;
```

One internet address can send 5 bookings in 10 minutes. Restarting the server clears that count.
