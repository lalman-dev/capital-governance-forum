<div align="center">

# 🏛️ Capital Governance Forum UAE

**A full-stack platform for an invitation-only executive roundtable on capital investment governance.**

An editorial event website, a curated application workflow with admin review, and a decision-support tool that turns a capital allocation scenario into a structured executive brief.

[![Live Demo](https://img.shields.io/badge/demo-capital--governance--forum.vercel.app-8427E2?style=for-the-badge&logo=vercel&logoColor=white)](https://capital-governance-forum.vercel.app/)
[![GitHub](https://img.shields.io/badge/source-github.com%2Flalman--dev%2Fcapital--governance--forum-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/lalman-dev/capital-governance-forum)

![Next.js](https://img.shields.io/badge/Next.js%2015-000000?style=flat-square&logo=next.js&logoColor=white)
![React](https://img.shields.io/badge/React%2019-61DAFB?style=flat-square&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS%20v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Drizzle](https://img.shields.io/badge/Drizzle%20ORM-C5F74F?style=flat-square&logo=drizzle&logoColor=black)
![Supabase](https://img.shields.io/badge/Supabase%20Auth-3ECF8E?style=flat-square&logo=supabase&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-6E9F18?style=flat-square&logo=vitest&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-2EAD33?style=flat-square&logo=playwright&logoColor=white)
![Vercel](https://img.shields.io/badge/Deployed%20on-Vercel-000000?style=flat-square&logo=vercel&logoColor=white)

</div>

---

## ⚡ TL;DR

- **What it is:** an event site for the *Capital Governance Forum UAE* (agenda, speakers, application form) plus the backend behind it: validated applications, human review, an audit trail, and a separate AI-assisted **Decision Brief** at `/decision-brief`.
- **Performance:** mobile Lighthouse (lab, Slow 4G): **98 / 100 / 96 / 100**, LCP **0.9 s**, TBT **0 ms**, CLS **0**. Details [below](#-lighthouse--pagespeed-insights).
- **Quality:** `tsc`, ESLint and **125 unit/integration tests** pass; Playwright smoke tests include WCAG 2.2 AA axe scans on public routes.
- **Honest status:** the website is live. Registration storage, admin review and email delivery need Supabase, PostgreSQL and Resend configured. Email dispatch is **manual** (no active cron on the current Vercel plan). A public registration **status lookup is not built**.
- **Not an AI product:** the event is the product. AI is one supporting feature, and the brief is decision support, not financial advice.

---

## 📊 Lighthouse / PageSpeed Insights

Production audit, mobile, **28 Nov 2026, 6:58 PM GMT+4**. Emulated Moto G Power, Slow 4G, Lighthouse 13.6.0.

| Category | Score |
|---|---:|
| Performance | **98** |
| Accessibility | **100** |
| Best Practices | **96** |
| SEO | **100** |

| Metric | Result |
|---|---:|
| First Contentful Paint | 0.9 s |
| Largest Contentful Paint | 0.9 s |
| Total Blocking Time | 0 ms |
| Cumulative Layout Shift | 0 |
| Speed Index | 3.9 s |

**Read these as lab results.** They come from emulated conditions, PageSpeed had no field (real-user) data for the URL, and only the mobile run is documented.

Open findings from the same report: render-blocking requests (~120 ms), image delivery (~154 KiB), legacy JavaScript (~12 KiB), unused JavaScript (~20 KiB), one long main-thread task, and Best Practices flags for CSP, COOP and Trusted Types.

The page stays light through server-first rendering, limited client JavaScript, a self-hosted font (`inter-latin.woff2`) and original CSS/SVG graphics instead of heavy UI libraries.

---

## ✨ Features

| Area | What it does |
|---|---|
| 🏛️ Event website | Editorial single-page experience: context, challenge and value, maturity workshop, agenda timeline, speakers, sponsor, takeaways |
| 📝 Registration | Application, not auto-confirmation. Server-side Zod validation, non-sequential reference (`CGF-26-XXXXXXXX`), status `pending_review` |
| 🛂 Admin review | Supabase login plus a database allowlist. Approve or decline, list and detail views, CSV export, audit log |
| 🤖 Decision Brief | Deterministic portfolio maths and optimizer, then a structured AI write-up validated with Zod |
| ✉️ Email outbox | Durable, retryable transactional email jobs sent through Resend |
| 🔐 Security | Row-Level Security, origin checks, PostgreSQL rate limiting, HMAC-pseudonymized IPs, signed form tokens |
| 🧪 Tests | 19 Vitest files (125 tests) and Playwright with axe-core |

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 15 (App Router), React 19 |
| Language | TypeScript (strict) |
| Styling | Tailwind CSS v4, CSS custom properties, Inter via a local font file |
| Database | PostgreSQL, Drizzle ORM, versioned SQL migrations |
| Auth | Supabase Auth (`@supabase/ssr`) plus an `admin_users` allowlist |
| Validation | Zod (requests, environment, AI output) |
| Email | Resend with a PostgreSQL outbox |
| AI | Groq API through the OpenAI-compatible SDK, model `openai/gpt-oss-20b` |
| Testing | Vitest, React Testing Library, Playwright, `@axe-core/playwright` |
| Hosting | Vercel |

---

## 🏗️ Architecture Decisions

**Registration is an application.** The audience is curated, so a submission enters `pending_review` and an administrator approves or declines it. Transitions are enforced in backend and database logic using conditional updates (apply only if the row is still in the expected state), so stale or concurrent changes can't skip the lifecycle.

**Authenticated is not authorized.** Supabase proves who you are. Every admin operation then checks the `admin_users` allowlist on the server, and access is denied by default when that check can't be completed.

**The AI is not the calculator.** The portfolio metrics and optimization run in plain code (`src/lib/capital-allocation`). The model only interprets those results and the scenario into prose. Its output is constrained to a JSON schema and validated with Zod before the UI sees it.

**Email goes through an outbox.** The registration and its email job are written in one transaction. A separate dispatcher sends the mail, so a slow or failing provider can't lose a registration or block the request.

**Event content is data, not markup.** Dates, agenda, speakers and partners live in `src/content/` with a Zod schema, so changing event details doesn't mean editing components.

---

## 🤖 Capital Allocation Decision Brief

Route: `/decision-brief`. A user explores competing investments under a budget and gets a structured brief.

1. Input is validated, the origin is checked and the request is rate limited.
2. The server runs the deterministic calculations and optimizer.
3. The model returns structured JSON, constrained by a schema.
4. Zod validates the response, and only then is it returned.

**Sections produced:** executive summary, recommendation rationale, trade-offs, risks and mitigations, investment committee questions, data limitations.

This is decision support for discussion. It is not financial advice, a replacement for investment diligence, or an approval system. The API key stays on the server.

---

## 🔐 Security and Privacy

- **Database:** Row-Level Security on application tables and privileges revoked from `anon` and `authenticated` (migration `0001_privilege_hardening`). The app reaches Postgres only from the server.
- **Requests:** Zod validation, origin checks on state-changing public endpoints, PostgreSQL-backed rate limiting with atomic counters.
- **Privacy:** IPs are pseudonymized with HMAC-SHA256 before use as rate-limit keys, logs avoid personal data, and references are cryptographically random.
- **Tokens:** signed form tokens with server-side verification.
- **Secrets:** environment is validated at startup, and server-only values never reach client bundles or Git.

These are the implemented controls, not a guarantee against every attack. The Best Practices report still flags CSP, COOP and Trusted Types for review.

---

## ✉️ Transactional Email

Types: registration received and seat confirmed. Delivery uses Resend.

Outbox reliability: idempotency keys, `FOR UPDATE SKIP LOCKED` job claiming, attempt-count fencing, stale-lock recovery, exponential backoff with a retry cap, and a per-email timeout.

| Piece | Status |
|---|---|
| Outbox and dispatcher | Implemented |
| Dispatch endpoint `/api/internal/email/dispatch` | Implemented, protected by `CRON_SECRET` |
| Manual dispatch | Works |
| Automatic schedule | **Not active** (the earlier Vercel Cron config was removed for plan limits) |

Setup guide: [`docs/email-setup.md`](docs/email-setup.md).

---

## 🧪 Testing

```bash
npm run check      # typecheck + lint + unit tests
npm run test:e2e   # Playwright
```

- **Unit and integration (125 tests):** validation, registration lifecycle, reference IDs, security helpers, rate limiting, env parsing, admin auth and API, email outbox and dispatch, content schema, DB migrations, capital allocation maths and optimizer, invitation form and admin UI.
- **End to end:** page rendering with no overflow or console errors, mobile navigation, WCAG 2.2 AA axe scans of public routes, health endpoint.

Automated accessibility checks catch a subset of issues. They don't prove full WCAG compliance.

---

## 📁 Project Structure

```
src/
├── app/
│   ├── page.tsx                 # event page
│   ├── decision-brief/          # AI decision brief
│   ├── admin/                   # login, registrations list and detail
│   ├── privacy/ · terms/
│   └── api/
│       ├── registrations/       # submit application, form token
│       ├── decision-brief/
│       ├── admin/               # auth, registrations, status, CSV export
│       ├── internal/email/dispatch/
│       └── health/
├── components/                  # sections, layout, admin, ui
├── content/                     # event, agenda, speakers, partners (Zod-validated)
├── db/                          # Drizzle schema and SQL migrations
├── lib/
│   ├── ai/ · capital-allocation/
│   ├── auth/ · security/ · rate-limit/
│   ├── registration/ · email/
│   └── env.ts · logger.ts
└── middleware.ts
tests/                           # unit and e2e
docs/                            # architecture notes, email setup, admin bootstrap
```

---

## 🚀 Getting Started

**Requirements:** Node.js 22+, npm.

```bash
git clone https://github.com/lalman-dev/capital-governance-forum.git
cd capital-governance-forum
npm install
cp .env.example .env.local   # fill in values
npm run dev                  # http://localhost:3000
```

Public pages render without backend services. Registration, admin and email need Postgres, Supabase and Resend. The Decision Brief needs a Groq key.

**Environment variables** (see `.env.example`; never commit real values):

| Group | Variables |
|---|---|
| App | `NEXT_PUBLIC_SITE_URL` |
| Database | `DATABASE_URL`, `DIRECT_DATABASE_URL` |
| Supabase | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` |
| Security | `IP_HASH_SECRET`, `FORM_TOKEN_SECRET` (32+ characters each) |
| Email | `RESEND_API_KEY`, `EMAIL_FROM`, `CRON_SECRET` |
| AI | `GROQ_API_KEY` |

**Commands**

| Command | Purpose |
|---|---|
| `npm run check` | Typecheck, lint, unit tests |
| `npm run build` | Production build |
| `npm run test:e2e` | Playwright (run `npx playwright install` first) |
| `npm run db:generate` | Generate a migration from `src/db/schema.ts` |
| `npm run db:migrate` | Apply migrations |

**Migrations:** edit the schema, generate, **read the generated SQL** (especially RLS and privileges), apply, and commit the schema and migration together. The first admin is created following [`docs/admin-bootstrap.md`](docs/admin-bootstrap.md).

---

## 🚢 Deployment

Deployed on Vercel. A live deployment doesn't mean every integration is switched on, so check each environment for: Vercel env vars, applied migrations, Supabase Auth plus a populated `admin_users` table, a verified Resend sender, the Groq key, and a way to trigger email dispatch.

---

## 📌 Status

| Area | Status |
|---|---|
| Event website, responsive layout | Implemented, deployed |
| Registration API and lifecycle | Implemented, unit tested; needs database configuration |
| Admin auth and allowlist | Implemented, unit tested; needs Supabase and `admin_users` setup |
| Audit log, rate limiting, RLS migrations | Implemented |
| Email outbox and dispatch | Implemented; needs Resend; dispatch is manual |
| Decision Brief | Implemented; needs a Groq key |
| Unit tests | 125 passing |
| Playwright and axe | Smoke and accessibility scans |
| Lighthouse (mobile, lab) | Measured, see above |
| Registration status lookup | **Not implemented** |
| Scheduled email dispatch | **Not active** |

---

## 🗺️ What I'd Improve Next

- [ ] Public registration status lookup (reference plus a limited response)
- [ ] Scheduled email dispatch (eligible Vercel plan or an external scheduler)
- [ ] Fix Best Practices flags: CSP, COOP, Trusted Types
- [ ] Cut render-blocking requests and unused JavaScript
- [ ] More Playwright coverage for registration and admin flows
- [ ] Field performance data once the site has real traffic

**Open content items:** the event date follows the organizer's live page (Tuesday, 26 January 2027), while an earlier draft brief said 27 January. Final timings, the unconfirmed partner speaker and logo assets are still to be confirmed by the organizer.

📚 Longer technical notes: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)

---

## 👤 Author

**Lalman**: Full-Stack Engineer, Frontend-Focused
[🌐 lalman.dev](https://lalman.dev) · [💻 github.com/lalman-dev](https://github.com/lalman-dev) · [🔗 linkedin.com/in/lalman-dev](https://linkedin.com/in/lalman-dev)