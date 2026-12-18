# Al-Zikra LMS

React/Vite frontend, Vercel Functions API, and Neon PostgreSQL storage. The browser only calls `/api`; database access and secrets remain in server modules.

## Requirements

- Node.js 22 or later
- A Neon database for production and a **separate** Neon database for development
- `DATABASE_URL` with write access for migrations and the server

## Environment

Configure these server environment variables in Vercel project `alzikralms`:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon integration connection string for `al-zikra-lms` |
| `ZIQRA_SESSION_SECRET` | Random secret of at least 32 characters for signed cookies |
| `CRON_SECRET` | Secret authorizing Vercel's daily report cron endpoint |
| `RESEND_API_KEY` | Resend API key, required for report email |
| `REPORT_FROM_EMAIL` | Verified sender address, required for report email |

Never prefix these variables with `VITE_`. Do not put credentials in source control. The report email variables are only needed when using daily reports.

To generate each new secret locally, use `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and store the output only in the appropriate secret manager.

## Fresh production setup

From the project directory, install dependencies and download the project's production environment to a git-ignored local file:

```powershell
npm ci
vercel env pull .env.production.local --environment=production
```

Confirm that file contains `DATABASE_URL` and `ZIQRA_SESSION_SECRET`, and that the URL points to the intended production database. Apply the versioned, additive migrations, then run the interactive one-time setup:

```powershell
node --env-file=.env.production.local scripts/migrate.mjs
node --env-file=.env.production.local scripts/setup-super-admin.mjs
```

The setup command hides the password as it is entered and refuses a second Super Admin. It does not print credentials. No school data or sample accounts are seeded. Log in through `/mmm%20amir` with the username and password you entered.

The report function uses one Hobby-compatible Vercel cron per day at 18:00 UTC, near 23:00 in Karachi. Hobby delivery time can vary within roughly an hour, so the report time is fixed rather than selectable. The function uses the current Karachi date and keeps its database delivery lock and Resend idempotency key. If a precise, selectable time is required, use a separate scheduler that calls the same authenticated endpoint with `CRON_SECRET` and remove the Vercel cron entry.

`npm run db:migrate` and `npm run setup-super-admin` run the same scripts when `DATABASE_URL` and `ZIQRA_SESSION_SECRET` are already set in the shell. Migrations are tracked in `schema_migrations` and can be rerun safely.

## Local development

Create a git-ignored `.env.development.local` containing **development** values:

```text
DEV_DATABASE_URL=<separate Neon development connection string>
DATABASE_URL=<same separate Neon development connection string, for CLI commands>
ZIQRA_SESSION_SECRET=<separate development secret of at least 32 characters>
```

Then run:

```powershell
npm ci
node --env-file=.env.development.local scripts/migrate.mjs
node --env-file=.env.development.local scripts/setup-super-admin.mjs
npm run dev
```

The Vite development API always uses `DEV_DATABASE_URL`. Use a separate development database; never copy a production URL into this file. Existing login routes are `/mmm%20amir`, `/teacher`, `/parent`, and `/student`. The Super Admin can create Teacher and Parent login accounts on the Accounts page after linking them to a course or student.

## Verification

```powershell
npm test
npm run lint
npm run build
```

School state is persisted as a versioned PostgreSQL `jsonb` document. Atomic compare-and-swap writes retain the existing LMS action validation and response shapes. Accounts, revocable sessions, login events, rate limits, report settings, and daily delivery state have separate PostgreSQL tables. There is no production file or process-memory data store.
