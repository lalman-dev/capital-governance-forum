# Capital Governance Forum UAE

> From strategic ambition to investment decisions: Governing capital with confidence.

**Live deployment:** https://capital-governance-forum.vercel.app/

Capital Governance Forum UAE is a full-stack web platform built around an invitation-only executive roundtable on capital allocation, investment prioritisation, capital governance, risk and long-term value. It pairs a bespoke editorial event website with an application-based delegate registration workflow, an authenticated admin review system, a PostgreSQL backend, a transactional email outbox, layered security controls, and a supplementary AI-assisted **Capital Allocation Decision Brief**.

The project began as an event-website assignment and grew into a broader platform. The event remains its primary identity; the AI feature is an additional engineering capability, not the point of the product.

---

## Contents

1. [Overview](#overview)
2. [Core capabilities](#core-capabilities)
3. [Event experience and design](#event-experience-and-design)
4. [Delegate registration](#delegate-registration)
5. [Registration status lookup](#registration-status-lookup)
6. [Administrative system](#administrative-system)
7. [Capital Allocation Decision Brief (AI)](#capital-allocation-decision-brief-ai)
8. [Architecture](#architecture)
9. [Technology stack](#technology-stack)
10. [Database architecture](#database-architecture)
11. [Security and privacy](#security-and-privacy)
12. [Rate limiting](#rate-limiting)
13. [Transactional email and outbox](#transactional-email-and-outbox)
14. [Testing and quality assurance](#testing-and-quality-assurance)
15. [Performance (PageSpeed Insights)](#performance-pagespeed-insights)
16. [Project structure](#project-structure)
17. [Event content architecture](#event-content-architecture)
18. [Environment configuration](#environment-configuration)
19. [Local development](#local-development)
20. [Database migration workflow](#database-migration-workflow)
21. [Deployment](#deployment)
22. [Engineering principles](#engineering-principles)
23. [Engineering decisions and trade-offs](#engineering-decisions-and-trade-offs)
24. [Limitations, improvements and lessons](#current-limitations)
25. [Current project status](#current-project-status)

---

## Overview

The event is aimed at senior executives and decision-makers in asset-intensive sectors: energy, water, transport, ports, infrastructure, and oil and gas. The platform has to do two jobs well:

- **Communicate** the forum's purpose, agenda, speakers and value to a senior audience, with restraint and clarity.
- **Handle delegate applications responsibly**: validate them, store them safely, route them through human review, and keep applicants informed.

## Core capabilities

| Area | What it provides |
|---|---|
| Event website | Bespoke, typography-led editorial site: hero, context, agenda, speakers, takeaways, sponsor, registration |
| Registration | Application-based workflow with server-side validation and `pending_review` intake |
| Status lookup | Reference-based lookup returning limited, privacy-aware data |
| Admin | Supabase-authenticated, allowlist-authorised review of applications |
| Database | PostgreSQL via Drizzle ORM, versioned SQL migrations, transactional state changes |
| Security | Row-Level Security, Zod validation, origin guards, rate limiting, HMAC IP pseudonymisation |
| Email | Database-backed transactional outbox with retry and concurrency-safe dispatch (Resend) |
| AI | Gemini-powered `/decision-brief` producing a validated, structured executive brief |
| Quality | Vitest, React Testing Library, Playwright, axe-core accessibility checks |

---

## Event experience and design

The site is deliberately not a generic event template. The direction is **premium, institutional, editorial and calm**: typography carries the hierarchy, whitespace is generous, and purple is used sparingly for emphasis.

**Brand palette**

| Token | Hex |
|---|---|
| Black | `#000000` |
| White | `#FFFFFF` |
| Midnight Purple | `#170430` |
| Purple | `#8427E2` |
| Dark Grey | `#232323` |
| Grey | `#666766` |
| Light Grey | `#E1EBEB` |

**Typography:** Inter via `next/font/google`: extra-light display headlines, regular body text.

**Frontend approach**

- Next.js App Router with React and strict TypeScript.
- Tailwind CSS v4 using CSS-first configuration; design tokens live as CSS custom properties and theme tokens in `src/app/globals.css`.
- Component-based architecture, server-first rendering where applicable, with client components limited to interactive pieces (for example the mobile navigation and forms).
- Responsive layouts for desktop, tablet and mobile, including a dedicated mobile menu rather than a shrunken desktop nav.

---

## Delegate registration

Registration is an **application**, not an automatic confirmation. That fits an invitation-only executive event: the organisers review each applicant against the intended audience.

Lifecycle:

```
pending_review → approved | declined
```

Further controlled transitions are handled by the lifecycle implementation.

How the workflow is structured:

- **Form and validation.** The browser form gives immediate feedback, but it is not trusted. Every submission is re-validated on the server with Zod schemas.
- **Reference generation.** Each application receives a reference of the form `CGF-26-XXXXXXXX`, generated from a cryptographically secure random source.
- **Intake status.** New applications are stored as `pending_review`.
- **Review.** Admins approve or decline from the admin interface.
- **Lifecycle enforcement.** Transition rules live in backend logic and the database layer, not frontend state. Updates are atomic and use optimistic status matching: a transition is applied only if the row is still in the expected status, so concurrent or stale updates cannot silently overwrite each other.
- **Audit logging.** Lifecycle changes are recorded in an audit log.

---

## Registration status lookup

Delegates can check an application using their registration reference.

- Input is validated server-side before any database access.
- The response is deliberately narrow: it returns status information, not the full submitted record.
- Lookup requests pass through the same security controls as other public API routes (origin checks and rate limiting).

This lets applicants follow up without exposing other people's personal data.

---

## Administrative system

Admins manage applications through a protected interface backed by:

- **Supabase Auth** with `@supabase/ssr` for server-side session handling.
- A **database-backed administrator allowlist** (`admin_users`).

> **Authentication is not authorisation.** Signing in with Supabase proves who a user is; it does not make them an administrator. Every admin operation is checked server-side against the allowlist, and the check is **fail-closed**: if the user is missing from the allowlist, or the check cannot be completed, access is denied.

Admin-only operations (reviewing applications and changing registration status) run through server-side code that verifies the session and allowlist membership before touching data, and lifecycle changes are written to the audit log.

---

## Capital Allocation Decision Brief (AI)

**Route:** `/decision-brief`

A supplementary feature that shows how AI can help structure a capital allocation discussion. A user describes a scenario (competing investment priorities, a constrained budget, strategic objectives, execution readiness, planning horizon) and receives a structured executive brief.

**Output sections**

- Executive summary
- Investment rationale
- Trade-offs
- Risks and mitigations
- Committee questions
- Data limitations

**What it is and is not.** The brief is **decision support**. It helps organise analysis, surface trade-offs and prompt better questions for a committee. It is not financial advice, not an investment approval, not automated capital allocation, and not a substitute for due diligence or executive judgment.

**Implementation**

- Google Gemini through the `@google/genai` SDK, called **server-side only**; the API key is never sent to the browser.
- Structured JSON output constrained by a response schema.
- Server-side validation of the model response with Zod before anything reaches the UI.
- Input validation, origin checks and rate limiting in front of the model call.
- Deterministic scenario preparation and calculations run on the server so the model receives prepared data rather than raw free text alone.

```mermaid
flowchart TD
    A[User scenario] --> B[Client validation]
    B --> C[Server API route]
    C --> D[Security and origin checks]
    D --> E[Rate limiting]
    E --> F[Scenario preparation and server-side calculations]
    F --> G[Gemini API]
    G --> H[Structured JSON response]
    H --> I[Zod validation]
    I --> J[Executive decision brief]
```

---

## Architecture

```mermaid
flowchart LR
    subgraph Presentation
        W[Event website]
        R[Registration form]
        S[Status lookup]
        D[Decision Brief UI]
        A[Admin interface]
    end

    subgraph Application["Application (Next.js server)"]
        API[API routes and server actions]
        V[Zod validation]
        L[Registration lifecycle]
        AU[Authentication and authorisation]
        RL[Rate limiting]
    end

    subgraph Infrastructure
        PG[(PostgreSQL)]
        SA[Supabase Auth]
        GM[Gemini]
        RS[Resend]
        OB[(Email outbox)]
    end

    W --> API
    R --> API
    S --> API
    D --> API
    A --> API
    API --> V
    API --> L
    API --> AU
    API --> RL
    L --> PG
    RL --> PG
    AU --> SA
    AU --> PG
    API --> GM
    L --> OB
    OB --> RS
```

---

## Technology stack

| Purpose | Technology |
|---|---|
| Framework | Next.js (App Router), React, TypeScript (strict) |
| Styling | Tailwind CSS v4, CSS custom properties, Inter |
| Backend | Next.js server routes, Zod |
| Database | PostgreSQL (Supabase), Drizzle ORM, Drizzle Kit |
| Auth | Supabase Auth, `@supabase/ssr` |
| Security | PostgreSQL RLS, HMAC-SHA256, CSPRNG utilities |
| AI | Google Gemini, `@google/genai` |
| Email | Resend, PostgreSQL-backed outbox |
| Testing | Vitest, React Testing Library, Playwright, `@axe-core/playwright` |
| Hosting | Vercel, Supabase |

---

## Database architecture

PostgreSQL is the system of record, accessed through Drizzle ORM.

**Main structures**

| Table | Role |
|---|---|
| `registrations` | Delegate applications, reference and lifecycle status |
| `admin_users` | Administrator allowlist used for authorisation |
| audit log | Record of lifecycle and administrative actions |
| rate-limit records | Persistent counters for request limiting |
| email outbox | Durable queue of transactional email jobs |

**Practices**

- Typed schema definitions (`src/db/schema.ts`) shared with application code.
- Version-controlled SQL migrations (`src/db/migrations/`); schema changes are reviewed as SQL, never applied ad hoc.
- PostgreSQL transactions for multi-step changes, so related writes succeed or fail together (for example, a status change and its outbox job).
- Atomic, conditional updates for lifecycle transitions (optimistic status matching).
- Lazy database client initialisation (`src/db/index.ts`), so importing the module does not open a connection during builds or in code paths that never touch the database.
- Database access happens server-side only.

---

## Security and privacy

Controls are layered; no single layer is relied on alone. This list describes implemented controls, not a guarantee of invulnerability.

**Database**

- Row-Level Security is enabled on application tables.
- No permissive `anon` or `authenticated` policies; privileges are explicitly revoked, which blocks direct access through the Supabase Data API.
- The application reaches Postgres through a privileged **server-side** connection. Public clients never query tables directly.

**Application**

- Zod validation of all request bodies and environment variables, on the server.
- Origin guards on state-changing public endpoints.
- Database-backed rate limiting (see below).
- Server-side authentication plus allowlist authorisation, fail-closed.
- Server-only secrets are kept out of client bundles and out of Git.

**Privacy**

- PII-conscious structured logging.
- IP addresses are pseudonymised using **HMAC-SHA256** with a server-side secret before use in rate limiting or logs.
- Registration references use a CSPRNG, so they are not guessable or sequential.
- The status lookup returns limited data.
- Audit logs are designed to avoid storing personal data where possible.

**Cryptographic utilities**

- CSPRNG-based reference generation (`CGF-26-XXXXXXXX`).
- HMAC-SHA256 IP hashing.
- Signed form tokens with secure validation.

---

## Rate limiting

Public endpoints are protected by a PostgreSQL-backed rate limiter.

- Counters are stored in the database and updated with an **atomic UPSERT**, so concurrent requests cannot race past the limit.
- Limits are enforced server-side, and keys use pseudonymised identifiers rather than raw IPs.
- The limiter sits behind an interface, so tests can use an in-memory test double instead of a database.

Server-side limits matter because client-side checks are trivially bypassed, and the registration, lookup and AI endpoints are all public and each has a cost (database writes, email, model calls).

---

## Transactional email and outbox

Email uses **Resend** with a **transactional outbox**.

**Why an outbox.** Sending email directly inside a registration request couples data integrity to a third-party service: if the provider is slow or down, either the registration fails or the email is silently lost. Instead, the email job is written to the database in the **same transaction** as the registration. Delivery then happens separately and can be retried.

**Supported emails:** registration received, seat confirmed.

**Reliability features**

- Idempotency keys to prevent duplicate jobs.
- `FOR UPDATE SKIP LOCKED` for concurrency-safe job claiming across workers.
- Attempt-count worker fencing so a stale worker cannot overwrite a newer attempt.
- Stale-lock recovery for jobs claimed by a worker that died.
- Exponential backoff (1, 2, 4, then 8 minutes) with a bounded maximum number of attempts.
- Per-email timeout and structured logging of failures.

**Dispatch and scheduling**

| Piece | State |
|---|---|
| Outbox implementation | Implemented |
| Dispatch API endpoint (`/api/internal/email`) | Implemented; processes due jobs |
| Manual dispatch | Supported |
| Automatic five-minute schedule (`*/5 * * * *`) | **Not active.** A Vercel Cron config targeting this interval was removed (`vercel.json` no longer exists) because it was incompatible with the current Vercel plan; sub-daily cron needs Pro or Enterprise |

The dispatch endpoint exists, but nothing calls it on a schedule today. Queued emails are delivered only when dispatch is triggered manually. Options for the future: a Vercel plan with sub-daily cron, or an external scheduler that calls the endpoint with its shared secret. See [`docs/email-setup.md`](docs/email-setup.md) for the operational guide.

---

## Testing and quality assurance

| Layer | Tooling | Typical coverage |
|---|---|---|
| Unit / integration | Vitest, React Testing Library | Content validation, registration schemas, lifecycle state machine, security utilities, reference generation, auth and authorisation logic, rate limiting, database logic, API validation, email outbox |
| End-to-end | Playwright | Desktop and mobile projects, navigation, page rendering, registration-related flows, responsive behaviour |
| Accessibility | `@axe-core/playwright` | Automated checks on rendered pages |

**Latest local verification checkpoint** (as reported by the maintainer, not a permanent guarantee):

```text
TypeScript:        PASS
ESLint:            PASS
Test files:        19 passed
Tests:             125 passed
Production build:  PASS
```

What these protect against: invalid input reaching the database (schemas), illegal registration status changes (lifecycle), unauthorised admin access (authorisation), duplicate or racing writes (atomic updates, rate limiting), lost or duplicated emails (outbox), and malformed AI output reaching the UI (response validation). Run the project's scripts from `package.json` to reproduce.

Automated tests do not cover every workflow, and automated accessibility checks catch only part of what matters. Passing axe checks is not a claim of full WCAG compliance; manual review with keyboard and assistive technology is still needed.

**Accessibility practices:** semantic HTML, a logical heading hierarchy, visible focus states, skip link, labelled form fields, keyboard-operable navigation (including the mobile menu), and `prefers-reduced-motion` support.

---

## Performance (PageSpeed Insights)

Audit of the production deployment (https://capital-governance-forum.vercel.app/) run through **PageSpeed Insights**, mobile, on **November 28, 2026, 6:58 PM (GMT+4)**.

**Test conditions:** emulated Moto G Power, Lighthouse 13.6.0, HeadlessChromium 157, Slow 4G throttling, single page session, initial page load.

| Category | Score |
|---|---:|
| Performance | 98 |
| Accessibility | 100 |
| Best Practices | 96 |
| SEO | 100 |
| Agentic Browsing | 2/2 |

| Metric | Result |
|---|---:|
| First Contentful Paint | 0.9 s |
| Largest Contentful Paint | 0.9 s |
| Total Blocking Time | 0 ms |
| Cumulative Layout Shift | 0 |
| Speed Index | 3.9 s |

**How to read these numbers**

- They are **lab results** from emulated conditions. PageSpeed Insights reported **no real-user (field) data** for this URL, so nothing here describes real-user experience.
- Only the mobile run is reported. No desktop results are included.
- "Agentic Browsing" is a new Lighthouse category that checks how well a page works for AI agents. Lighthouse labels it as still under development and subject to change.

**Open findings from the same report**

These are the opportunities PageSpeed flagged. They do not block the scores above, but they are the next things to look at.

| Finding | Estimated impact |
|---|---|
| Render-blocking requests | about 120 ms |
| Improve image delivery | about 154 KiB |
| Legacy JavaScript | about 12 KiB |
| Reduce unused JavaScript | about 20 KiB |
| Long main-thread tasks | 1 long task found |
| Best Practices: CSP effectiveness against XSS, COOP origin isolation, Trusted Types | flagged under Trust and Safety |

Accessibility scored 100, but Lighthouse itself notes that automated checks cover only a subset of issues. Its manual checklist (focus order, keyboard operation, focus not trapped, landmarks, labels on custom controls) still needs a human pass. The SEO report also lists structured data validity as a manual check.

The design favours a light page: server-first rendering, no external UI or icon libraries, one font loaded through `next/font`, and original CSS/SVG graphics instead of heavy imagery.

---

## Project structure

Illustrative; check the repository for the current layout.

```text
src/
├── app/
│   ├── admin/                  # Admin interface (protected)
│   ├── api/
│   │   ├── health/
│   │   ├── registrations/
│   │   ├── registration-status/
│   │   └── internal/email/     # Outbox dispatch endpoint
│   ├── decision-brief/         # AI Decision Brief
│   ├── globals.css             # Design tokens (Tailwind v4)
│   ├── layout.tsx
│   ├── page.tsx
│   └── robots.ts
├── components/
│   ├── event/
│   ├── registration/
│   ├── decision-brief/
│   └── shared/
├── content/                    # Typed event content
├── db/
│   ├── index.ts                # Lazy client
│   ├── schema.ts
│   └── migrations/
└── lib/
    ├── auth/
    ├── ai/
    ├── email/
    ├── registration/
    ├── rate-limit/
    └── security/

tests/
├── unit/
└── e2e/

docs/
└── email-setup.md
```

---

## Event content architecture

Event information is separated from UI components in `src/content/`: event metadata, agenda, speakers, partners and attendee preparation.

- **Typed and validated.** Content is strongly typed and validated with Zod.
- **Single source of truth.** Updating a date, a time or a speaker means editing content, not components.
- **Derived values.** Agenda times are stored as offsets from the start time, so changing the start time updates the whole run-of-show.
- **Placeholders stay honest.** Unconfirmed items (for example a speaker not yet announced) render as "to be announced" rather than invented details.

---

## Environment configuration

Environment variables are validated at startup with Zod, so a misconfigured deployment fails loudly rather than behaving unpredictably. Names below are categories with placeholder values; see `.env.example` for the authoritative list.

| Category | Purpose |
|---|---|
| Database | Server-side Postgres connection string |
| Supabase | Project URL and public anon key (client-safe), plus any server-only keys |
| Security | Secrets for HMAC IP hashing and form-token signing |
| Email | Resend API key and sender address |
| AI | Gemini API key |
| Cron / dispatch | Shared secret protecting the dispatch endpoint |

```bash
# Illustrative placeholders only. Never commit real values.
DATABASE_URL="postgresql://user:password@host:5432/dbname"
NEXT_PUBLIC_SUPABASE_URL="https://your-project.supabase.co"
GEMINI_API_KEY="your-gemini-api-key"
RESEND_API_KEY="your-resend-api-key"
```

Only variables prefixed `NEXT_PUBLIC_` are exposed to the browser. Everything else is server-only and must never be committed to Git.

---

## Local development

**Prerequisites:** Node.js 22+, npm, Git, and a Supabase project for backend features (plus Resend and Gemini credentials if you want to exercise email and the Decision Brief).

```bash
npm install
cp .env.example .env.local   # then fill in values
npm run dev
```

The app runs at http://localhost:3000.

Quality commands (confirm exact names in `package.json`):

```bash
npm run check       # lint / type checks
npm run build       # production build
npm run test:e2e    # Playwright end-to-end tests
```

The front-end pages render without backend credentials; registration, admin, email and AI features need the relevant environment variables.

---

## Database migration workflow

Schema changes are managed with Drizzle Kit and committed SQL migrations.

1. Edit the schema in `src/db/schema.ts`.
2. Generate a migration with Drizzle Kit.
3. **Review the generated SQL**, especially RLS statements and privilege revocations.
4. Apply the migration to the target database.
5. Commit the schema change and the migration together.

Use the migration scripts defined in `package.json` rather than editing a production database by hand.

---

## Deployment

The application is deployed on **Vercel**: https://capital-governance-forum.vercel.app/

A live deployment does not mean every backend integration is production-ready. Each of the following depends on configuration outside the code:

- Vercel environment variables (production and preview)
- Supabase Postgres and applied migrations
- Supabase Auth settings and populated `admin_users` allowlist
- Resend domain/sender verification and API key
- Gemini API key and quota
- Email dispatch scheduling (see the cron limitation above)

---

## Engineering principles

- **Security by design.** RLS, validation, origin checks and rate limits are layered; server-only secrets stay server-side.
- **Runtime validation over trust.** TypeScript covers compile time; Zod covers requests, environment and AI output at runtime.
- **Fail closed.** Authorisation denies on missing allowlist membership or errors.
- **Atomicity and data integrity.** Lifecycle changes and outbox writes happen in transactions; conditional updates prevent lost writes.
- **Idempotency and reliability.** Outbox jobs use idempotency keys, fenced workers and bounded retries.
- **Privacy-conscious data handling.** Pseudonymised IPs, PII-aware logs, limited lookup responses.
- **Separation of concerns.** Content, UI, business logic, persistence and external providers live in separate modules.
- **Testability.** Interfaces such as the rate limiter allow test doubles.
- **Accessibility and restraint.** Semantic markup, keyboard support, reduced motion, minimal client JavaScript.

---

## Engineering decisions and trade-offs

The rationale below is engineering reasoning inferred from the architecture, not a record of formal decision documents.

| Decision | Why | Trade-off |
|---|---|---|
| Application-based registration with review | An invitation-only executive event needs curation, not auto-confirmation | Adds an admin workflow and a status lookup to build and maintain |
| Explicit lifecycle with conditional updates | Prevents stale or concurrent status changes from overwriting each other | More careful write logic than a plain `UPDATE` |
| Server-side validation (Zod) on top of form checks | Client checks are bypassable | Validation rules live in two places in the UI and API |
| Admin allowlist separate from Supabase Auth | Authentication alone must not grant admin rights | Admins must be provisioned in the database as well as in Auth |
| RLS enabled, no public policies, server-only DB access | Public clients cannot read tables via the Data API | All data access must go through application code |
| Email outbox instead of sending inline | Registration succeeds even if the email provider is down | Needs a dispatcher; delivery is not instant without a scheduler |
| Database-backed rate limiter | Works on serverless without extra infrastructure such as Redis | Adds database writes on public endpoints |
| AI output schema plus Zod validation | Model output is probabilistic; the UI should only render validated structure | Some responses are rejected rather than shown |
| AI kept as a supplementary feature | The event is the product; the brief demonstrates a capability | Less prominence for the AI work |
| Typography-led, restrained design | Suits a senior audience and keeps the page light | Less visual spectacle than a typical event site |
| Cron removed from Vercel config | The five-minute schedule was incompatible with the current plan | Automatic email dispatch is not active |

---

## Current limitations

- Automatic email dispatch is not scheduled (see above).
- PageSpeed Insights flagged small opportunities: image delivery, legacy JavaScript, unused JavaScript, render-blocking requests and one long main-thread task.
- Lighthouse and PageSpeed figures are lab results; no real-user monitoring or field data exists for the site.
- Automated accessibility checks do not replace manual keyboard and assistive-technology testing, and this README does not claim a specific WCAG conformance level.
- AI output is probabilistic and can be incomplete or wrong; it is decision support only.
- Test coverage is broad but not exhaustive.

## Future improvements

These are plans, not implemented features.

- An active scheduler for outbox dispatch.
- Error monitoring and production observability.
- Real-user performance monitoring.
- Responsive image optimisation and trimming unused or legacy JavaScript.
- AI evaluation tests for brief quality and validation failures.
- Expanded integration and manual accessibility testing.

## Lessons learned

- **The interface was the smaller part.** Registration, review, email and security took more design effort than the pages themselves.
- **Lifecycle rules belong in the backend.** Conditional, atomic updates removed a whole class of race conditions that front-end checks cannot prevent.
- **Hosting constraints are design inputs.** Plan limits on cron forced a clear split between "the endpoint exists" and "it runs automatically", and honest documentation of that gap.
- **Validate AI output like any untrusted input.** Schema plus Zod validation keeps unpredictable output away from the UI.
- **Measure before claiming.** Lab scores are useful, but they are not field data, and the README says so.

---

## Current project status

Status labels reflect what is described by the project maintainers; items marked *requires configuration* depend on credentials or services outside this repository.

| Area | Status |
|---|---|
| Event website and responsive UI | Implemented, deployed |
| Typed content architecture | Implemented |
| Registration workflow and lifecycle | Implemented |
| Registration status lookup | Implemented |
| Admin authentication and authorisation | Implemented; requires Supabase and allowlist configuration |
| PostgreSQL, Drizzle, migrations | Implemented; requires database and applied migrations |
| RLS and security controls | Implemented |
| Rate limiting, audit logging | Implemented |
| Email outbox and dispatch endpoint | Implemented; requires Resend configuration |
| Automatic scheduled email dispatch | **Not active on Vercel Hobby**; needs Pro/Enterprise or an external scheduler |
| AI Decision Brief | Implemented; requires Gemini API key |
| Unit and integration tests | Implemented |
| E2E and accessibility tests | Implemented; coverage is not exhaustive |
| PageSpeed Insights mobile audit | Completed (lab results above; no field data available) |

---

## License and usage

Project usage terms have not been specified. Event content, sponsor branding and speaker information belong to their respective owners and should be treated as confidential unless cleared for release.