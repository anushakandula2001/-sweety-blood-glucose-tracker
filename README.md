# Sweety – Blood Glucose Tracker

**Every test strip teaches you something.** Sweety lets people with diabetes record up to four blood glucose readings a
day, learn from each one, and see daily, month-to-date and previous-month reports. Each account sees only its own data.

- **Today:** the day drawn against your target range, with four places to fill from your own daily plan
- **A lesson after each reading:** the change since before the meal, or how it compares with what is usual for you
- **Experiments:** "What does rice do to me?" or "Does a walk help?", answered with checks before and after a few meals
- **Doctor and family:** a summary with your questions, shared by a private link that expires and can be revoked
- **Easy to use:** works offline and from the home screen, voice entry, larger text, results read aloud, medicine ticks
- **History:** a calendar and a filterable list
- **Insights:** 7 to 90 days compared with the period before, averages by moment, patterns, habits, estimated A1C, streak
- **Reports:** daily, month to date, previous month or custom range; print or export as CSV
- **Settings:** personal target range, mg/dL or mmol/L, calendar reminders, light (default) or dark theme

**Stack:** React 19 + Vite · Node.js + Express 5 · PostgreSQL · Vitest, Supertest, Testing Library, Playwright

## Run it

### With Docker

```sh
docker compose up --build
```

Open <http://localhost:4000>.

### Without Docker

You need Node.js 22.12 or newer and a running PostgreSQL server (13 or newer).

1. Create the databases (on Linux: `sudo -u postgres psql`; on Windows: "SQL Shell (psql)"):

   ```sql
   CREATE ROLE sweety LOGIN PASSWORD 'sweety';
   CREATE DATABASE sweety OWNER sweety;
   CREATE DATABASE sweety_test OWNER sweety;  -- only for the tests
   ```

2. Install, configure and start:

   ```sh
   npm run setup
   cp backend/.env.example backend/.env   # edit it if your database differs
   npm run dev
   ```

Open <http://localhost:5173>. The server creates and updates its tables when it starts.

Use one system for both installing and running: `node_modules` installed in WSL does not work from
Windows, or the other way round.

| Command | What it does |
|---|---|
| `npm run dev` | API on :4000 and web app on :5173, both reloading on changes. If the project is on a Windows drive (`/mnt/c`) and runs in WSL, restart it after backend changes |
| `npm run build` then `npm start` | Production build; one server provides the API and the web app on :4000 |
| `npm run seed:demo` | Creates (or resets) a demo account with about three months of invented readings |
| `npm run lint` | ESLint |
| `npm test` | Backend and frontend tests |
| `npm run test:e2e` | Builds the app and tests it in a real browser (first run `npx playwright install chromium`) |
| `npm run migrate` | Applies database migrations without starting the server |

The backend and browser tests need `TEST_DATABASE_URL`. The backend tests **erase** that database, so they
refuse to run unless its name ends in `_test`.

## Rules the app follows

- **Readings** are whole numbers from 20 to 600 mg/dL, with a date, a time, when they were taken (fasting, before
  or after a meal, bedtime, other) and optional notes. They are always stored in mg/dL; patients who choose mmol/L
  see and type that instead (1 mmol/L = 18.018 mg/dL).
- **Four per day.** Enforced by a database constraint, so simultaneous requests cannot get past it. It also
  applies when a reading is moved to another day.
