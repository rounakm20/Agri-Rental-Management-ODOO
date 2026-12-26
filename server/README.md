# Dharti Agri Rentals: server

Built so far:

- Login: `POST /api/login`, `GET /api/me`, `POST /api/logout`
- Farmer's account: `POST /api/signup`, `GET /api/my/bookings`, `POST /api/my/bookings` to add an older booking
- Farmer's booking without login: `GET /api/public/services`, `GET /api/public/land-units`, `POST /api/public/rent`, `GET /api/public/track/:token`
- Bookings for owner and staff: `GET /api/bookings`, `GET /api/bookings/:id`, `PATCH /api/bookings/:id` to confirm or cancel
- Schedule for owner and staff: `GET /api/resources`, `GET /api/schedule?date=`, `GET /api/free-resources`, `POST /api/jobs`, `PUT /api/jobs/:booking_id`, `POST /api/schedule/block`
- Operator's own jobs: `GET /api/my-jobs?date=`, `POST /api/jobs/:booking_id/start`, `/finish` (with a photo) and `/confirm`
- Staff settle a complaint: `POST /api/jobs/:booking_id/resolve`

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

`db:setup` creates the database and tables. `db:seed` adds the demo logins, services, land units, machines and operators. Both are safe to run again. After getting new code, run both once more, because it may need new tables.

`npm test` clears the database in `TEST_DATABASE_URL`, so never point it at the real one.

## Use this server on the website

In `client/.env` keep `VITE_USE_MOCK=true` and switch on the parts you want. All other pages keep using demo data. Restart the client after the change.

- `VITE_REAL_LOGIN=true`: login, farmer signup and My bookings (switch on real booking too)
- `VITE_REAL_BOOKING=true`: prices, land units, the rent form and the track page

With both on, the staff Bookings page shows the saved bookings, and staff can confirm or cancel them. Confirming puts a booking at the end of the queue for its machine. The Schedule page then gives it the machines, an operator and a time.

The operator then sees the job on My Jobs. Tickets, Tools, Bills, Repairs, Insights and Dashboard also show demo data.

A booking also has `contact_name`, `village` and `note`, which are not in the API contract. They hold what the farmer typed on the form.

`GET /api/free-resources` also takes an optional `booking_id`, which is not in the API contract. When a job is moved, its own old time then counts as free.

## Farmer accounts

Farmers are in `users` with the role `farmer`. Signup can make only this role, and the staff APIs refuse it. Booking without an account still works.

There is no OTP, so an account does not prove whose phone number it is. That is why older bookings never appear just because the number matches:

- A booking made while logged in is saved with the account (`bookings.user_id`).
- One made without login is added with its secret track link, and only if it has the same phone number. A booking number is not enough, because the numbers are easy to guess.

There is no way to reset a forgotten PIN yet.

## Operator's jobs

An operator sees and changes only jobs where they are in the schedule. For any other job the answer is 404. `resources.user_id` says which login belongs to which operator, and `db:seed` fills it for the two demo operators.

- `finish` works out the amount: hours without the stuck time, or acres, times the price. It also saves the real end time on the board, unless the next job already has that time.
- When the farmer agrees, the booking stays `finished` and `job.farmer_confirmed` becomes true. The API contract says `billed` here, but there are no real bills yet. The Bills part should make the bill from these and then set `billed`. The same goes for `resolve`.
- Photos are saved in `uploads/` (not in Git) under a random name, up to 5 MB. Only owner, staff and operators can open them. `UPLOAD_DIR` changes the folder.
- Diesel and breakdowns are not built yet, so those two buttons are hidden when real data is on.

## No double booking

`services/bookMachines.js` does this in one transaction:

1. Lock the booking row, then the rows of the machines and operator (`SELECT ... FOR UPDATE`). A second request for the same tractor waits here.
2. Check that all of them are free, with 1 hour before and after for driving between villages.
3. Save all of them, or nothing. The second request now sees the first one and gets 409 "Already booked".

The `no_overlap` rule on the `schedule` table is the backup: PostgreSQL itself refuses two overlapping times for one machine. Cancelling a scheduled booking frees its machines.

## See the saved bookings

In PostgreSQL:

```sql
SELECT b.booking_no, f.name, f.phone, b.village, s.name AS service, b.wanted_on, b.status
FROM bookings b
JOIN farmers f ON f.id = b.farmer_id
JOIN services s ON s.id = b.service_id
ORDER BY b.id DESC;
```

One internet address can send 5 bookings in 10 minutes. Restarting the server clears that count.
