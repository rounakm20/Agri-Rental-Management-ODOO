# Dharti Agri Rentals

A website that manages a farm machinery rental business, from the farmer's first call to the last payment.

Dharti rents tractors, seed drills, harvesters and small tools to about 1,200 farmers near Indore. Today everything runs on phone calls, a diary and a khata. Bookings get lost, bills are argued over, and the owner cannot see which machine makes money.

> **Status:** this is the plan. The code is not built yet.

## How it works

```mermaid
flowchart LR
    A[Farmer calls] --> B[Ticket] --> C[Booking] --> D[Machine scheduled] --> E[Job done] --> F[Bill] --> G[Paid]
```

It is one website that works on both laptop and phone. There is no separate app.

To put it on the internet, see [DEPLOY.md](DEPLOY.md).

## Main features

1. **CRM tickets:** every call or message is saved with name, number and follow-up date.
2. **Existing customer check:** type the number, and the farmer's details appear.
3. **Booking and schedule:** see which machine and operator is free.
4. **No double booking:** one machine can never go to two farmers at the same time.
5. **Operator job page:** start and end meter, acres, photo, stuck time and diesel.
6. **Automatic bill:** made from the job details after the farmer confirms them.
7. **Tools:** give out, take back, late fee and deposit.
8. **Breakdown and service:** tell the mechanic and waiting farmers, and show when service is due.
9. **Equipment insights:** which machine is overused, which is idle, and how many days each was used.
10. **Owner dashboard:** income, costs and pending payments by village.
11. **Hindi messages** to farmers.

## Tech stack

| Part | We use | Why |
|---|---|---|
| Frontend | React + Vite | Fast and popular |
| Design | Tailwind CSS | Quick mobile-friendly pages |
| Charts | Recharts | For the dashboard |
| Backend | Node.js + Express | JavaScript on both sides |
| Database | **PostgreSQL** | Best fit for bookings and money |
| Login | Phone number + PIN | Easy for operators |
| Photos | In the database | They survive a restart of the host |
| Messages | Fake WhatsApp screen first, real WhatsApp later | The demo works without internet |

**Why PostgreSQL and not MongoDB?** Farmers, bookings, jobs, bills and payments are all connected, which suits tables. PostgreSQL also has row locking, and a built-in rule that stops overlapping bookings.

## Project structure

### System structure

```mermaid
flowchart TB
    U1["Owner<br/>laptop, phone"] --> C
    U2["Staff<br/>laptop"] --> C
    U3["Operator<br/>phone"] --> C
    U4["Farmer<br/>private link"] --> C
    C["FRONTEND<br/>React website"] -->|API call| S
    subgraph S["BACKEND: Node + Express"]
        S1["Login check"] --> S2["Role check"] --> S3["Do the work"]
    end
    S3 --> D1[("PostgreSQL<br/>all data")]
    S3 --> D2[("PostgreSQL<br/>photos")]
    S3 --> D3["Hindi message<br/>fake or real WhatsApp"]

    classDef user fill:#fff3e0,stroke:#ef6c00,color:#222
    classDef front fill:#e3f2fd,stroke:#1565c0,color:#222
    classDef back fill:#e8f5e9,stroke:#2e7d32,color:#222
    classDef store fill:#f3e5f5,stroke:#6a1b9a,color:#222
    class U1,U2,U3,U4 user
    class C front
    class S1,S2,S3 back
    class D1,D2,D3 store
```

The farmer's link skips the login. It uses a long secret code that opens only that farmer's bill.

### Page structure

```mermaid
flowchart LR
    L["Login"] --> R{"Role?"}
    R --> O["Owner"]
    R --> S["Staff"]
    R --> P["Operator"]
    O --> O1["Dashboard"]
    O --> O2["Users, prices, land units"]
    O --> O3["All staff pages"]
    S --> S1["Tickets"]
    S --> S2["Bookings"]
    S --> S3["Schedule"]
    S --> S4["Tools and payments"]
    S --> S5["Equipment insights"]
    P --> P1["My jobs today"]
    P1 --> P2["Job form"]

    classDef owner fill:#f3e5f5,stroke:#6a1b9a,color:#222
    classDef staff fill:#e3f2fd,stroke:#1565c0,color:#222
    classDef oper fill:#e8f5e9,stroke:#2e7d32,color:#222
    class O,O1,O2,O3 owner
    class S,S1,S2,S3,S4,S5 staff
    class P,P1,P2 oper
```

### Database structure

