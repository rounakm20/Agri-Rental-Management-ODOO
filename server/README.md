# Dharti Agri Rentals: server

Built so far:

- Login: `POST /api/login`, `GET /api/me`, `POST /api/logout`
- Farmer's account: `POST /api/signup`, `GET /api/my/bookings`, `POST /api/my/bookings` to add an older booking
- Farmer's booking without login: `GET /api/public/services`, `GET /api/public/tools`, `GET /api/public/land-units`, `POST /api/public/rent`, `GET /api/public/track/:token`, `GET /api/public/slip/:token` for the booking bill
- Own PIN, for every login: `POST /api/change-pin`
- CRM for owner and staff: `GET /api/farmers?phone=`, `POST /api/farmers`, `POST /api/farmers/:id/fields`, `GET /api/tickets`, `GET /api/tickets/:id`, `POST /api/tickets`, `POST /api/tickets/:id/notes`, `GET /api/follow-ups`
- Bookings for owner and staff: `POST /api/bookings` for a booking on the phone, `GET /api/bookings`, `GET /api/bookings/:id`, `PATCH /api/bookings/:id` to confirm or cancel
- Schedule for owner and staff: `GET /api/resources`, `GET /api/schedule?date=`, `GET /api/free-resources`, `POST /api/jobs`, `PUT /api/jobs/:booking_id`, `POST /api/schedule/block`
- Small tools for owner and staff: `GET /api/tools`, `POST /api/tool-rentals`, `POST /api/tool-rentals/:id/return`, `POST /api/tools/:id/fixed`
- Repairs for owner and staff: `GET /api/repairs`, `POST /api/repairs/:id/fix`, `GET /api/service-due`, `POST /api/service-done`, `GET /api/spare-parts`, `PATCH /api/spare-parts/:id`
- Breakdowns and diesel, for operators too: `POST /api/breakdowns`, `POST /api/diesel`
- Insights for owner and staff: `GET /api/insights?days=`
- Owner only: `GET /api/dashboard?period=`, `/api/users`, `/api/services`, `/api/land-units`, `POST /api/expenses`, `/api/start-pin`, `/api/machines`, `GET /api/machine-types`, `POST /api/tools`
- WhatsApp: `GET /api/messages`, `POST /api/bills/:id/remind`, `GET` and `POST /api/webhooks/whatsapp`. For trying it in fake mode: `GET /api/message-mode`, `POST /api/messages/test`
- `POST /api/bookings/:id/move-up` puts a booking first in its queue, with a reason
- `POST /api/farmers/reset-pin` for a farmer who forgot the PIN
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

For more people to log in as, run `npm run db:dummy-team`. It adds 5 operators and 2 staff who all start with one PIN, prints the list, and gives them that PIN back when you run it again. It works only with a database on this laptop. A real server adds them once if `DUMMY_TEAM=true`, see `DEPLOY.md`.

To fill the pages for a demo, run `npm run db:dummy-records`. It adds 300 made-up records: farmers, bookings, tickets, payments, tool rentals, repairs, diesel and expenses, plus the bills and the schedule that belong to them. Dummy customers have phone numbers from 9000000101 to 9000000199. Running it again adds nothing. `npm run db:dummy-records:remove` takes away only these records, also what was done on them later. No WhatsApp message is ever sent to these numbers. The two commands work only with a database on this laptop. A real server uses `DUMMY_RECORDS`, see `DEPLOY.md`.

`npm test` clears the database in `TEST_DATABASE_URL`, so never point it at the real one.

To put the app on the internet, see `DEPLOY.md` in the main folder. It starts `production.js`, never `db:seed`.

## Use this server on the website

In `client/.env` keep `VITE_USE_MOCK=true` and switch on the parts you want. All other pages keep using demo data. Restart the client after the change.

- `VITE_REAL_LOGIN=true`: login, farmer signup and My bookings (switch on real booking too)
- `VITE_REAL_BOOKING=true`: prices, land units, the rent form and the track page

