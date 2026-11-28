# Capital Governance Forum UAE

Production web platform for **Capital Governance Forum UAE**, comprising an editorial institutional publication, a curated application-based delegate registration workflow (`pending_review`), status lookup, and an authenticated administrative console.

## Architecture & Stack

- **Framework**: Next.js App Router + React + TypeScript (`strict`, `noUncheckedIndexedAccess`)
- **Styling & Design System**: Tailwind CSS + CSS Custom Properties (`src/app/globals.css`), `Inter` via `next/font/google`
- **Database & ORM**: PostgreSQL (Supabase) + Drizzle ORM (`drizzle-kit` migrations)
- **Admin Authentication**: Supabase Auth (`@supabase/ssr`) paired with server-side DB allowlist authorization (introduced in Milestone 2/5)
- **Transactional Email**: Resend (`src/lib/email/index.ts`), engineered to degrade cleanly when credentials are not yet configured
- **Testing**: Vitest + React Testing Library + Playwright + `@axe-core/playwright`
- **Deployment Target**: Vercel

## Project Structure (Milestone 2)

```text
src/
  app/
    api/health/route.ts         # Runtime health probe (no-store, reports DB/auth/email readiness)
    globals.css                 # Editorial Capital design tokens & WCAG 2.2 AA accessibility rules
    layout.tsx                  # Root layout with Inter font & skip link
    page.tsx                    # Milestone 1 architectural holding shell
    robots.ts                   # Disallows /admin and /api indexing
  content/                      # Strongly typed Zod-validated content modules ([CONTENT_REQUIRED] slots)
  db/
    index.ts                    # Lazy Drizzle + postgres.js singleton client & SELECT 1 probe
    schema.ts                   # PostgreSQL schema (registrations, audit logs, admin_users, rate limits) + RLS
    migrations/                 # Version-controlled Drizzle SQL migrations
  lib/
    auth/                       # Supabase Auth SSR client + fail-closed admin_users authorization guard
    email/index.ts              # Resend email service with unconfigured-safe degradation
    env.ts                      # Zod server environment validation & service status flags
    logger.ts                   # Recursive PII/secret-redacting structured JSON logger
    rate-limit/index.ts         # Atomic PostgreSQL UPSERT rate limiter + test double
    registration/               # Zod submission/lookup schemas & validated lifecycle state machine
    security/                   # CSPRNG Reference IDs, HMAC IP hashing, signed form tokens, CSV/origin guards
tests/
  unit/                         # Vitest unit tests (schema/migrations, security, lifecycle, auth, rate limits)
  e2e/                          # Playwright desktop & mobile browser smoke + axe-core checks
```

## Database & Security Architecture (Milestone 2)

- **Schema & Migrations**: Versioned SQL migrations live in `src/db/migrations/`. Run `npm run db:generate` after schema updates and `npm run db:migrate` against `DIRECT_DATABASE_URL` before deploying.
- **Row-Level Security (RLS) & Privilege Hardening**: All tables enable RLS with zero public `anon`/`authenticated` policies, paired with explicit `REVOKE ALL` privileges (`0001_privilege_hardening.sql`) blocking direct Supabase Data API exposure. Server-side Drizzle queries must run exclusively via `DATABASE_URL` using a table-owner / `BYPASSRLS` backend role (never `anon` or `authenticated` JWTs).
- **Curated Lifecycle**: `pending_review -> approved | declined`, `approved -> declined`, and `declined -> pending_review`. All transitions execute atomically in a PostgreSQL transaction with optimistic status matching and PII-free audit log entries.
- **Privacy & Pseudonymization**: Client IPs are keyed HMAC-SHA256 digests (`IP_HASH_SECRET`); Reference IDs (`CGF-26-XXXXXXXX`) use `crypto.randomInt` over an unambiguous 31-character alphabet.

