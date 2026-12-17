# Sweety – Blood Glucose Tracker

**Every test strip teaches you something.** Sweety lets people with diabetes record up to four blood glucose readings a
day, learn from each one, and see daily, month-to-date and monthly reports. Patients see only their own data.

- **Four readings a day:** Morning (fasting), After breakfast, After lunch and After dinner, one of each per day
- **Reports:** daily, month to date, monthly (the previous month) or any range; print or export as CSV
- **Today:** the day drawn against your target range, with the four slots to fill
- **A lesson after each reading:** what breakfast did, or how it compares with what is usual for you
- **Experiments:** "What does rice do to me?" or "Does a walk help?", answered with checks before and after a few meals
- **Doctors:** a doctor account reads the reports of patients who added it, and nobody else's
- **Doctor and family links:** a summary with your questions, shared by a private link that expires and can be revoked
- **Easy to use:** works offline and from the home screen, voice entry, larger text, results read aloud, medicine ticks
- **History:** a calendar and a filterable list
- **Insights:** 7 to 90 days compared with the period before, averages by time slot, patterns, habits, estimated A1C, streak
- **Settings:** personal target range, mg/dL or mmol/L, calendar reminders, light (default) or dark theme

**Stack:** React 19 + Vite · Node.js + Express 5 · PostgreSQL · Redis and BullMQ (optional) · Vitest, Supertest, Testing Library, Playwright