- **A "day" is the patient's own day.** Each account has a time zone, taken from the browser at registration
  and changeable under Account. A reading is stored with the date and time on the patient's clock, so it never
  moves to another day. Readings in the future are refused (with 5 minutes' tolerance for clock differences).
- **Reports**

  | Report | Covers |
  |---|---|
  | Daily | One day; today by default |
  | Month to date | The 1st of the month up to and including a date; today by default |
  | Previous month | The whole calendar month before the current one |
  | Custom range | Any period of up to a year |

  Each gives the count, lowest, highest and average. The average counts every reading equally (it is not an
  average of daily averages) and is rounded to one decimal. A period without readings shows no figures
  rather than zeros.
- **Low / in range / high** follows each patient's own target range. It starts at 70 to 180 mg/dL, the general adult
  range, and both ends count as in range.
- **Daily plan:** up to four usual check times. A reading completes the planned check of the same kind, or else one
  within 90 minutes.
- **Very low or very high** readings (below 54 or above 250 mg/dL) show safety information after saving. It also says to
  keep checking with the meter when the day's four places are used.
- **Lessons** need a check before the same meal (30 minutes to 4 hours earlier), or 5 readings from the same moment of
  the day in the last 30 days. Until then Sweety says how many are missing.
- **Experiments:** a try is two ordinary readings, 1 to 4 hours apart (2 hours is suggested), and both count towards the
  daily four. A try does not start below 70 or above 250 mg/dL. An answer needs 2 complete tries of each condition. Two
  conditions are called different only if the averages are at least 20 mg/dL apart and the results do not overlap.
- **Habits** compare readings with and without a mark such as "Was active", within the same moment of the day, with at
  least 4 of each and 20 mg/dL between them.
- **Medicines** are names and ticks only. Sweety never stores or suggests doses.
- **Offline:** new readings wait on the device and are sent when the server answers again. Each carries its own id, so
  none is stored twice. One that the server refuses, for example because the day is full, stays visible until the
  patient changes or removes it. Editing, reports and experiments need a connection.
- **Estimated A1C** is `(average + 46.7) / 28.7` over the last 90 days, shown only with at least 30 readings on 14
  different days. It can differ from a lab test.
- **Patterns** only appear when several readings support them (see `backend/src/services/insights.js`). They describe
  and never advise.

Sweety keeps records and is not medical advice.

## How it is built

```
backend/
  migrations/        SQL files, applied in name order
  src/
    app.js           Puts the Express app together
    routes/          HTTP: parse the request, call a service, send the result
    services/        Business rules and SQL
    middleware/      CSRF check, rate limits, validation, error format
    lib/             Dates, password hashing, schemas
  tests/             Unit tests, and API tests against a real PostgreSQL
frontend/src/
  pages/  components/  hooks/  context/  lib/
e2e/                 Browser tests of the whole app, desktop and mobile
```

**Look and feel:** colours, sizes and fonts are variables at the top of `frontend/src/styles/base.css`. Controls grow on touch
screens. Each status has its own shape and label besides its colour, and the body font has plain zeros on purpose: with
slashed ones, 180 can look like 188. The font is Inter. The logo, two halves forming a drop with an S between them, is drawn in `components/Brand.jsx` and `public/favicon.svg`; the PNG icons
in `public/` are made from it. The same drop, four times over, shows how many of the day's readings are recorded (`components/DayDrops.jsx`).

**Database:** `sessions`, `readings`, `experiments` (with `trials`), `medications` (with `medication_ticks`), `questions` and
`share_links` all belong to a user and are deleted along with the user. Within `readings`,
`slot` (1–4) with `UNIQUE (user_id, reading_date, slot)` is what limits a day to four.

### API

JSON under `/api`. Writes need the header `X-Requested-With: sweety`. Errors look like
`{ "error": { "code", "message", "fields"? } }`.

| Method and path | Purpose |
|---|---|
| `POST /auth/register` · `POST /auth/login` · `POST /auth/logout` · `GET /auth/me` | Account access |
| `PUT /account/profile` · `PUT /account/preferences` · `PUT /account/password` · `DELETE /account` | Account settings |
| `GET /readings?from&to&context&status&page&pageSize` · `POST /readings` | List (newest first), add |
| `GET /readings/export?from&to` | CSV file |
| `GET` · `PUT` · `DELETE /readings/:id` | One reading |
| `GET /reports/daily` · `/reports/month-to-date` · `/reports/previous-month` | Reports; optional `?date=YYYY-MM-DD` |
| `GET /reports/range?from&to` | Report for any period of up to a year |
| `GET /insights?days=7\|14\|30\|90` | Trends, averages by moment, patterns, streak |
| `GET /readings/:id/lesson` | What a reading shows. Saving a reading returns it too |
| `GET` · `POST /experiments` · `PATCH` · `DELETE /experiments/:id` · `GET /experiments/next` | Experiments, and the most useful next check |
| `POST /experiments/:id/trials` · `PUT …/trials/:trialId/after` · `DELETE …/trials/:trialId` | First check, second check, cancel |
| `GET` · `POST /medications` · `DELETE /medications/:id` · `PUT /medications/:id/ticks/:date` | Medicines |
| `GET /visit?days=14\|30\|90` · `GET` · `POST /visit/questions` · `DELETE /visit/questions/:id` | Doctor's summary |
| `GET` · `POST /visit/links` · `DELETE /visit/links/:id` | Sharing links |
| `POST /shared` | Opens a shared link; needs no login |
| `GET /health` | Health check, including the database |

### Security

- Passwords are hashed with scrypt. Login gives the same answer, in similar time, for a wrong password and an
  unknown email.
- Sessions are random tokens in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` in production). The database keeps
  only a hash of each. Logging out, or changing the password, ends sessions on the server.
- Every reading query filters by the logged-in user; someone else's reading answers 404.
- A sharing link holds a 192-bit random token after the `#`, which browsers do not send to servers. The database keeps only
  its hash. Links are read-only and expire. A doctor sees one fixed period, and notes only if the patient agrees; family
  sees the last 7 days without notes, medicines, questions or experiments.
- For offline use, the browser keeps the profile, today's readings and unsent readings on the device. Logging out removes
  them. The service worker stores only the app itself, never API responses.
- Voice entry uses the browser's own speech recognition, and some browsers send the sound to their maker.
- All SQL is parameterised, all input is validated on the server, and unknown fields are rejected.
- Also: a custom-header CSRF check, rate limits, Helmet headers with a content security policy, and no caching of API
  responses. Request bodies are never logged.

## Deploy

Build the `Dockerfile`, or run `npm run build` and `npm start`, on any host with Node.js and PostgreSQL. Put it behind
HTTPS and set:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` (already set in the Docker image) |
| `DATABASE_URL` | Your PostgreSQL connection string |
| `DATABASE_SSL` | `true` if the database requires TLS. The certificate is verified; for a private CA, set `NODE_EXTRA_CA_CERTS` |
| `TRUST_PROXY` | Number of proxies in front, usually `1`. Needed for correct rate limiting |

`PORT` and `SESSION_DAYS` are optional. Use `/api/health` as the health check, and turn on database backups.

## Known limits

- The app is in English only. Other languages need a qualified translator, above all for the safety messages.
- Installing and offline use need HTTPS (or `localhost`) and the production build; `npm run dev` has neither.
- There is no password reset or email verification, because that needs an email service.
- Rate limits are counted per server process. With several instances, use a shared store such as Redis.
- Reminders are daily alerts in the patient's own calendar, not push notifications. After changing the plan, the
  calendar file must be downloaded again.
