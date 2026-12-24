# DocUSTP — Automated Registrar Document Request and Reservation System

DocUSTP lets students and alumni of USTP request registrar documents online, pay, and reserve a time slot to claim them. Registrar staff and administrators review payments, manage claim schedules, and keep an audit trail of every action.

Course project for **IT 212 – Fundamentals of Database Systems** (USTP) by Alfaro, Baclayon, Manapil and Untalan.

## Features

**Students / alumni**
- Four-step document request wizard (credentials → records → payment → review) with the fee shown beside every document
- Pick a claim date and time from the schedule, filtered by document type
- View, reschedule or cancel reservations; request a refund; get notified of unclaimed documents
- Change password from Profile; "Forgot password?" request that the Registrar answers within 24 hours

**Staff**
- Review payments, release documents, and manage reservations (date filter, "Not claimed" list with CSV export)
- Create and edit schedule slots and reschedule reservations — these changes are sent to an admin for approval with a reason

**Admin**
- Everything staff can do, applied immediately
- Approve or reject staff requests in **Action Logs**
- Manage accounts (create, activate/deactivate, reset password), document types and fees, refunds and password-help requests

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Vite, plain HTML/CSS/JavaScript single-page app (`src/`) |
| Backend | Vercel serverless functions (`api/`, Node.js ES modules) |
| Database | MySQL 8 hosted on Railway |
| Auth | Signed session cookie, bcrypt password hashes |
| Tests | Node's built-in test runner |

## Project structure

```
api/          Serverless functions (files starting with _ are shared helpers, not endpoints)
src/          Frontend app (app.js) and styles (index.css)
public/       Static assets
tests/        Unit tests
registrar-vercel/migrations/   SQL migrations for the database
vercel.json   Routes, rewrites and function settings
```

> Vercel's Hobby plan allows at most **12 serverless functions**. Put new shared code in an `_underscore.js` file, or add it to an existing endpoint, so the count stays at 12.

## Getting started

Requires Node.js 18+ and a MySQL database.

```bash
npm install
npm run dev      # frontend only
npm test         # run the test suite
npm run build    # production bundle in dist/
```

To run the API locally too, create `.env.local` (see below) and use the Vercel CLI: `vercel dev`.

## Configuration

Copy `.env.example` and set the values in `.env.local` (local) or in the Vercel project settings (production):

| Variable | Purpose |
|---|---|
| `MYSQL_URL` | Full `mysql://` URL — or set all of the `DB_*` values below |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Database connection |
| `DB_SSL` | `true` for Railway (default) |
| `SESSION_SECRET` | Random string of 32+ characters for signing sessions |
| `DEBUG_ERRORS` | Optional. Shows detailed errors while debugging — **remove before the final demo** |

**Never commit database credentials or session secrets.** If a password is ever shared publicly, rotate it in Railway.

## Database setup

1. Back up the database, then run `registrar-vercel/migrations/001_frontend_integration.sql` once.
2. Run the later migrations once each, in order (for example `003_refunds.sql` for refunds). Make sure the `PasswordResetRequest` table used by Password Help exists.
3. Create at least one Admin account directly in the database; further accounts can be created from **Accounts** in the app.

Main tables: `Users`, `DocumentType`, `Request`, `RequestItem`, `Schedule`, `Reservation`, `ActionLog`, `Refund`, `PasswordResetRequest`, plus the `vw_ScheduleAvailability` view. Slots are one hour long, with a capacity of 1–50 students.

## Deployment

The repo deploys to Vercel as-is (`vercel.json` builds the frontend and serves `api/`). After deploying, check `/api/health`. Times use the Asia/Manila time zone.

## Notes

- Payment images are not stored — only payment references and status.
- Staff changes to schedules and reservations are applied only after an admin approves them in Action Logs.