These are the main tables. The full list is under [Tables](#tables).

```mermaid
erDiagram
    farmers |o--o{ tickets : "calls"
    farmers ||--o{ fields : "owns"
    land_units ||--o{ fields : "measures"
    fields ||--o{ bookings : "is booked for"
    services ||--o{ bookings : "sets price"
    bookings |o--o{ schedule : "reserves"
    resources ||--o{ schedule : "is busy in"
    bookings ||--o| job_details : "is done as"
    bookings ||--o| bill_items : "is charged in"
    bills ||--|{ bill_items : "contains"
    bills ||--o{ payments : "receives"
    farmers ||--o{ bills : "pays"

    farmers {
        int id PK
        text name
        text phone UK
        text village
    }
    tickets {
        int id PK
        text name
        text phone
        int farmer_id FK
        date follow_up_on
        text status
    }
    fields {
        int id PK
        int farmer_id FK
        text district FK
        text unit FK
        numeric amount
        numeric acres
    }
    land_units {
        text district PK
        text unit PK
        numeric acres_per_unit
    }
    services {
        int id PK
        text name
        numeric price
        text price_per
    }
    bookings {
        int id PK
        int field_id FK
        int service_id FK
        date wanted_on
        numeric price
        text status
    }
    resources {
        int id PK
        text name
        text type
    }
    schedule {
        int id PK
        int resource_id FK
        int booking_id FK
        timestamptz starts_at
        timestamptz ends_at
    }
    job_details {
        int booking_id PK
        numeric start_meter
        numeric end_meter
        numeric acres
        numeric stuck_hours
        text photo
        boolean farmer_confirmed
    }
    bills {
        int id PK
        int farmer_id FK
        text season
    }
    bill_items {
        int id PK
        int bill_id FK
        int booking_id FK
        numeric amount
    }
    payments {
        int id PK
        int bill_id FK
        numeric amount
        text method
        date paid_on
    }
```

### Folder structure

```text
dharti-agri-rentals/
│
├── client/                        # FRONTEND: React + Vite
│   ├── index.html
│   ├── package.json
│   └── src/
│       ├── main.jsx               # app starts here
│       ├── App.jsx                # all page links, by role
│       ├── api.js                 # every backend call
│       ├── components/            # used on many pages
│       │   ├── Layout.jsx         # menu and header
│       │   ├── ProtectedRoute.jsx # hides pages by role
│       │   ├── CustomerBadge.jsx  # Existing / New customer
│       │   └── FakeWhatsApp.jsx   # Hindi message screen
│       └── pages/
│           ├── Login.jsx
│           ├── staff/
│           │   ├── Tickets.jsx
│           │   ├── Bookings.jsx
│           │   ├── Schedule.jsx
│           │   ├── Tools.jsx
│           │   ├── Payments.jsx
│           │   └── Insights.jsx
│           ├── operator/
│           │   ├── MyJobs.jsx
│           │   └── JobForm.jsx
│           ├── owner/
│           │   ├── Dashboard.jsx
│           │   └── Settings.jsx   # users, prices, land units
│           └── farmer/
│               └── Bill.jsx       # opens from the private link
│
├── server/                        # BACKEND: Node + Express
│   ├── package.json
│   ├── index.js                   # server starts here
│   ├── middleware/
│   │   ├── auth.js                # is the user logged in?
│   │   ├── allow.js               # is this role allowed?
│   │   └── upload.js              # job photos
│   ├── routes/                    # one file per feature
│   │   ├── auth.js
│   │   ├── tickets.js
│   │   ├── farmers.js
│   │   ├── bookings.js
│   │   ├── jobs.js                # schedule and job details
│   │   ├── bills.js               # bills and payments
│   │   ├── tools.js
│   │   ├── repairs.js
│   │   ├── insights.js
│   │   └── dashboard.js
│   ├── services/                  # important logic, kept separate
│   │   ├── bookMachines.js        # row-level locking
│   │   ├── makeBill.js            # hours or acres × price
│   │   └── sendMessage.js         # fake or real WhatsApp
│   └── db/
│       ├── connection.js
│       ├── tables.sql             # creates all tables
│       └── sample-data.sql        # demo farmers and machines
│
├── .env.example                   # sample settings
├── .gitignore
└── README.md
```

**Where does new code go?** For a new feature, add one page in `client/src/pages`, one file in `server/routes`, and its table in `server/db/tables.sql`.

## 1. Who can do what (role-based access)

| Work | Owner | Staff | Operator |
|---|:-:|:-:|:-:|
| Tickets, farmers, bookings | ✅ | ✅ | ❌ |
| Schedule machines | ✅ | ✅ | ❌ |
| Tools and payments | ✅ | ✅ | ❌ |
| Fill job details | ✅ | ❌ | Only own jobs |
| Equipment insights | ✅ | ✅ | ❌ |
| Income dashboard | ✅ | ❌ | ❌ |
| Users, prices, land units | ✅ | ❌ | ❌ |

Farmers and the mechanic do not need a login. They get messages, and farmers get a private link to their bill.

The frontend hides pages a user cannot open. **The backend also checks the role on every request**, so nobody can get around it by calling the API directly.

```js
export const allow = (...roles) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Please log in' });
  if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'Not allowed' });
  next();
};

// router.get('/dashboard', allow('owner'), getDashboard);
// router.post('/jobs', allow('owner', 'staff'), createJob);
```

`req.user` comes from the login session, never from what the browser sends. For operators, the query also checks that the job is theirs.

## 2. Two people booking the same machine (row-level locking)

Two staff members press Save for Tractor 3 at the same moment:

1. The first request **locks** the Tractor 3 row.
2. The second request waits.
3. The first one saves and unlocks.
4. The second one checks again, sees the tractor is taken, and shows "Already booked".

```js
export async function bookMachines(pool, { bookingId, resourceIds, start, end }) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');

    // Lock the booking, then the machines and operator
    const booking = await db.query(
      'SELECT status FROM bookings WHERE id = $1 FOR UPDATE', [bookingId]);
    if (booking.rows[0]?.status !== 'confirmed') throw new Error('Booking is not open');
    await db.query(
      'SELECT id FROM resources WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE', [resourceIds]);

    // Is any of them busy? Keep 1 hour free for driving between villages
    const busy = await db.query(
      `SELECT 1 FROM schedule
       WHERE resource_id = ANY($1::int[])
         AND starts_at < $3::timestamptz + interval '1 hour'
         AND ends_at   > $2::timestamptz - interval '1 hour'`,
      [resourceIds, start, end]);
    if (busy.rowCount > 0) throw new Error('Already booked');

    // Save
    await db.query(
      `INSERT INTO schedule (resource_id, booking_id, starts_at, ends_at)
       SELECT unnest($1::int[]), $2, $3, $4`, [resourceIds, bookingId, start, end]);
    await db.query("UPDATE bookings SET status = 'scheduled' WHERE id = $1", [bookingId]);
    await db.query('COMMIT');
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  } finally {
    db.release();
  }
}
```

A seed drill job books three things together: the drill, a tractor and an operator. If one is busy, nothing is saved.

Machines and operators are in one table, so the same code works for both. The `no_overlap` rule below is a backup inside the database, in case some code forgets to lock.

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE resources (
  id   serial PRIMARY KEY,
  name text NOT NULL,          -- 'Tractor 3', 'Seed Drill 1', 'Suresh'
  type text NOT NULL           -- tractor, seed_drill, harvester, operator ...
);

CREATE TABLE bookings (
  id     serial PRIMARY KEY,
  status text NOT NULL DEFAULT 'confirmed'   -- plus farmer, field, service, date, price
);

CREATE TABLE schedule (
  id          serial PRIMARY KEY,
  resource_id int NOT NULL REFERENCES resources,
  booking_id  int REFERENCES bookings,       -- empty for leave or repair
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz NOT NULL CHECK (ends_at > starts_at),
  CONSTRAINT no_overlap
    EXCLUDE USING gist (resource_id WITH =, tstzrange(starts_at, ends_at) WITH &&)
);
```

## 3. CRM tickets and existing customers

```sql
CREATE TABLE farmers (
  id      serial PRIMARY KEY,
  name    text NOT NULL,
  phone   text NOT NULL UNIQUE,
  village text NOT NULL
);

CREATE TABLE tickets (
  id           serial PRIMARY KEY,
  name         text,                         -- can be empty for a missed call
  phone        text NOT NULL,
  farmer_id    int REFERENCES farmers,       -- filled = existing customer
  reason       text NOT NULL,                -- booking, payment, complaint
  note         text,
  follow_up_on date,
  status       text NOT NULL DEFAULT 'open'  -- open, follow_up, closed
);
```

- Staff type the phone number.
- **Number found:** show an **Existing customer** badge with name, village, saved fields and pending payment.
- **Number not found:** show **New customer**, and staff enter the name.
- Today's follow-ups and missed ones stay on top of the list.

Save every number as 10 digits, without `+91` or `0` in front. Otherwise the same farmer can look new.

## 4. Land measurement lookup table

Farmers say bigha, acre or hectare, and one bigha is a different size in each district. So we keep the sizes in a table and always save the field in acres.

```sql
CREATE TABLE land_units (
  district       text NOT NULL,
  unit           text NOT NULL,
  acres_per_unit numeric NOT NULL CHECK (acres_per_unit > 0),
  PRIMARY KEY (district, unit)
);
```

| District | Unit | Acres per unit |
|---|---|---|
| District A | bigha | 0.25 |
| District B | bigha | 0.40 |
| District A | hectare | 2.471 |

`acres = amount × acres_per_unit`. So 12 bigha is 3 acres in District A, but 4.8 acres in District B.

The bigha sizes here are examples. The owner enters the real ones. We also save what the farmer said ("12 bigha"), so there is no argument later.

## 5. Equipment insights

For each machine, show the days and hours it was used in the last 30 days:

```sql
CREATE VIEW equipment_insights AS
SELECT r.id, r.name,
       count(DISTINCT (s.starts_at AT TIME ZONE 'Asia/Kolkata')::date) AS days_used,
       coalesce(round(sum(extract(epoch FROM s.ends_at - s.starts_at)) / 3600, 1), 0) AS hours_used
FROM resources r
LEFT JOIN schedule s
  ON s.resource_id = r.id
 AND s.booking_id IS NOT NULL
 AND s.ends_at <= now()
 AND s.starts_at > now() - interval '30 days'
WHERE r.type <> 'operator'
GROUP BY r.id;
```

| Machine | Days used | Hours | Result |
|---|---|---|---|
| Tractor 3 | 27 of 30 | 255 | 🔴 Overused |
| Tractor 5 | 14 of 30 | 120 | 🟢 Normal |
| Straw Reaper 2 | 3 of 30 | 24 | 🟡 Idle |

- **Overused:** 240 hours or more in 30 days (8 hours every day).
- **Idle:** less than 60 hours in 30 days.

The owner can change these limits. When a job ends, save its real end time so the hours are correct. When two machines are free, suggest the less used one.

## Tables

| Group | Tables |
|---|---|
| People | `users`, `farmers`, `fields`, `tickets` |
| Lookup | `land_units`, `services` (prices) |
| Work | `resources`, `bookings`, `schedule`, `job_details`, `diesel` |
| Money | `bills`, `bill_items`, `payments`, `expenses` |
| Tools and repair | `tools`, `tool_rentals`, `repairs`, `spare_parts` |

## Simple rules

- **Queue:** first come, first served. Moving someone ahead needs a written reason.
- **Tractor + Rotavator:** ₹1,000 per hour, from the meter readings. Stuck time is not charged to the farmer.
- **Seed Drill:** ₹900 per acre. **Harvester:** ₹2,000 per acre.
- **Tools:** ₹300 per day, with a ₹1,000 deposit. Late days are charged on the bill, and damage is cut from the deposit.
- **Groups:** can have their own agreed price.
- **Payments:** cash or UPI, and part payment is allowed. Reminders go until the bill is paid.
- **GST:** none on machine hire for farming.
- **After every harvest:** a straw reaper ticket is created, so farmers do not burn stubble.

Some of these are our choice, because the problem statement does not say: who pays for stuck time, the 1 hour driving gap, and the overused and idle limits.

## Hindi messages

| When | Message |
|---|---|
| Booking confirmed | नमस्ते रमेश जी, आपकी सीड ड्रिल की बुकिंग पक्की है। |
| Machine scheduled | आपकी मशीन 18 जून, सुबह 8 बजे आएगी। |
| Breakdown | मशीन खराब होने के कारण देरी है। नया समय जल्द बताएंगे। |
| Payment pending | आपका ₹1,200 बकाया है। कृपया भुगतान करें। |

First we show these on a fake WhatsApp screen in the website. If time is left, we connect Meta's WhatsApp Cloud API. Its free test number can message [up to 5 chosen numbers](https://developers.facebook.com/docs/whatsapp/cloud-api/get-started/).

## Main APIs

| API | Use | Who |
|---|---|---|
| `POST /api/login` | Login | Everyone |
| `GET /api/farmers?phone=` | Check existing customer | Owner, staff |
| `GET, POST /api/tickets` | CRM tickets | Owner, staff |
| `GET, POST /api/bookings` | Bookings | Owner, staff |
| `GET, POST /api/jobs` | Schedule a machine | Owner, staff |
| `GET /api/my-jobs` | Today's jobs | Operator |
| `POST /api/jobs/:id/finish` | Save job details | Owner, own operator |
| `POST /api/bills/:id/payments` | Add payment | Owner, staff |
| `POST /api/tool-rentals` | Give out a tool | Owner, staff |
| `GET /api/insights` | Equipment insights | Owner, staff |
| `GET /api/dashboard` | Income and dues | Owner |

## Build order

1. Database, login and roles
2. Tickets, existing customer check and land units
3. Booking and schedule with row locking
4. Operator job page and automatic bill
5. Insights and dashboard
6. Tools, breakdown and service
7. Real WhatsApp, if time is left

Steps 1 to 5 are enough for a good demo.

## Demo

1. A farmer calls. Type the number, and **Existing customer** appears.
2. Book his 12 bigha field. It is saved as 3 acres, and the Hindi message shows.
3. Two windows book the same tractor together. **Only one is saved.**
4. The operator finishes the job on a phone, and the ₹2,700 bill is ready (3 acres × ₹900).
5. The operator tries to open the dashboard, and the server says **Not allowed**.
6. The owner sees income, dues, and which machines are overused or idle.