With both on, the staff Bookings page shows the saved bookings, and staff can confirm or cancel them. Confirming puts a booking at the end of the queue for its machine. The Schedule page then gives it the machines, an operator and a time.

The operator then sees the job on My Jobs, and the finished work goes to the Bills page. Messages shows the WhatsApp chats.

A booking also has `contact_name`, `village` and `note`, which are not in the API contract. They hold what the farmer typed on the form.

`GET /api/free-resources` also takes an optional `booking_id`, which is not in the API contract. When a job is moved, its own old time then counts as free.

## Farmer accounts

Farmers are in `users` with the role `farmer`. Signup can make only this role, and the staff APIs refuse it. Booking without an account still works.

There is no OTP, so an account does not prove whose phone number it is. That is why older bookings never appear just because the number matches:

- A booking made while logged in is saved with the account (`bookings.user_id`).
- One made without login is added with its secret track link, and only if it has the same phone number. A booking number is not enough, because the numbers are easy to guess.

A farmer who forgot the PIN calls the office from the same number, and staff set a new one from the ticket. There is no OTP, so staff must check that the call comes from that number.

## Several things in one booking

`POST /api/public/rent` takes `items`, up to 10 things. Each one becomes its own booking, because each is confirmed, scheduled and billed on its own. They share one ticket, and that is how the server knows they belong together. The ticket closes when the last one is confirmed or cancelled.

- The booking bill (`db/selectSlip.js`) shows the whole request with the expected price. It is only an estimate. The real bill is made after the work, see below. It has the name and address but no phone number, and it opens with the secret link of any booking in the request.
- The full address is saved on the booking as typed. The address of a saved farmer is changed only by staff (`PATCH /api/farmers/:id`), because anyone can type anyone's number on the website.
- Names have 2 to 50 letters without digits, and a mobile number has 10 digits and starts with 6 to 9 (`services/farmerInput.js`). The website has the same limits in `client/src/lib/limits.js`.

## PINs for the team

The owner adds people in Settings with a name, number, role and a first PIN. Instead of typing a PIN each time, the owner can set one common starting PIN. Either way, until someone chooses their own PIN the server refuses everything else. Only hashes are saved, so nobody can look a PIN up. When the owner changes the starting PIN, everyone who still has the old one gets the new one.

## Calls and follow-ups

A ticket is a call, a missed call or a website request. For a missed call the number is enough. If the number is a saved farmer, the ticket is linked to them and shows "Existing".

- The follow-up is 3 days later (`FOLLOW_UP_DAYS` in `services/tickets.js`). `GET /api/follow-ups` gives open tickets due today or earlier, by the date in India, and the bell on the website shows them.
- To see the bell at once, for example in a demo, choose today in "Remind me on" when adding a call. `follow_up_on` in `POST /api/tickets` is not in the API contract.
- `POST /api/public/rent` also makes a ticket. Confirming or cancelling that booking closes it. A booking made from a ticket closes the ticket too.

## Operator's jobs

An operator sees and changes only jobs where they are in the schedule. For any other job the answer is 404. `resources.user_id` says which login belongs to which operator, and `db:seed` fills it for the two demo operators.

- `finish` works out the amount: hours without the stuck time, or acres, times the price. It also saves the real end time on the board, unless the next job already has that time.
- When the farmer agrees, or staff settle a complaint, the job goes on the bill and the booking becomes `billed`.
- Photos and voice notes are saved in the table `files` under a random name, because many hosts wipe the disk. A photo can be up to 5 MB. Only owner, staff and operators can open them.
- Starting a job early also moves its start on the board to that moment.

## Bills and payments

`services/makeBill.js` puts a job on the farmer's bill in the same transaction as the farmer's answer. There is one bill for each farmer and season (`monsoon-2026` is June to October, `winter-2026` is November to May), and `bill_items.booking_id` is unique, so a job is never billed twice. The total and the due amount are added up from the items and payments each time, never saved.

A payment locks the bill first, so payments at the same moment cannot go over the due amount.