## Getting Started

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables** (optional for Milestone 1 local smoke checks; required for full DB/Auth features in Milestone 2+):
   ```bash
   cp .env.example .env.local
   ```

3. **Run quality checks**:
   ```bash
   npm run check       # Runs typecheck, eslint, and vitest unit tests
   npm run build       # Production Next.js build
   ```

4. **Run Playwright E2E smoke tests** (requires Playwright Chromium browser installed):
   ```bash
   npx playwright install chromium
   npm run test:e2e
   ```

## Automated Email Outbox Dispatch (Vercel Cron)

Transactional emails (`registration_received` and `seat_confirmed`) are persisted atomically in `public.email_outbox` and dispatched via Resend (`src/lib/email/outbox.ts`) with idempotency keys, `FOR UPDATE SKIP LOCKED` claiming, `attempt_count` worker fencing, stale-lock recovery (5 minutes), and exponential retry backoff (`1m -> 2m -> 4m -> 8m`, up to `max_attempts = 5`).

- **Cron Schedule**: `vercel.json` defines a Vercel Cron job hitting `GET /api/internal/email/dispatch` on schedule `*/5 * * * *` (every 5 minutes). Both `GET` (for Vercel Cron) and `POST` (for manual/external triggers, accepting optional `{"limit": 1..10}`) share the same handler in `src/lib/email/dispatch-api.ts` (default batch limit `5`, `5,000 ms` per-email timeout).
- **Required Environment Variable (`CRON_SECRET`)**:
  - Set `CRON_SECRET` (`>= 32` characters, generated via `openssl rand -hex 32`) as a server-only environment variable in Vercel Project Settings (Production / Preview as needed) and `.env.local` locally.
  - Vercel automatically injects `Authorization: Bearer <CRON_SECRET>` when invoking `GET /api/internal/email/dispatch`. Requests missing a matching constant-time bearer token fail closed with `401 Unauthorized` (query-parameter secrets are rejected).
- **Deployment Requirements**:
  - Apply SQL migrations (`0000`–`0002_email_outbox.sql`) to Supabase PostgreSQL.
  - Configure `DATABASE_URL`, `RESEND_API_KEY`, `EMAIL_FROM` (bare verified email address), and `CRON_SECRET` in Vercel.
  - **Vercel Plan Note**: The 5-minute schedule (`*/5 * * * *`) in `vercel.json` requires a Vercel **Pro** or **Enterprise** plan (Vercel Hobby limits crons to once per day).
- **Verifying Scheduled Dispatch**:
  - Check **Vercel Dashboard → Project → Cron Jobs** and **Logs** for `GET /api/internal/email/dispatch` `200 OK` responses and structured events (`Scheduled email outbox dispatch started`, `Scheduled email outbox dispatch completed` or `... no due jobs available`).
  - Manual verification against a running environment:
    ```bash
    curl -sS -X GET "https://<your-domain>/api/internal/email/dispatch" \
      -H "Authorization: Bearer $CRON_SECRET"
    ```
- **Inspecting Failures**:
  - Application logs emit sanitized counts, `outboxId`, `registrationId`, `templateKey`, `errorCode`, `attemptCount`, and `terminal` flags without recipient email addresses or secrets.
  - Query `public.email_outbox` in Supabase SQL Editor for non-sent or failed jobs:
    ```sql
    SELECT id, registration_id, template_key, status, attempt_count, max_attempts, last_error, next_attempt_at, updated_at
    FROM public.email_outbox
    WHERE status IN ('pending', 'sending', 'failed', 'skipped')
    ORDER BY updated_at DESC
    LIMIT 50;
    ```

See `docs/email-setup.md` for full Resend domain and operational runbook details.

## Updating Event Content

All event metadata, agenda sessions, speakers, partners, and attendee preparation topics live in `src/content/` and are validated at runtime/build via Zod schemas in `src/content/schema.ts`. Replace `[CONTENT_REQUIRED]` placeholders in `src/content/*.ts` without editing UI components.
