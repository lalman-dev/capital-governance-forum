# Capital Governance Forum UAE

> From strategic ambition to investment decisions: Governing capital with confidence.

**Live deployment:** https://capital-governance-forum.vercel.app/

Capital Governance Forum UAE is a full-stack platform built around an invitation-only executive roundtable on capital allocation, investment prioritization, capital governance, risk and long-term value. It combines a bespoke editorial event website with an application-based delegate registration workflow, an authenticated administrative review system, a PostgreSQL backend, transactional email infrastructure, layered security controls, and a supplementary AI-assisted **Capital Allocation Decision Brief**.

The project began as an event-website assignment and evolved into a broader web application. The event remains the product's primary identity; the Decision Brief is an additional engineering capability.

---

## Engineering highlights

- **Full-stack architecture:** Next.js App Router, React, strict TypeScript, PostgreSQL and Drizzle ORM.
- **Delegate application workflow:** Server-side validation, application references, controlled status transitions and human review.
- **Administrative authorization:** Supabase authentication paired with a database-backed allowlist; authentication alone does not grant administrative access.
- **Data integrity:** Transactions, conditional state updates, audit logging and concurrency-aware processing.
- **Transactional email:** Database-backed outbox, idempotency, retry handling, worker fencing and stale-job recovery.
- **Security:** Row-Level Security, request validation, origin guards, server-side rate limiting and pseudonymized IP identifiers.
- **AI decision support:** Deterministic portfolio calculations and optimization, followed by Groq-generated qualitative analysis using structured output and Zod validation.
- **Quality:** Type checking, linting, unit/integration tests, Playwright and automated accessibility checks.
- **Measured performance:** Production PageSpeed/Lighthouse results documented with test conditions and limitations.

---

## Contents

