# Sweety | Blood glucose log

A small take-home project for logging blood glucose readings and reviewing the data. It is a **logging demo**, not medical advice, treatment guidance or a production patient record. Demo data are synthetic. Do not enter real patient information.

## What works

- Sign up, sign in and sign out. Passwords are hashed with bcrypt; seven-day sessions use random, HttpOnly cookies. PostgreSQL stores the session token's hash, not the token.
- Add, view, edit and delete readings by date and time slot. An account can only see or change its own data.
- Capture up to four readings each day: morning (fasting), after breakfast, after lunch and after dinner. The API rejects future dates, missing values, decimals and values outside the assignment's 40–600 mg/dl input range. The database enforces unique user/date/slot combinations, including concurrent requests. This validation range is not a clinical target.
- Pick a date for the daily, month-to-date and entire previous calendar month reports. Each shows count, highest, lowest and average (one decimal); empty periods have no fabricated values. The daily report lists readings in slot order.

## Run locally

Requires Node.js 22.12 or newer, npm and PostgreSQL. Optionally use Docker Compose to start the local database.

```sh
docker compose up -d --wait db
cd server
cp .env.example .env
npm ci
npm run db:setup
npm run db:seed
npm run dev
```

On Windows PowerShell, use `Copy-Item .env.example .env`. If Docker is unavailable, create a PostgreSQL database and role with permission to create tables, and put its connection URL in `server/.env` as `DATABASE_URL`. The Compose credentials are for local development only.

In a second terminal:

```sh
cd client
npm ci
npm run dev
```

Open **http://localhost:5173**. Seeded login: `demo@sweety.example` / `Sweety-Demo-2026!`. These are deliberately public **local-only** demo credentials, not service secrets. You can also sign up for a separate account. The seed script refuses to run with `NODE_ENV=production`. Restarting the app doesn't delete data.

For a built preview on one port, run `npm run build` in `client/`, then `npm start` in `server/` and open **http://127.0.0.1:4000**. This local preview is not a public deployment.

## Tests

```sh
cd server
npm test
```

For real PostgreSQL integration tests, create a separate empty test database. If using the Compose service, from the repository root:

```sh
docker compose exec db createdb -U sweety sweety_test
```

Set `TEST_DATABASE_URL=postgres://sweety:local-dev-only@127.0.0.1:5432/sweety_test` in `server/.env` and rerun `npm test`. The suite creates and removes an isolated test schema. Without this URL, the PostgreSQL integration test skips explicitly. Coverage includes date boundaries, valid bounds, password hashing, session expiry behavior on logout, duplicate slots under concurrency, user isolation, all three reporting periods, empty states, edits and deletions.

## API and data layout

| Method and path | Purpose |
| --- | --- |
| GET `/api/meta` | Current date in the configured app time zone |
| POST `/api/auth/signup`, `/api/auth/login`, `/api/auth/logout` | Session actions |
| GET `/api/auth/me` | Signed-in user |
| GET `/api/readings?date=YYYY-MM-DD` | Selected day's readings |
| POST `/api/readings` | Add `{date,slot,value}` |
| PATCH / DELETE `/api/readings/:id` | Edit (same fields as add) or delete an owned reading |
| GET `/api/reports?date=YYYY-MM-DD` | Daily, month-to-date and previous month |
| GET `/api/healthz` | Server/database check |

The React/Vite client calls the Express API on the same origin. The SQL schema separates users, sessions and readings. All data queries bind parameters and require the authenticated user ID. All required environment variables are documented in `server/.env.example`; the frontend does not need secrets. Production mode requires a configured HTTPS origin; real medical-data use would require much more than this demo.

## Notes

- Dates are calendar days, not timestamps. By default “today” is in `Asia/Kolkata`; set `APP_TIMEZONE` to use a different IANA time zone. “Monthly” means **the month before the selected date**, not the trailing 30 days.
- There are exactly four allowed slots. One reading per slot makes a fifth entry impossible; the API explains the conflict. The report average is calculated from raw readings, not averaged daily averages.
- I prioritized correct reports, transaction-safe uniqueness and scope isolation before optional features. With more time: add export and account deletion, add broader UI tests, and plan secure operations and independent privacy review before considering real use.
- AI assistance was used to implement and test the assessment. The repo includes the data model, validation decisions and trade-offs for discussion.

## Screenshots

Captured from the working app with the synthetic seed account.

- [Sign-in](docs/01-sign-in.png)
- [Daily journal](docs/02-daily-journal.png)
- [Duplicate-slot validation](docs/03-duplicate-validation.png)
- [Previous-month report](docs/04-previous-month-report.png)
- [Mobile journal](docs/05-mobile-journal.png)