| | |
|---|---|
| ![Today](docs/screenshots/today.png) | ![Adding a reading for a slot that is taken](docs/screenshots/add-reading.png) |
| ![Monthly report](docs/screenshots/monthly-report.png) | ![Daily report](docs/screenshots/daily-report.png) |
| ![A doctor's view of a patient](docs/screenshots/doctor.png) | ![On a phone](docs/screenshots/phone.png) |

More screenshots, with a short explanation of each: [app guide (PDF)](docs/guide/Sweety-App-Guide.pdf).

## Run it

You need **Node.js 22.12 or newer** and a running **PostgreSQL** server (13 or newer). Redis is optional.

### 1. Install

```sh
npm run setup
```

This installs the packages of the root, `backend/` and `frontend/`. Use one system for both installing and running:
`node_modules` installed in WSL may not work from Windows, or the other way round.

### 2. Set up the database

Create the databases (on Linux: `sudo -u postgres psql`; on Windows: "SQL Shell (psql)"):

```sql
CREATE ROLE sweety LOGIN PASSWORD 'sweety';
CREATE DATABASE sweety OWNER sweety;
CREATE DATABASE sweety_test OWNER sweety;  -- only for the tests
```

Then copy the settings, and edit them if your database differs. Every variable is explained in the file.

```sh
cp backend/.env.example backend/.env
```

The server creates and updates its tables when it starts (or run `npm run migrate`).

### 3. Run the server and the client

```sh
npm run seed:demo   # optional: demo accounts with sample readings
npm run dev         # API on :4000 and web app on :5173
```

Open <http://localhost:5173>. To run them separately: `npm --prefix backend run dev` and `npm --prefix frontend run dev`.

| Demo account | Email | Password |
|---|---|---|
| Patient | `demo@sweety.example` | `sweety demo account` |
| Doctor of that patient | `doctor@sweety.example` | `sweety demo account` |

### 4. Run the tests

```sh
npm test            # backend and frontend
npm run test:e2e    # the whole app in a real browser (first: npx playwright install chromium)
```

### With Docker

```sh
docker compose up --build
```

starts PostgreSQL, Redis and the app on <http://localhost:4000>. To add the demo accounts, run this while it is up:

```sh
docker compose exec -e NODE_ENV=development app npm run seed:demo
```

`docker compose down` stops it and keeps the data.

### All commands

| Command | What it does |
|---|---|
| `npm run dev` | API on :4000 and web app on :5173, both reloading on changes. If the project is on a Windows drive (`/mnt/c`) and runs in WSL, restart it after backend changes |
| `npm run build` then `npm start` | Production build; one server provides the API and the web app on :4000 |
| `npm run seed:demo` | Creates (or resets) the demo patient, with about three months of invented readings, and the demo doctor |
| `npm run reminders` | Writes the daily reminder log now, without waiting for the evening |
| `npm run lint` | ESLint |
| `npm test` | Backend and frontend tests |
| `npm run test:e2e` | Builds the app and tests it in a real browser (first run `npx playwright install chromium`) |
| `npm run migrate` | Applies database migrations without starting the server |

The backend and browser tests need `TEST_DATABASE_URL`, and the Redis tests run only if `TEST_REDIS_URL` is set. The backend tests **erase** that database, so they
refuse to run unless its name ends in `_test`.

## Rules the app follows

- **Readings** have a date, a slot and a whole number from 40 to 600 mg/dL, with an optional note. They are always stored in
  mg/dL; patients who choose mmol/L see and type that instead (1 mmol/L = 18.018 mg/dL).
- **Four slots:** Morning (fasting), After breakfast, After lunch, After dinner. Each holds one reading per day, so a day has
  at most four. A database constraint enforces it, so simultaneous requests cannot get past it.

  | Rule | Message |
  |---|---|
  | A value is required | Please enter a glucose value. |
  | Whole number from 40 to 600 | Value must be between 40 and 600 mg/dl. |
  | One reading per slot and day | You already have an After lunch reading for this date. |
  | Four readings per day | You can add only 4 readings per day. |
  | Not in the future | Date cannot be in the future. |
- **A "day" is the patient's own day.** Each account has a time zone, taken from the browser at registration
  and changeable in Settings. A reading is stored with the date and time on the patient's clock, so it never
  moves to another day. Readings in the future are refused (with 5 minutes' tolerance for clock differences).
- **Reports**

  | Report | Covers | For 15 Oct 2026 |
  |---|---|---|
  | Daily | The selected date | 15 Oct 2026 |
  | Month to date | The 1st of the month to the selected date | 1 Oct to 15 Oct 2026 |
  | Monthly | The whole previous month | 1 Sep to 30 Sep 2026 |
  | Custom range | Any period of up to a year | |

  Each gives the count, lowest, highest and average. The average counts every reading equally (it is not an
  average of daily averages) and is rounded to one decimal. A period without readings shows no figures
  rather than zeros.
- **Low / in range / high** follows each patient's own target range. It starts at 70 to 180 mg/dL, the general adult
  range, and both ends count as in range.
- **Daily plan:** an optional usual time for each slot.
- **Very low or very high** readings (below 54 or above 250 mg/dL) show safety information after saving. It also says to
  keep checking with the meter when the day's four places are used.
- **Lessons** compare a reading after breakfast with that morning's reading, taken 30 minutes to 4 hours earlier. Others are
  compared with the same slot in the last 30 days, which needs 5 readings. Until then Sweety says how many are missing.
- **Experiments:** a try is the two slots around one meal, such as After breakfast (just before lunch) and After lunch, read
  1 to 4 hours apart (2 hours is suggested). Both are ordinary readings. A try does not start below 70 or above 250 mg/dL. An answer needs 2 complete tries of each condition. Two
  conditions are called different only if the averages are at least 20 mg/dL apart and the results do not overlap.
- **Habits** compare readings with and without a mark such as "Was active", within the same slot, with at
  least 4 of each and 20 mg/dL between them.
- **Doctors:** patients add a doctor by the email of the doctor's account, and can remove them at any time. The doctor can read
  the reports, without notes, and can change nothing.
- **Reminder log:** every hour, a background job lists the patients whose evening has begun (20:00 on their own clock) with
  fewer than four readings, once per patient and day, in the table `reminders`. It sends no messages.
- **Report cache:** with Redis, a report is kept for up to 10 minutes and cleared when any of that patient's readings changes.
  The response header `X-Cache` says `HIT` or `MISS`. If Redis fails, reports come from the database.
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
    jobs/            The daily reminder log (BullMQ)
    middleware/      CSRF check, rate limits, validation, error format
    lib/             Slots, dates, password hashing, schemas
  tests/             Unit tests, and API tests against a real PostgreSQL
frontend/src/
  pages/  components/  hooks/  context/  lib/
e2e/                 Browser tests of the whole app, desktop and mobile
```

**Look and feel:** colours, sizes and fonts are variables at the top of `frontend/src/styles/base.css`. Controls grow on touch
screens. Each status has its own shape and label besides its colour, and the body font has plain zeros on purpose: with
slashed ones, 180 can look like 188. The font is Inter. The logo, two halves forming a drop with an S between them, is drawn in `components/Brand.jsx` and `public/favicon.svg`; the PNG icons
in `public/` are made from it. The same drop, four times over, shows how many of the day's readings are recorded (`components/DayDrops.jsx`).

**Database:** `sessions`, `readings`, `experiments` (with `trials`), `medications` (with `medication_ticks`), `questions`,
`share_links`, `reminders` and `doctor_patients` all belong to a user and are deleted along with the user. Within `readings`,
`UNIQUE (user_id, reading_date, slot)` is what limits a day to four.

### API

JSON under `/api`. Writes need the header `X-Requested-With: sweety`. Errors look like
`{ "error": { "code", "message", "fields"? } }`.

| Method and path | Purpose |
|---|---|
| `POST /auth/register` · `POST /auth/login` · `POST /auth/logout` · `GET /auth/me` | Account access |
| `PUT /account/profile` · `PUT /account/preferences` · `PUT /account/password` · `DELETE /account` | Account settings |
| `GET /readings?page=1&limit=20` · `POST /readings` | List (newest first), also by `from`, `to`, `slot` and `status`; add. A reading is `{ date, slot, value }` with optional `time`, `notes` and `tags` |
| `GET /readings/export?from&to` | CSV file |
| `GET` · `PUT` · `DELETE /readings/:id` | One reading |
| `GET /reports/daily` · `/reports/month-to-date` · `/reports/monthly` | Reports; optional `?date=YYYY-MM-DD` |
| `GET /reports/range?from&to` | Report for any period of up to a year |
| `GET /insights?days=7\|14\|30\|90` | Trends, averages by slot, patterns, streak |
| `GET /readings/:id/lesson` | What a reading shows. Saving a reading returns it too |
| `GET` · `POST /experiments` · `PATCH` · `DELETE /experiments/:id` · `GET /experiments/next` | Experiments, and the most useful next check |
| `POST /experiments/:id/trials` · `PUT …/trials/:trialId/after` · `DELETE …/trials/:trialId` | First check, second check, cancel |
| `GET` · `POST /medications` · `DELETE /medications/:id` · `PUT /medications/:id/ticks/:date` | Medicines |
| `GET /visit?days=14\|30\|90` · `GET` · `POST /visit/questions` · `DELETE /visit/questions/:id` | Doctor's summary |
| `GET` · `POST /visit/links` · `DELETE /visit/links/:id` | Sharing links |
| `GET` · `POST /account/doctors` · `DELETE /account/doctors/:id` | For patients: who may read their reports |
| `GET /doctor/patients` · `GET /doctor/patients/:id` · `GET /doctor/patients/:id/reports/…` | For doctors: their patients, and the same reports as above |
| `POST /shared` | Opens a shared link; needs no login |
| `GET /health` | Health check, including the database |

### Security

- Passwords are hashed with bcrypt (cost 12). Login gives the same answer, in similar time, for a wrong password and an
  unknown email.
- Sessions are random tokens in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` in production). The database keeps
  only a hash of each. Logging out, or changing the password, ends sessions on the server.
- Every reading query filters by the logged-in user; someone else's reading answers 404. A doctor's access is checked again on
  every request, and a patient who has not added them also answers 404.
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

`REDIS_URL`, `REMINDER_HOUR`, `PORT` and `SESSION_DAYS` are optional. Use `/api/health` as the health check, and turn on database backups.

## Notes

**Assumptions**

- "Monthly" means the whole month before the selected date, as in the assignment's example.
- When a day is full, "You can add only 4 readings per day." is shown rather than the message about the slot.
- A reading also has a clock time, which orders the day and feeds the insights. The API fills it in if it is missing: now for
  today, the slot's usual time for a past day.
- "Today" follows the patient's own time zone, taken from the browser at registration and changeable in Settings.
- Anyone can register as a doctor. That is safe here because a doctor sees only patients who added them.
- Passwords have 10 to 72 characters; bcrypt ignores anything beyond 72 bytes.
- Earlier versions had five free categories and allowed values from 20. Migration 004 moves those readings into the four slots
  in time order, keeps the original category in `reading_old_contexts`, and leaves values from 20 to 39 as they are.
- Experiments, insights, medicines, sharing links and offline use are extras beyond the assignment.

**With more time**

- Password reset and email verification, which need an email service, and a check that a doctor really is one.
- Sending the reminders by email or push notification instead of only logging them.
- Rate limits in Redis: they are counted per server process now.
- Translations, above all of the safety messages, by a qualified translator.

**Not verified:** voice entry, reading aloud and installing on the home screen have not been tried on a real phone. Installing and offline use need HTTPS (or `localhost`) and the production build.
