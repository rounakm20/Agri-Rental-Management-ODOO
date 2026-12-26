# Dharti Agri Rentals — Frontend (`client/`)

React + Vite + Tailwind CSS 4 frontend for Dharti Agri Rentals.

## Run with fake data (default)

```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173`.

Fake data is enabled via `.env`:

```env
VITE_USE_MOCK=true
```

### Demo logins (mock mode)

| Role | Phone | PIN | Lands on |
|---|---|---|---|
| Owner | `9000000001` | `1111` | `/app/dashboard` |
| Staff | `9000000002` | `2222` | `/app/tickets` |
| Operator | `9000000003` | `3333` | `/app/my-jobs` |

### Demo public links (mock mode)

- Landing page: `/`
- Public booking form: `/rent`
- Track booking: `/track/demo-track-1`
- Public bill: `/bill/demo-bill-1`

Mock changes are stored in browser `localStorage` under `dharti_mock_state_v1`. Clear that key to reset demo data.

## Switch off fake data (connect to backend)

1. Start the backend server at `http://localhost:4000`.
2. Edit `client/.env`:

```env
VITE_USE_MOCK=false
```

3. Restart `npm run dev`. Vite proxies `/api` and `/uploads` to `http://localhost:4000`.

## Build

```bash
npm run build        # the real website, needs the backend
npm run build:demo   # with the demo data from .env
npm run preview
```

## Design

- Colours: Buttermilk `#FFF2BA` (`butter`) and Midnight Blue `#0F3C65` (`brand`). All colours are set once in `src/index.css`. No gradients.
- Fonts: Rozha One for big headings (`font-display`) and Mukta for everything else. Both cover Hindi and English and ship with the app, so no internet is needed.
- Machine drawings are SVG code in `src/modules/public/MachineArt.jsx`.
- Landing page words are in `src/modules/public/landingText.js`; other public pages use `text.js`.
- Business phone, area and hours are in `src/lib/config.js`.

## Module structure

- `src/lib/` — `api.js`, `useApi.js`, `auth.jsx`, `format.js`, `config.js`
- `src/components/` — shared UI blocks (`Page`, `Card`, `Button`, `Input`, `Select`, `TextArea`, `Table`, `Status`, `Panel`, `Tabs`, `Stat`, `Empty`, `ErrorBox`, `Loading`, `Toast`, `Layout`)
- `src/mocks/` — fake backend handlers, one file per module
- `src/modules/` — one folder per feature; each exports `{ nav, routes }` from `index.jsx`
  - Part 1: `public`, `operator`, `settings`
  - Part 2 placeholders: `dashboard`, `crm`, `bookings`, `schedule`, `tools`, `billing`, `repairs`, `insights`
