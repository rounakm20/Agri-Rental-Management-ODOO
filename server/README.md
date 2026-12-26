# Dharti Agri Rentals: server

Built so far:

- Login: `POST /api/login`, `GET /api/me`, `POST /api/logout`
- Farmer's account: `POST /api/signup`, `GET /api/my/bookings`, `POST /api/my/bookings` to add an older booking
- Farmer's booking without login: `GET /api/public/services`, `GET /api/public/land-units`, `POST /api/public/rent`, `GET /api/public/track/:token`
- CRM for owner and staff: `GET /api/farmers?phone=`, `POST /api/farmers`, `POST /api/farmers/:id/fields`, `GET /api/tickets`, `GET /api/tickets/:id`, `POST /api/tickets`, `POST /api/tickets/:id/notes`, `GET /api/follow-ups`
- Bookings for owner and staff: `POST /api/bookings` for a booking on the phone, `GET /api/bookings`, `GET /api/bookings/:id`, `PATCH /api/bookings/:id` to confirm or cancel
- Schedule for owner and staff: `GET /api/resources`, `GET /api/schedule?date=`, `GET /api/free-resources`, `POST /api/jobs`, `PUT /api/jobs/:booking_id`, `POST /api/schedule/block`
- Small tools for owner and staff: `GET /api/tools`, `POST /api/tool-rentals`, `POST /api/tool-rentals/:id/return`, `POST /api/tools/:id/fixed`
- Repairs for owner and staff: `GET /api/repairs`, `POST /api/repairs/:id/fix`, `GET /api/service-due`, `POST /api/service-done`, `GET /api/spare-parts`, `PATCH /api/spare-parts/:id`
- Breakdowns and diesel, for operators too: `POST /api/breakdowns`, `POST /api/diesel`
- Insights for owner and staff: `GET /api/insights?days=`
- Owner only: `GET /api/dashboard?period=`, `/api/users`, `/api/services`, `/api/land-units`, `POST /api/expenses`
- Operator's own jobs: `GET /api/my-jobs?date=`, `POST /api/jobs/:booking_id/start`, `/finish` (with a photo) and `/confirm`
- Staff settle a complaint: `POST /api/jobs/:booking_id/resolve`
- Bills for owner and staff: `GET /api/bills?status=&village=`, `GET /api/bills/:id`, `POST /api/bills/:id/payments`
- Bill link and the farmer's own bills: `GET /api/public/bill/:token`, `GET /api/my/bills`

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

`db:setup` creates the database and tables. `db:seed` adds the demo logins, services, land units, machines, operators, small tools and spare part names. Both are safe to run again. After getting new code, run both once more, because it may need new tables.

`npm test` clears the database in `TEST_DATABASE_URL`, so never point it at the real one.

## Use this server on the website

In `client/.env` keep `VITE_USE_MOCK=true` and switch on the parts you want. All other pages keep using demo data. Restart the client after the change.

- `VITE_REAL_LOGIN=true`: login, farmer signup and My bookings (switch on real booking too)
- `VITE_REAL_BOOKING=true`: prices, land units, the rent form and the track page

With both on, the staff Bookings page shows the saved bookings, and staff can confirm or cancel them. Confirming puts a booking at the end of the queue for its machine. The Schedule page then gives it the machines, an operator and a time.

The operator then sees the job on My Jobs, and the finished work goes to the Bills page. Only Messages still shows demo data.

A booking also has `contact_name`, `village` and `note`, which are not in the API contract. They hold what the farmer typed on the form.

`GET /api/free-resources` also takes an optional `booking_id`, which is not in the API contract. When a job is moved, its own old time then counts as free.

## Farmer accounts

Farmers are in `users` with the role `farmer`. Signup can make only this role, and the staff APIs refuse it. Booking without an account still works.

There is no OTP, so an account does not prove whose phone number it is. That is why older bookings never appear just because the number matches:

- A booking made while logged in is saved with the account (`bookings.user_id`).
- One made without login is added with its secret track link, and only if it has the same phone number. A booking number is not enough, because the numbers are easy to guess.

There is no way to reset a forgotten PIN yet.

## Calls and follow-ups

A ticket is a call, a missed call or a website request. For a missed call the number is enough. If the number is a saved farmer, the ticket is linked to them and shows "Existing".

- The follow-up is 3 days later (`FOLLOW_UP_DAYS` in `services/tickets.js`). `GET /api/follow-ups` gives open tickets due today or earlier, by the date in India, and the bell on the website shows them.
- To see the bell at once, for example in a demo, choose today in "Remind me on" when adding a call. `follow_up_on` in `POST /api/tickets` is not in the API contract.
- `POST /api/public/rent` also makes a ticket. Confirming or cancelling that booking closes it. A booking made from a ticket closes the ticket too.

## Operator's jobs

An operator sees and changes only jobs where they are in the schedule. For any other job the answer is 404. `resources.user_id` says which login belongs to which operator, and `db:seed` fills it for the two demo operators.

- `finish` works out the amount: hours without the stuck time, or acres, times the price. It also saves the real end time on the board, unless the next job already has that time.
- When the farmer agrees, or staff settle a complaint, the job goes on the bill and the booking becomes `billed`.
- Photos are saved in `uploads/` (not in Git) under a random name, up to 5 MB. Only owner, staff and operators can open them. `UPLOAD_DIR` changes the folder.
- Starting a job early also moves its start on the board to that moment.

## Bills and payments

`services/makeBill.js` puts a job on the farmer's bill in the same transaction as the farmer's answer. There is one bill for each farmer and season (`monsoon-2026` is June to October, `winter-2026` is November to May), and `bill_items.booking_id` is unique, so a job is never billed twice. The total and the due amount are added up from the items and payments each time, never saved.

A payment locks the bill first, so payments at the same moment cannot go over the due amount.

A farmer's account shows a bill only when every booking on it is in that account, for the same reason as above: there is no OTP. Anyone with the bill link can open that bill, but it has no phone number.

Not built yet: payment reminders (they need WhatsApp, so the button is hidden with real data) and the straw reaper ticket after a harvest.

## Small tools

Rent is days × price and the late fee is late days × price. Both go on the farmer's bill when the tool comes back. Damage is cut from the ₹1,000 deposit, and only what is above it goes on the bill. The deposit itself is cash in hand and is not a payment on the bill.

A tool that comes back with "Broken" in its condition stays aside until staff press "Mark repaired" (`/tools/:id/fixed`, not in the API contract). A tool given without a booking has no booking to check, so the farmer's account does not show a bill with such a line.

## Breakdowns and service

`services/breakdown.js` does this in one transaction: save the repair, take the machine's coming jobs off the board, put those bookings back in the queue at their old place, and block the machine until the end of tomorrow. A job that is running stays, so the operator can finish it with the meter reading. Staff get a follow-up due today for each farmer, because WhatsApp messages are not built yet. "Mark fixed" frees the machine at once.

Service counts engine hours from the first job, for tractors and the harvester. The hours between services in `db/seedParts.js` are examples. Spare parts start at 0 in stock, so fill in the real count.

## Insights, dashboard and settings

- Insights count only work that was really started, not jobs that are still a plan. In 30 days, 240 hours or more is overused and under 60 is idle, and other periods are in proportion.
- The income of a job goes to its drill, harvester or reaper, and to the tractor for rotavator work. Small tools are in the total income but not in the list of machines. Cost is diesel, repairs and expenses. Pending is all unpaid money, also from before the chosen period.
- Adding an operator in Settings also puts them on the schedule board. An operator who still has jobs cannot be deactivated.
- A new PIN logs that person out everywhere. Farmers are not in the user list, so their PIN cannot be reset yet.
- A new price is used for new bookings only.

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