1. [Overview](#overview)
2. [Core capabilities](#core-capabilities)
3. [Event experience and design](#event-experience-and-design)
4. [Delegate registration](#delegate-registration)
5. [Registration status lookup](#registration-status-lookup)
6. [Administrative system](#administrative-system)
7. [Capital Allocation Decision Brief](#capital-allocation-decision-brief)
8. [Architecture](#architecture)
9. [Technology stack](#technology-stack)
10. [Database architecture](#database-architecture)
11. [Security and privacy](#security-and-privacy)
12. [Rate limiting](#rate-limiting)
13. [Transactional email and outbox](#transactional-email-and-outbox)
14. [Testing and quality assurance](#testing-and-quality-assurance)
15. [Performance](#performance)
16. [API overview](#api-overview)
17. [Project structure](#project-structure)
18. [Event content architecture](#event-content-architecture)
19. [Environment configuration](#environment-configuration)
20. [Local development](#local-development)
21. [Database migration workflow](#database-migration-workflow)
22. [Deployment](#deployment)
23. [Engineering principles](#engineering-principles)
24. [Engineering decisions and trade-offs](#engineering-decisions-and-trade-offs)
25. [Limitations and future improvements](#limitations-and-future-improvements)
26. [Current project status](#current-project-status)
27. [License and usage](#license-and-usage)

---

## Overview

The forum is aimed at senior executives and decision-makers in asset-intensive sectors such as energy, water, transport, ports, infrastructure, and oil and gas. The platform has two primary responsibilities:

- **Communicate:** Present the forum's purpose, agenda, speakers, and value to a senior audience with restraint and clarity.
- **Handle delegate applications responsibly:** Validate applications, store them safely, route them through human review, and support applicant follow-up.

The implementation focuses on the application workflows and backend concerns that sit behind an event website—not just its presentation layer.

## Core capabilities

| Area | Capability |
|---|---|
| Event website | Editorial landing page, context, agenda, speakers, takeaways, sponsor and registration content |
| Registration | Application-based intake with server-side validation and `pending_review` status |
| Status lookup | Reference-based status lookup with a deliberately limited response |
| Admin | Supabase-authenticated, allowlist-authorized application review |
| Database | PostgreSQL through Drizzle ORM, versioned SQL migrations and transactional state changes |
| Security | RLS, Zod validation, origin checks, rate limiting and HMAC IP pseudonymization |
| Email | Database-backed transactional outbox and retryable dispatch using Resend |
| AI decision support | Capital Allocation Decision Brief with deterministic analysis, Groq inference and validated structured output |
| Quality | Vitest, React Testing Library, Playwright and axe-core accessibility checks |

## Event experience and design

The visual direction is **premium, institutional, editorial and calm**. Typography establishes hierarchy, whitespace is generous, and purple is used sparingly for emphasis. The design avoids generic event-template styling and unnecessary motion or third-party UI dependencies.

### Brand palette

| Token | Hex |
|---|---|
| Black | `#000000` |
| White | `#FFFFFF` |
| Midnight Purple | `#170430` |
| Purple | `#8427E2` |
| Dark Grey | `#232323` |
| Grey | `#666766` |
| Light Grey | `#E1EBEB` |

**Typography:** Inter via `next/font/google`, with display headlines and restrained body typography.

### Frontend approach

- Next.js App Router with React and strict TypeScript.
- Tailwind CSS v4 with CSS-first configuration; design tokens are maintained in `src/app/globals.css`.
- Component-based implementation and server-first rendering where appropriate.
- Client components are limited to interactive elements such as forms and mobile navigation.
- Responsive layouts for desktop, tablet and mobile.
- Semantic HTML, visible focus states, keyboard interaction and reduced-motion support.

## Delegate registration

Registration is an **application**, not an automatic confirmation. This reflects the curated audience of an invitation-only executive forum.

### Lifecycle

```text
pending_review → approved | declined
```

Additional transitions are controlled by the lifecycle implementation.

### Workflow

- **Form and validation:** Client-side feedback is provided, but browser validation is not trusted. Every submission is validated again on the server with Zod.
- **Reference generation:** Applications receive references in the `CGF-26-XXXXXXXX` format, generated using a cryptographically secure random source.
- **Intake:** New applications enter `pending_review`.
- **Human review:** Authorized administrators approve or decline applications.
- **Lifecycle enforcement:** Transition rules are enforced in backend/database logic. Conditional updates apply only when the record is in the expected prior state, protecting against stale or concurrent updates.
- **Audit logging:** Administrative and lifecycle changes are recorded.

### Registration flow

```mermaid
flowchart LR
    A[Applicant submits form] --> B[Server validation and origin check]
    B --> C[Rate limit]
    C --> D[Create registration and outbox job in one transaction]
    D --> E[pending_review]
    E --> F{Admin review}
    F -->|Approve| G[approved]
    F -->|Decline| H[declined]
```

## Registration status lookup

Applicants can check an application using their registration reference.

- Input is validated before database access.
- Responses are deliberately narrow and do not expose the full application record.
- Lookup requests are protected by the application's origin and rate-limit controls.

This supports applicant follow-up without exposing other applicants' personal information.

## Administrative system

The administration experience is backed by:

- **Supabase Auth** with `@supabase/ssr` for server-side session handling.
- A **database-backed administrator allowlist** (`admin_users`).

> **Authentication is not authorization.** Supabase authentication establishes identity; it does not automatically grant administrator permissions. Every administrative operation checks allowlist membership on the server. Authorization is fail-closed: missing membership or an authorization-check failure results in denied access.

Administrative review and status changes run through server-side code, and lifecycle changes are written to the audit log.

## Capital Allocation Decision Brief

**Route:** `/decision-brief`

The Decision Brief is a supplementary decision-support capability that transforms a capital allocation scenario into a structured executive analysis.

A user describes a scenario involving competing investment priorities, budget constraints, strategic objectives, execution readiness and planning horizons. The application prepares portfolio data and deterministic analysis before the AI interprets the supplied information and produces a brief.

### Brief output

- Executive summary
- Recommendation rationale
- Trade-offs
- Risks and mitigations
- Investment committee questions
- Data limitations

### Separation of responsibilities

The quantitative engine and AI interpretation are deliberately separated:

- **Deterministic analysis:** Application logic calculates and prepares portfolio metrics and optimization results.
- **AI interpretation:** The model interprets the provided scenario and calculated information, then produces qualitative analysis.
- **Structured generation:** Strict structured output constrains the model response to the expected shape.
- **Runtime validation:** Zod validates the returned data before it is sent to the UI.

The AI is not the source of truth for portfolio calculations. It is an interpretation layer that communicates calculated results and surfaces strategic considerations.

### AI implementation

- Provider: Groq inference API
- SDK interface: OpenAI-compatible SDK
- Model configured in the application: `openai/gpt-oss-20b`
- Output: Strict structured JSON / JSON Schema response format
- Validation: Zod schema validation after generation
- Credentials: Server-side only; the API key is not sent to the browser
- API route: Input validation, origin verification and rate limiting before inference

The schema defines the required brief fields, including nested risk information. A response that does not pass validation is not accepted as a valid brief.

### Intended use and limitations

The Decision Brief is decision support. It is not financial advice, investment approval, automated capital allocation, or a substitute for due diligence and executive judgment. AI output can still be inaccurate or incomplete even when it conforms to the expected schema.

### Decision Brief flow

```mermaid
flowchart TD
    A[User scenario] --> B[Input validation]
    B --> C[API route]
    C --> D[Origin verification]
    D --> E[Rate limiting]
    E --> F[Deterministic portfolio analysis]
    F --> G[Optimization engine]
    G --> H[Calculated portfolio data]
    H --> I[Groq inference]
    I --> J[Strict structured output]
    J --> K[Zod validation]
    K --> L[Executive decision brief]
```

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

    subgraph Application[Next.js application]
        API[API routes and server actions]
        V[Zod validation]
        L[Registration lifecycle]
        AU[Authentication and authorization]
        RL[Rate limiting]
    end

    subgraph Infrastructure
        PG[(PostgreSQL)]
        SA[Supabase Auth]
        GR[Groq inference]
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
    API --> GR
    L --> OB
    OB --> RS
```

## Technology stack

| Purpose | Technology |
|---|---|
| Framework | Next.js App Router |
| UI | React |
| Language | TypeScript (strict) |
| Styling | Tailwind CSS v4, CSS custom properties, Inter |
| Backend | Next.js server routes, server actions and Zod |
| Database | PostgreSQL (Supabase), Drizzle ORM, Drizzle Kit |
| Authentication | Supabase Auth, `@supabase/ssr` |
| Security | PostgreSQL RLS, HMAC-SHA256 and cryptographically secure random utilities |
| AI | Groq inference API through an OpenAI-compatible SDK, configured model `openai/gpt-oss-20b`, strict structured output and Zod validation |
| Email | Resend, PostgreSQL-backed transactional outbox |
| Testing | Vitest, React Testing Library, Playwright, `@axe-core/playwright` |
| Hosting | Vercel, Supabase |

## Database architecture

PostgreSQL is the system of record, accessed through Drizzle ORM.

### Main structures

| Table / structure | Role |
|---|---|
| `registrations` | Delegate applications, reference and lifecycle status |
| `admin_users` | Administrator allowlist for authorization |
| Audit log | Record of lifecycle and administrative actions |
| Rate-limit records | Persistent request counters |
| Email outbox | Durable queue of transactional email jobs |

### Practices

- Typed schema definitions in `src/db/schema.ts` shared with application code.
- Version-controlled SQL migrations in `src/db/migrations/`; schema changes are reviewed rather than applied ad hoc.
- Transactions for multi-step changes so related writes succeed or fail together.
- Atomic conditional updates for lifecycle transitions.
- Lazy database client initialization so imports do not unnecessarily connect during builds or code paths that do not use the database.
- Database access is server-side only.

## Security and privacy

Security controls are layered. This documentation describes implemented controls, not a guarantee of invulnerability.

### Database

- Row-Level Security is enabled on application tables.
- Public `anon` and `authenticated` access policies are not permissively configured; privileges are explicitly revoked where required to block direct Data API access.
- The application accesses PostgreSQL through a privileged server-side connection. Public clients do not directly query application tables.

### Application

- Zod validation for request bodies and environment configuration.
- Origin checks on state-changing public endpoints.
- Server-side rate limiting.
- Server-side authentication plus allowlist authorization for admin operations.
- Server-only secrets are excluded from client bundles and Git.

### Privacy

- Structured logging designed to avoid unnecessary personally identifiable information.
- IP addresses are pseudonymized using HMAC-SHA256 with a server-side secret before use in rate-limiting identifiers.
- Registration references use a cryptographically secure random source and are not sequential.
- Status lookup returns limited data.
- Audit logs avoid storing personal data where possible.

### Cryptographic utilities

- Cryptographically secure registration reference generation (`CGF-26-XXXXXXXX`).
- HMAC-SHA256 pseudonymization for IP-derived identifiers.
- Signed form tokens with server-side validation.

## Rate limiting

Public endpoints are protected by a PostgreSQL-backed rate limiter.

- Counters are stored in PostgreSQL and updated atomically, avoiding race conditions in concurrent requests.
- Limits are enforced server-side.
- Rate-limit keys use pseudonymized identifiers rather than raw IP addresses.
- The rate limiter is abstracted so tests can use an in-memory implementation.

Server-side controls matter because client-side checks can be bypassed. Registration, status lookup and AI endpoints all have resource costs and public exposure.

## Transactional email and outbox

Email uses Resend with a transactional outbox.

### Why an outbox?
Sending email inline with registration couples the registration request to an external provider. If the provider is slow or unavailable, registration could fail or email delivery could be lost. The outbox stores the email job in the same database transaction as the application; delivery is processed separately and can be retried.

**Supported email types:** registration received and seat confirmed.

### Reliability features

- Idempotency keys to prevent duplicate jobs.
- `FOR UPDATE SKIP LOCKED` for concurrency-safe job claiming.
- Attempt-count fencing so a stale worker cannot overwrite a newer attempt.
- Stale-lock recovery for jobs claimed by a worker that stopped.
- Exponential backoff with a bounded maximum number of attempts.
- Per-email timeout and structured failure logging.

### Dispatch and scheduling

| Component | Status |
|---|---|
| Outbox implementation | Implemented |
| Dispatch endpoint (`/api/internal/email`) | Implemented; processes due jobs |
| Manual dispatch | Supported |
| Automatic five-minute schedule | Not active on the current Vercel plan |

The dispatch endpoint exists, but automatic scheduling is not active. Queued emails are delivered when dispatch is triggered. Scheduling can be added through an eligible Vercel plan or an external scheduler that calls the protected endpoint.

See [`docs/email-setup.md`](docs/email-setup.md) for the operational guide.

## Testing and quality assurance

| Layer | Tooling | Focus |
|---|---|---|
| Unit and integration | Vitest, React Testing Library | Content validation, schemas, lifecycle, security utilities, reference generation, authorization, rate limiting, database logic, API validation and email outbox |
| End-to-end | Playwright | Desktop/mobile rendering, navigation and registration-related workflows |
| Accessibility | `@axe-core/playwright` | Automated accessibility checks on rendered pages |

### Verification checkpoint

At the last recorded verification checkpoint:

```text
TypeScript:       PASS
ESLint:           PASS
Test files:       19 passed
Tests:            125 passed
Production build:  PASS
```

After the AI provider was switched to Groq, `npm run check` passed again and the Decision Brief was exercised manually in a local environment, where it returned a generated brief. The counts above predate that change, so re-run the commands to reproduce current results.

Automated tests do not cover every workflow. Accessibility tooling detects only a subset of issues; manual keyboard and assistive-technology review remains necessary. Passing automated checks is not a claim of full WCAG conformance.

### Accessibility practices

- Semantic HTML and logical heading hierarchy.
- Skip link and visible focus states.
- Labelled form controls.
- Keyboard-operable navigation and mobile menu.
- Reduced-motion support.

## Performance

The following PageSpeed Insights mobile audit was recorded for the production deployment on **November 28, 2026, at 6:58 PM (GMT+4)**.

**Test conditions:** emulated Moto G Power, Lighthouse 13.6.0, HeadlessChromium 157, Slow 4G throttling, single page session and initial page load.

### Scores

| Category | Score |
|---|---:|
| Performance | 98 |
| Accessibility | 100 |
| Best Practices | 96 |
| SEO | 100 |
| Agentic Browsing | 2/2 |

### Metrics

| Metric | Result |
|---|---:|
| First Contentful Paint | 0.9 s |
| Largest Contentful Paint | 0.9 s |
| Total Blocking Time | 0 ms |
| Cumulative Layout Shift | 0 |
| Speed Index | 3.9 s |

### Context and limitations

- These are lab results from emulated conditions, not real-user performance data.
- PageSpeed reported no field data for the URL at the time of the audit.
- Only the mobile run is documented here; desktop results are not represented.
- Lighthouse's Agentic Browsing category is evolving and may change.

### Findings

The report flagged the items below. They did not prevent the reported scores, but they remain areas for improvement.

| Finding | Estimated impact |
|---|---|
| Render-blocking requests | about 120 ms |
| Improve image delivery | about 154 KiB |
| Legacy JavaScript | about 12 KiB |
| Unused JavaScript | about 20 KiB |
| Long main-thread tasks | 1 long task |
| Best Practices: CSP effectiveness, COOP origin isolation, Trusted Types | flagged for review |

The implementation favors server-first rendering, limited client-side JavaScript, a single font family and original CSS/SVG graphics over heavy image or UI dependencies.

## API overview

Routes are taken from the project structure; confirm methods and payloads in the route handlers.

| Endpoint | Purpose | Protection |
|---|---|---|
| `/api/registrations` | Submit a delegate application | Server-side validation, origin check, rate limiting |
| `/api/registration-status` | Look up an application by reference | Input validation, origin check, rate limiting, limited response |
| `/api/decision-brief` | Generate a Decision Brief | Input validation, origin check, rate limiting, server-side AI credentials |
| `/api/internal/email` | Dispatch due outbox jobs | Protected by a shared dispatch secret |
| `/api/health` | Health check | Public |

Administrative operations are performed server-side behind Supabase authentication and the `admin_users` allowlist.

## Project structure

Illustrative structure; verify the repository for the latest layout.

```text
src/
├── app/
│   ├── admin/                  # Protected admin interface
│   ├── api/
│   │   ├── health/
│   │   ├── registrations/
│   │   ├── registration-status/
│   │   ├── decision-brief/
│   │   └── internal/email/     # Outbox dispatch endpoint
│   ├── decision-brief/         # Capital Allocation Decision Brief
│   ├── globals.css             # Tailwind v4 design tokens and styles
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
│   ├── index.ts                # Lazy database client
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

## Event content architecture

Event information is separated from UI components in `src/content/`, including event metadata, agenda, speakers, partners and attendee preparation.

- **Typed content:** Event content is strongly typed and validated with Zod.
- **Single source of truth:** Content changes are made in content modules rather than scattered through UI components.
- **Derived values:** Agenda times are stored as offsets from the event start time so changing the start time can update the schedule consistently.
- **Honest placeholders:** Unconfirmed content is represented as unconfirmed rather than invented.

## Environment configuration

Environment variables are validated with Zod. `.env.example` is the authoritative list of names and required configuration for the current checkout; values below are illustrative placeholders only.

| Category | Purpose |
|---|---|
| Database | Server-side PostgreSQL connection strings |
| Supabase | Project URL and client-safe anon key, plus server-only credentials where configured |
| Security | HMAC/IP hashing and form-token signing secrets |
| Email | Resend API key and sender address |
| AI | Groq API key for server-side Decision Brief generation |
| Dispatch | Secret protecting the internal email-dispatch endpoint |

Example placeholders:

```env
DATABASE_URL="postgresql://user:password@host:5432/dbname"
NEXT_PUBLIC_SUPABASE_URL="https://your-project.supabase.co"
GROQ_API_KEY="your-groq-api-key"
RESEND_API_KEY="your-resend-api-key"
```

Only variables prefixed with `NEXT_PUBLIC_` are intended to be exposed to the browser. Server-only credentials must never be committed to Git or included in client bundles.

## Local development

### Prerequisites

- Node.js 22+
- npm
- Git
- Supabase project and PostgreSQL configuration for backend workflows
- Resend credentials for email functionality
- Groq API key for AI Decision Brief generation

### Setup

```bash
npm install
cp .env.example .env.local
# Fill in the required values in .env.local
npm run dev
```

The development server runs at:

```text
http://localhost:3000
```

### Quality commands

Confirm script names in `package.json`; the currently used commands include:

```bash
npm run check
npm run build
npm run test:e2e
```

The `check` script runs the project's type checking, linting and tests. Backend workflows require their corresponding services and environment variables; public pages can render without all backend integrations configured.

## Database migration workflow

Schema changes are managed with Drizzle Kit and committed SQL migrations.

1. Update the schema in `src/db/schema.ts`.
2. Generate a migration using the project's Drizzle scripts.
3. Review the generated SQL, especially security, RLS and privilege statements.
4. Apply the migration to the intended database.
5. Commit the schema and migration together.

Use the migration scripts defined in `package.json`. Avoid undocumented manual production database changes.

## Deployment

The application is deployed on Vercel: https://capital-governance-forum.vercel.app/

A deployment does not automatically mean every integration is operational. Verify the configuration for each environment:

- Vercel environment variables (production, preview and development as appropriate).
- Supabase Postgres and applied migrations.
- Supabase Auth settings and populated `admin_users` allowlist.
- Resend API key and verified sender/domain configuration.
- Groq API key for Decision Brief inference.
- Email dispatch scheduling. It is not currently active: the earlier Vercel Cron configuration was removed because it was incompatible with the current plan.

## Engineering principles

- **Security by design:** RLS, validation, origin checks and rate limiting are layered.
- **Runtime validation:** TypeScript provides compile-time checks; Zod validates runtime input, configuration and AI output.
- **Fail closed:** Admin authorization denies access when allowlist membership is missing or cannot be verified.
- **Atomicity and integrity:** Lifecycle changes and outbox writes are transactional; conditional updates prevent stale writes.
- **Idempotency and resilience:** Outbox jobs use idempotency, bounded retries and concurrency controls.
- **Privacy-aware data handling:** IP-derived identifiers are pseudonymized and status lookup exposes limited data.
- **Separation of concerns:** UI, content, business logic, persistence and external providers are isolated.
- **Testability:** Interfaces permit test doubles for components such as rate limiting.
- **Accessibility and restraint:** Semantic markup, keyboard support, reduced motion and limited client JavaScript.

## Engineering decisions and trade-offs

These are engineering rationales based on the implementation rather than a claim that every decision was formally documented at the time.

| Decision | Rationale | Trade-off |
|---|---|---|
| Application-based registration and human review | An invitation-only forum needs audience curation | Requires an administrative workflow and status tracking |
| Explicit lifecycle with conditional updates | Protects against stale or concurrent status changes | More involved write logic than a simple update |
| Server-side Zod validation | Client checks can be bypassed | Validation logic must be maintained at the server boundary |
| Admin allowlist separate from authentication | Signing in should not automatically grant privileged access | Admins need provisioning in both Auth and the allowlist |
| RLS with server-only database access | Prevents direct public access to application tables | Data access must go through application code |
| Transactional email outbox | Registration can persist independently of email provider availability | Requires a dispatcher and scheduler for automatic delivery |
| PostgreSQL-backed rate limiter | Avoids a separate Redis dependency and works across server instances | Adds database work to public requests |
| Deterministic calculations separated from AI | Keeps numerical results reproducible and makes AI an interpretation layer | Requires separate calculation and narrative responsibilities |
| Strict structured AI output plus Zod validation | Enforces a response contract before the UI receives AI data | Schema updates must be reflected in generation constraints and validation |
| AI as a supplementary capability | The forum website remains the product | The AI feature is intentionally not the main event experience |
| Editorial, typography-led design | Fits an executive audience and keeps the experience restrained | Less visual spectacle than template-driven event sites |
| Cron removed from deployment configuration | The documented schedule was incompatible with the current plan | Automatic email dispatch is not active without an external/eligible scheduler |

## Limitations and future improvements

### Current limitations

- Automatic email dispatch is not scheduled; queued messages require dispatch to be triggered.
- The PageSpeed report identified opportunities for image delivery, JavaScript reduction, render-blocking resources and security best-practice review.
- Performance scores are lab measurements; field data was unavailable at the time of the audit.
- Automated accessibility testing does not replace manual keyboard or assistive-technology testing.
- AI output is probabilistic and may still be wrong or incomplete; schema validity does not guarantee factual correctness.
- Automated tests do not cover every workflow or production failure mode.

### Future improvements

- Add an active scheduler for outbox dispatch.
- Integrate production error monitoring and observability.
- Add real-user performance monitoring when traffic permits.
- Continue optimizing image delivery and unused JavaScript.
- Add AI evaluation cases for factual grounding, output quality and failure handling.
- Expand integration testing and manual accessibility review.

## Current project status

Status reflects the most recently documented project checkpoint. Features that depend on external services require configuration and production verification.

| Area | Status |
|---|---|
| Event website and responsive UI | Implemented and deployed |
| Typed content architecture | Implemented |
| Delegate registration workflow and lifecycle | Implemented |
| Registration status lookup | Implemented |
| Admin authentication and authorization | Implemented; requires Supabase configuration and allowlist |
| PostgreSQL, Drizzle and migrations | Implemented; requires database configuration and applied migrations |
| RLS and security controls | Implemented |
| Rate limiting and audit logging | Implemented |
| Email outbox and dispatch endpoint | Implemented; requires Resend configuration |
| Automatic scheduled email dispatch | Not active; requires eligible hosting plan or external scheduler |
| AI Decision Brief | Implemented; Groq API configuration required |
| Structured AI response validation | Implemented using strict structured output and Zod |
| Unit and integration tests | Implemented |
| E2E and accessibility checks | Implemented; coverage is not exhaustive |
| PageSpeed mobile audit | Recorded lab results; no field data available in the report |
| Desktop audit | Not recorded in this document |

## License and usage

Project usage terms have not been specified. Event content, sponsor branding and speaker information belong to their respective owners and should be treated as confidential unless cleared for release.