A farmer's account shows a bill only when every booking on it is in that account, for the same reason as above: there is no OTP. Anyone with the bill link can open that bill, but it has no phone number.

A payment reminder goes out at most once a day for each bill. After a harvest is billed, staff get a ticket to ask about the straw reaper.

## Small tools

Rent is days × price and the late fee is late days × price. Both go on the farmer's bill when the tool comes back. Damage is cut from the ₹1,000 deposit, and only what is above it goes on the bill. The deposit itself is cash in hand and is not a payment on the bill.

A tool can also be given for 1 to 24 hours, at `services.hour_price`. The first price of ₹60 is an example, and the owner changes it in Settings. A part of a day never costs more than the day price. Late hours are added, but the first 15 minutes are free.

A tool that comes back with "Broken" in its condition stays aside until staff press "Mark repaired" (`/tools/:id/fixed`, not in the API contract). A tool given without a booking has no booking to check, so the farmer's account does not show a bill with such a line.

## Breakdowns and service

`services/breakdown.js` does this in one transaction: save the repair, take the machine's coming jobs off the board, put those bookings back in the queue at their old place, and block the machine until the end of tomorrow. A job that is running stays, so the operator can finish it with the meter reading. Each farmer gets a message, the number in `MECHANIC_PHONE` gets one too, and staff get a follow-up due today for each farmer. "Mark fixed" frees the machine at once.

Service counts engine hours from the first job, for tractors and the harvester. The hours between services in `db/seedParts.js` are examples. Spare parts start at 0 in stock, so fill in the real count.

## Insights, dashboard and settings

- Insights count only work that was really started, not jobs that are still a plan. In 30 days, 240 hours or more is overused and under 60 is idle, and other periods are in proportion.
- The income of a job goes to its drill, harvester or reaper, and to the tractor for rotavator work. Small tools are in the total income but not in the list of machines. Cost is diesel, repairs and expenses. Pending is all unpaid money, also from before the chosen period.
- Adding an operator in Settings also puts them on the schedule board. An operator who still has jobs cannot be deactivated.
- The owner adds machines and small tools in Settings. A new kind of machine, such as a thresher, also becomes a service that farmers can book. A machine that still has jobs cannot be removed.
- Resetting a PIN logs that person out everywhere. Farmers are not in the user list. Staff reset their PIN from a ticket of that number.
- A new price is used for new bookings only.

## WhatsApp

`MESSAGE_MODE=fake` is the normal setting: messages are only saved and shown on the Messages page, and nothing is sent. There staff can also write as a farmer to try the booking chat.

- `services/messages.js` saves a message in the same transaction as the change it is about. With real WhatsApp it waits as `queued`, and `services/whatsapp.js` sends it afterwards. So a WhatsApp problem never breaks a booking.
- `services/bot.js` is the booking chat: "Hi", machine, field (or name, village and land for a new number), date, estimate, yes. The booking is a request that staff confirm. After two answers it does not understand, and for any other question or a voice note, staff get a ticket due today.
- The texts are in `services/messageTemplates.js`. They differ a little from the first design, because Meta does not allow a parameter at the start or end of a text.

To switch on real WhatsApp:

1. In Meta's App Dashboard, add WhatsApp and get a permanent token, the phone number id and the app secret.
2. Create the templates from `services/messageTemplates.js` in WhatsApp Manager: same names, language Hindi (`hi`), named parameters such as `{{name}}`. Wait until Meta approves them.
3. In `.env` set `MESSAGE_MODE=whatsapp`, `PUBLIC_URL` and all `WHATSAPP_` values. `WHATSAPP_API_VERSION` is the newest version in Meta's Graph API changelog, for example `v26.0`. `WHATSAPP_VERIFY_TOKEN` is any secret text you choose. The server does not start if one is missing.
4. The website needs a public https address. In the Dashboard set the webhook to `https://YOUR-ADDRESS/api/webhooks/whatsapp` with the same verify token, and subscribe to `messages`.

This code was tested only against a stand-in for Meta, not with a real token.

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
