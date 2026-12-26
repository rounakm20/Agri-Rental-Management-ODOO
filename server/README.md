# Dharti Agri Rentals: server

Only login is built so far: `POST /api/login`, `GET /api/me`, `POST /api/logout`.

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

`db:setup` creates the database and tables. `db:seed` adds the demo logins. Both are safe to run again.

`npm test` clears the database in `TEST_DATABASE_URL`, so never point it at the real one.

## Use this login on the website

In `client/.env` set `VITE_REAL_LOGIN=true` and keep `VITE_USE_MOCK=true`. Login then uses this server, and all other pages keep using demo data. Restart the client after the change.
