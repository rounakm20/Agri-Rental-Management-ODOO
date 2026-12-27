# Put Dharti on the internet with Render

Render runs everything: one web service (the website and the API at one address) and one PostgreSQL database. `render.yaml` in this folder tells Render what to make, so there is little to fill in.

## First time

1. The code must be on the `main` branch on GitHub.
2. Make an account on [render.com](https://dashboard.render.com) and connect your GitHub account.
3. Choose **New > Blueprint** and pick this repository. Render reads `render.yaml`.
4. Fill in the three values it asks for:
   - `OWNER_NAME`: your name
   - `OWNER_PHONE`: your 10-digit number
   - `OWNER_PIN`: 6 digits that are hard to guess. Not `123456` or a part of your number. The server refuses easy ones.
5. Press **Deploy Blueprint** and wait until the service `dharti` is **Live**. Its address is at the top of its page, for example `https://dharti-xxxx.onrender.com`.
6. Open that address, log in with your number and PIN, and open **Settings**. Press **Add people** and enter the name, number, role and a first PIN of each staff member and operator, as many as you need. Each one logs in with that and then chooses their own PIN. There is only one owner.
7. In the service, open **Environment** and delete `OWNER_PIN`. It is not needed any more.

### Check the visitor address once

Open `https://YOUR-ADDRESS/api/health`. The `ip` there must be your own internet address, the same as on a "what is my IP" website. If it is not, change `TRUST_PROXY` in `render.yaml` (it was `3` on Render in December 2026), push it and check again. When it is wrong, all visitors count as one person, and after 5 bookings in 10 minutes everyone has to wait.

## Later changes

A push to `main` puts the new version online by itself. Every start runs `server/production.js`: it adds missing tables, keeps all saved data, and stops with a clear message in **Logs** if a setting is missing.

Prices, land units, machines, tools and spare parts are added only the first time. The demo logins with a known owner PIN are never added, and the server does not start on a database that has them. The owner changes machine names and adds machines and tools in **Settings > Machines**.

## What the free plan means

- After 15 minutes without visitors the service sleeps. The next visit takes about a minute.
- **The free database stops 30 days after it was made.** You then have 14 days to move to a paid plan before it is deleted. Render makes no backups of a free database.
- The database holds 1 GB, with the job photos and voice notes in it.

For real use, choose a paid plan for both in the Render dashboard, and change `plan` in `render.yaml` to the same plan. Prices are on [render.com/pricing](https://render.com/pricing).

## Backup

Do this every week, and always before day 30. You need PostgreSQL 18 on your laptop. In Render open the database, **Connect > External**, and copy the **External Database URL**. It has the password in it, so never share it. In PowerShell:

```powershell
$url = Read-Host "External Database URL"
```

```powershell
& "C:\Program Files\PostgreSQL\18\bin\pg_dump.exe" --format=custom --no-owner --no-acl --file "$HOME\dharti-backup.dump" $url
```

The backup has customer names and phone numbers. Keep it out of Git and shared folders.

To put a backup into a new database, set `$url` to the new External Database URL. **This replaces everything in that database.**

```powershell
& "C:\Program Files\PostgreSQL\18\bin\pg_restore.exe" --clean --if-exists --no-owner --no-acl --single-transaction --dbname $url "$HOME\dharti-backup.dump"
```

Then restart the web service. Render allows one free database at a time, so check that the backup file is there before you delete the old one.

## Real WhatsApp

ngrok is not needed, because this address is public. First do steps 1 and 2 of "WhatsApp" in `server/README.md`. Then:

1. In the service open **Environment** and add `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_VERSION`, `WHATSAPP_APP_SECRET` and `WHATSAPP_VERIFY_TOKEN`.
2. Change `MESSAGE_MODE` to `whatsapp` in `render.yaml` and push it. The server does not start if one of the five values is missing.
3. In Meta set the webhook to `https://YOUR-ADDRESS/api/webhooks/whatsapp` with the same verify token, and subscribe to `messages`.

A sleeping free service answers the first "Hi" late, after it wakes up.

## Another host

Any host with Node.js 22 and PostgreSQL works. Build with `npm run build`, start with `npm start`, both in this folder, behind https.

| Setting | Value |
|---|---|
| `DATABASE_URL` | address of the PostgreSQL database |
| `SESSION_SECRET` | random text, 32 characters or more |
| `OWNER_NAME`, `OWNER_PHONE`, `OWNER_PIN` | only for the first start |
| `PUBLIC_URL` | the public address, used in links to farmers. Render sets its own. |
| `TRUST_PROXY` | how many proxies are in front, normally `1` |
| `PORT` | most hosts set it |
| `MESSAGE_MODE` | `fake` or `whatsapp` |
| `LOGIN_LOCK` | `off` removes the 15-minute lock after wrong logins. Anything else, or nothing, keeps it on. See below. |
| `DUMMY_TEAM` | `true` adds 7 made-up people once, for a demo. See below. |
| `DUMMY_RECORDS` | `add` or `remove`, for 300 made-up records. See below. |

## The login lock

Normally 5 wrong logins lock a phone number for 15 minutes, and 30 lock an internet address. `render.yaml` has this switched off for the demo. While it is off, a program can try PINs without a break, and a 4-digit PIN has only 10,000 possibilities. After the demo set `LOGIN_LOCK` to `on` in `render.yaml` and push. The locks for signup, booking and changing a PIN always stay on.

## The dummy team

`render.yaml` has `DUMMY_TEAM` switched on. The next start adds the 5 operators and 2 staff of `server/db/seedDummyTeam.js`. Their numbers and first PIN are public on GitHub, so until someone chooses a new PIN, anybody can log in as them and see customer names, numbers and bills. After the demo, press **Deactivate** for each one in **Settings > Users** and take `DUMMY_TEAM` out of `render.yaml`. They are added only once, so they do not come back.

## The dummy records

`DUMMY_RECORDS` is `add` in `render.yaml`. The next start adds 300 made-up farmers, bookings, tickets, payments and more, only once and only with `MESSAGE_MODE=fake`. Their customers have phone numbers from 9000000101 to 9000000199, and WhatsApp never sends anything to these numbers. To take them away after the demo, change the value to `remove` and push. Real customers, bookings and logins stay.
