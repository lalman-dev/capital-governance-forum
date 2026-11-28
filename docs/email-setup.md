# Operator Runbook — Transactional Email Setup (Resend)

This runbook documents how to configure **Resend** for server-side transactional emails (`registration_received` and `seat_confirmed`) in **Capital Governance Forum UAE**.

---

## A. Resend Account & Sending Domain Setup

1. Create or sign in to your **Resend** account.
2. Open **Resend Dashboard → Domains → Add Domain**.
3. Prefer a dedicated sending subdomain (for example, `notifications.yourdomain.example` rather than your root apex domain) so transactional email reputation and SPF records remain isolated from corporate mail.
4. Configure DNS records using the **exact** values generated in the Resend Dashboard (never guess or invent DNS records):
   - **DKIM**: Add all Resend-provided DKIM `TXT` or `CNAME` records so outbound messages are cryptographically signed.
   - **SPF**: Add Resend's return-path `MX` and `TXT` (`v=spf1 ...`) records so receiving mail servers authorize Resend to send on behalf of your domain/subdomain.
   - **DMARC** (recommended): Add a `_dmarc.<your-domain>` `TXT` record aligned with your organization's mail policy (for example, starting with a monitoring policy before tightening enforcement).
5. Wait until the Resend Dashboard reports the sending domain status as **Verified**.

---

## B. API Key Creation

1. Open **Resend Dashboard → API Keys → Create API Key**.
2. Create a restricted key with **Sending access** only (never full-access keys where sending-only is sufficient), and restrict it to your verified sending domain when supported.
3. Keep the API key strictly server-side:
   - Never expose `RESEND_API_KEY` with a `NEXT_PUBLIC_` prefix.
   - Never paste or commit API keys in source files, Git history, client components, logs, or screenshots.

---

## C. Environment Configuration

Required server-side environment variables:

```env
RESEND_API_KEY=
EMAIL_FROM=
```

- `RESEND_API_KEY`: Private Resend API key read server-side in `src/lib/env.ts` and `src/lib/email/index.ts`.
- `EMAIL_FROM`: Verified sender email address. Because `src/lib/env.ts` validates `EMAIL_FROM` using `z.string().email()`, **it must currently be a bare email address** (display-name mailbox strings are rejected at startup).

Valid format example:

```env
EMAIL_FROM=notifications@example.com
```

Invalid for the current implementation:

```env
EMAIL_FROM=Capital Governance Forum UAE <notifications@example.com>
```

Use only addresses on your verified Resend sending domain in real environments.

---

## D. Local Configuration

1. Add `RESEND_API_KEY` and `EMAIL_FROM` to `.env.local` (never `.env.example` or tracked files).
2. Confirm `.env.local` remains untracked and ignored by `.gitignore` (`.env*.local`).
3. **Restart the local Next.js server** after editing `.env.local` (`src/lib/env.ts` caches validated environment configuration in memory until process restart).
4. Never commit real credentials or `.env.local` to Git.

---

## E. Production Configuration

For deployed environments (such as Vercel, the deployment target noted in `README.md`), configure `RESEND_API_KEY` and `EMAIL_FROM` separately inside your hosting provider's encrypted environment-variable settings for the appropriate deployment environment (Production / Preview), without any `NEXT_PUBLIC_` prefix. Redeploy or restart after updating variables.

---

## F. Health Check Verification

Query the runtime health endpoint after restarting the server:

```text
GET /api/health
```

When both `RESEND_API_KEY` and `EMAIL_FROM` pass schema validation, `/api/health` returns:

```json
{
  "checks": {
    "email": "configured"
  }
}
```

- `email: "configured"` confirms environment variable presence and format only. It does **not** call Resend, verify your sending domain, or prove delivery capability.
- Do not expose secrets or provider details through `/api/health`.

---

## G. Safe Email Testing Sequence

When ready to perform an authorized live email test:

1. Confirm your sending domain is marked **Verified** in the Resend Dashboard.
2. Configure the restricted `RESEND_API_KEY` and bare `EMAIL_FROM` address in `.env.local` (or target staging environment).
3. Restart the application server so the updated environment configuration loads cleanly.
4. Confirm `GET /api/health` reports `"email": "configured"` and `"database": "connected"`.
5. Submit an explicitly authorized test registration using a designated synthetic/test recipient (never real attendees or unconsented inboxes).
6. Inspect `public.email_outbox` (`status`, `provider_message_id`, `attempt_count`, `sent_at`) to confirm the `registration_received` job outcome.
7. Confirm delivery status, sender address, and rendered content in the **Resend Dashboard** and test inbox.
8. Verify that `registration_received` states submission does not guarantee a seat, and (if testing admin approval) confirm `seat_confirmed` displays verified Abu Dhabi event details without an invented venue.

---

## H. Current System Behavior

- **Registration acknowledgments**: `createRegistration()` enqueues a `registration_received` row in `public.email_outbox` atomically inside the registration transaction, followed by a bounded post-commit dispatch attempt (`4,000 ms` timeout).
- **Seat confirmation on approval**: `transitionRegistrationStatus()` enqueues a `seat_confirmed` row atomically **only** when transitioning to `approved`, followed by a bounded post-commit dispatch attempt.
- **Declined registrations**: Transitioning to `declined` does not enqueue or send any email.
- **Failure isolation**: Email dispatch errors or provider timeouts never roll back or reverse committed HTTP `201` registrations or HTTP `200` approvals; failed attempts are recorded on `email_outbox` with sanitized `last_error`, preserved `attempt_count`, and exponential backoff `next_attempt_at` (up to `max_attempts = 5`).
- **Missing credentials**: When `RESEND_API_KEY` or `EMAIL_FROM` is absent, `sendTransactionalEmail()` returns `skipped_unconfigured` and the outbox job is marked `skipped` (never falsely recorded as `sent`).
- **Retry automation status**: The bounded batch dispatcher (`dispatchDueEmailOutboxJobs()`) is implemented in `src/lib/email/outbox.ts`, exposed via `GET` and `POST /api/internal/email/dispatch`, and scheduled every 5 minutes (`*/5 * * * *`) via Vercel Cron in `vercel.json`.

---

## I. Scheduled Outbox Dispatch (`GET` / `POST /api/internal/email/dispatch`)

To process due retries (`failed` jobs whose backoff window has elapsed), stale `sending` locks (>5 minutes), and any un-dispatched `pending` rows automatically:

### 1. Secret Configuration (`CRON_SECRET`)
- Generate a random 32+ character secret (`openssl rand -hex 32`) and set `CRON_SECRET` in `.env.local` (local) or Vercel's encrypted environment variables (production).
- Keep `CRON_SECRET` strictly server-side (never use `NEXT_PUBLIC_CRON_SECRET` or commit it to Git).
- Both `GET` and `POST /api/internal/email/dispatch` enforce constant-time verification of `Authorization: Bearer <CRON_SECRET>` and fail closed (`401`) if `CRON_SECRET` is missing, malformed, or supplied via query parameters.

### 2. Bounded Execution
- `GET` (Vercel Cron) claims at most `5` due jobs per run; `POST` defaults to `5` and caps explicit JSON `{"limit": 1..10}` overrides at `10`, with a `5,000 ms` per-email provider timeout and `attempt_count` worker fencing.

### 3. Vercel Cron Schedule (`vercel.json`)
- `vercel.json` configures `GET /api/internal/email/dispatch` on cron schedule `*/5 * * * *` (requires Vercel Pro or Enterprise for sub-daily frequency). When `CRON_SECRET` is configured in Vercel, Vercel automatically includes `Authorization: Bearer <CRON_SECRET>` on every cron invocation.
