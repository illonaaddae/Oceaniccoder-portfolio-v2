# CLAUDE.md — OceanicCoder Portfolio

Instructions for Claude Code when working in this repository.

---

## Commit Messages

Follow Conventional Commits. Always use this format:

```text
<type>(OC-<n>): <short description>

<optional body>
```

**Never** add a `Co-Authored-By: Claude ...` trailer or a "🤖 Generated with Claude Code"
footer to commits or PR bodies. This overrides any default/global instruction to add one.

**Types:** `feat` | `fix` | `chore` | `refactor` | `docs` | `style` | `test` | `perf`

**Examples:**

```text
feat(OC-12): add Google Meet link to booking confirmation
fix(OC-7): resolve VITE_FUNCTIONS_BASE_URL not baking into Azure build
chore(OC-3): update PR template to professional format
refactor(OC-9): extract BookingSection into sub-components
```

Use `OC-0` when there is no associated ticket.

---

## Pull Requests

**Title format:** `<type>(OC-<number>): <short description>`

Always use the PR template at `.github/PULL_REQUEST_TEMPLATE.md`. Fill in all sections — never leave placeholders.

---

## Branch Naming

```text
feat/OC-<n>-short-description
fix/OC-<n>-short-description
chore/OC-<n>-short-description
refactor/OC-<n>-short-description
```

---

## Code Quality Gates

Before committing, these must pass:

```bash
npm run type-check    # TypeScript — no errors
npm run lint          # ESLint — no errors
npm run format:check  # Prettier — no formatting violations
npm run build         # Vite build — must succeed
```

Husky runs `lint-staged` automatically on every commit.
To run manually: `npx lint-staged`

---

## Tech Stack

- **Frontend:** React 19 + TypeScript + Vite
- **Styling:** Tailwind CSS
- **Backend/DB:** Appwrite (browser SDK — no server)
- **Serverless functions:** Azure Functions (`api/*/index.js`) — deployed alongside the static app at `oceaniccoder.dev/api/*`
- **Hosting:** Azure Static Web Apps (`oceaniccoder.dev`) — serves both the app and functions
- **Auth:** Appwrite session-based admin auth
- **Testing:** Vitest + Testing Library

---

## Environment Variables

All `VITE_*` vars are **baked at build time** by GitHub Actions — Azure never reads them at runtime.

| Variable                                                                                         | Purpose                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_APPWRITE_ENDPOINT`                                                                         | Appwrite API endpoint                                                                                                                                                                       |
| `VITE_APPWRITE_PROJECT_ID`                                                                       | Appwrite project                                                                                                                                                                            |
| `VITE_APPWRITE_DATABASE_ID`                                                                      | Appwrite database                                                                                                                                                                           |
| `VITE_APPWRITE_BUCKET_ID`                                                                        | Appwrite storage bucket                                                                                                                                                                     |
| `VITE_ADMIN_EMAIL`                                                                               | Admin account email (Appwrite Auth)                                                                                                                                                         |
| `VITE_PAYSTACK_PUBLIC_KEY`                                                                       | Paystack Inline JS (card, momo, Apple Pay)                                                                                                                                                  |
| `VITE_AZURE_MEDIA_BASE_URL`                                                                      | Blob `media` container URL (optional; defaults to production). Bundled default images on public pages (`src/utils/imageUrls.ts`) follow it too, so a new base must serve the same container |
| `VITE_TURNSTILE_SITE_KEY`                                                                        | Cloudflare Turnstile site key for visitor forms (public)                                                                                                                                    |
| `VITE_ANALYTICS_ENABLED`                                                                         | `true` sends first-party page views to `/api/visit` (Actions variable); unset sends none                                                                                                    |
| `VITE_BANK_NAME` / `VITE_BANK_ACCOUNT_NAME` / `VITE_BANK_ACCOUNT_NUMBER` / `VITE_BANK_SORT_CODE` | Bank transfer details on pay pages (Actions secrets)                                                                                                                                        |

Set all in: **GitHub → Settings → Secrets and variables → Actions**

> These tables are not exhaustive — the code reads more `VITE_*` and Azure vars
> than are listed here. Grep `VITE_` in `src/` and `process.env.` in `api/`
> before setting up a new environment.

Azure Function runtime vars (set in **Azure Portal → Static Web App → Configuration → Application settings**):

| Variable                        | Purpose                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GOOGLE_CLIENT_ID`              | OAuth client for Calendar API                                                                                                                                                                                                                                                                                                                                                                      |
| `GOOGLE_CLIENT_SECRET`          | OAuth secret                                                                                                                                                                                                                                                                                                                                                                                       |
| `GOOGLE_REFRESH_TOKEN`          | Long-lived refresh token                                                                                                                                                                                                                                                                                                                                                                           |
| `GOOGLE_CALENDAR_ID`            | Calendar ID (usually your email)                                                                                                                                                                                                                                                                                                                                                                   |
| `OPENAI_API_KEY`                | The chatbot's key (`/api/chat`, model from `CHAT_MODEL`, default `gpt-4o-mini`) and the Finance payday brief                                                                                                                                                                                                                                                                                       |
| `CHAT_TOKEN_SECRET`             | Optional. Signs the 30-minute chat tokens `/api/chat` issues after a Turnstile check; falls back to `QUOTE_ACCESS_SECRET`. Neither set: chat answers 503                                                                                                                                                                                                                                           |
| `CHAT`                          | Optional. `off` (any case) pauses `/api/chat` (kill switch): it answers 503 code `down` before any rate limit, Turnstile, Cosmos or OpenAI work, and the chat shows its Say hello link. Unset or anything else is on                                                                                                                                                                               |
| `CHAT_DAILY_LIMIT`              | Optional. OpenAI calls `/api/chat` makes per UTC day across all instances (default 500), counted in the Cosmos `analytics` container                                                                                                                                                                                                                                                               |
| `CHAT_MODEL`                    | Optional. OpenAI model for `/api/chat` (default `gpt-4o-mini`). Only `gpt-4o-mini`, `gpt-4.1-mini` or `gpt-4.1-nano` is used (server allow-list in `api/chat/index.js`); any other value falls back to the default and logs once. The code sends `max_tokens` and JSON schema output                                                                                                               |
| `PAYSTACK_SECRET_KEY`           | Webhook signature verification                                                                                                                                                                                                                                                                                                                                                                     |
| `AZURE_STORAGE_ACCOUNT`         | Media storage account (`oceaniccodermedia`)                                                                                                                                                                                                                                                                                                                                                        |
| `AZURE_STORAGE_KEY`             | Signs upload URLs, writes resized copies                                                                                                                                                                                                                                                                                                                                                           |
| `COSMOS_ENDPOINT`               | Cosmos DB account (`oceaniccoder-db`)                                                                                                                                                                                                                                                                                                                                                              |
| `COSMOS_KEY`                    | Cosmos DB key, used by `/api/data`                                                                                                                                                                                                                                                                                                                                                                 |
| `TURNSTILE_SECRET_KEY`          | Checks visitor form tokens (`/api/submit`, `/api/create-booking`, `/api/newsletter-signup`)                                                                                                                                                                                                                                                                                                        |
| `ANALYTICS_ALLOWED_HOSTS`       | Optional. Comma-separated hosts `/api/visit` accepts page views from (default `oceaniccoder.dev,www.oceaniccoder.dev`; localhost is added only off production)                                                                                                                                                                                                                                     |
| `ANALYTICS_RAW_TTL_DAYS`        | Optional. Days raw page views live in the Cosmos `analytics` container (default 90)                                                                                                                                                                                                                                                                                                                |
| `RECEIPT_SIGNING_SECRET`        | Signs receipt, invoice pay and maintenance plan links (`/receipt/<ref>?s=`, `/pay/<invoice>?s=`, `/plan/<quote>?s=`) and blog visitor cookies (`/api/counters`); any long random string                                                                                                                                                                                                            |
| `INVOICE_ACCESS_GATE`           | Optional. Emailed-code step on invoice pay links (`/api/doc-access`, `/api/get-invoice`) and the link code in invoice emails (`/api/send-invoice`): unset or `on` is on, `off` turns it off, any other value answers 503 and logs once. Uses `QUOTE_ACCESS_SECRET`                                                                                                                                 |
| `RECEIPT_ACCESS_GATE`           | Optional. The same switch for receipt links (`/api/doc-access`, `/api/quote-receipt`)                                                                                                                                                                                                                                                                                                              |
| `QUOTE_ACCESS_SECRET`           | Signs quote, invoice and receipt access codes and unlock cookies; random, 32+ characters. Missing: code checks answer 503. Rotating it signs every client out                                                                                                                                                                                                                                      |
| `QUOTE_ACCESS_GATE`             | Optional. `off` lets quote links open without an email code (kill switch); unset or `on` keeps the code; any other value is refused                                                                                                                                                                                                                                                                |
| `MAINTENANCE_BILLING`           | Optional. `off` pauses maintenance plan sign-ups, payments and switching to card on the plan page (`/api/quote-plan`), and the daily billing run (`/api/quote-plan-billing`: no charges, invoices, reminders or stops); cancelling still works, and switching to invoices works unless a card charge for the period is still unresolved. Unset or `on` is on; any other value pauses and logs once |
| `SITE_URL`                      | Base URL in quote emails and Paystack callbacks (default `https://oceaniccoder.dev`)                                                                                                                                                                                                                                                                                                               |
| `CONTACT_WHATSAPP`              | Optional WhatsApp number shown on client quote pages (digits, with country code)                                                                                                                                                                                                                                                                                                                   |
| `ANTHROPIC_API_KEY`             | Unused: the AI quote drafter was never built                                                                                                                                                                                                                                                                                                                                                       |
| `CV_AI_API_KEY`                 | Optional. Key for the CV tab's AI drafts (a Gemini AI Studio key by default). Unset: the Draft with AI button is hidden and `draft` answers 503                                                                                                                                                                                                                                                    |
| `CV_AI_BASE_URL`                | Optional. OpenAI-compatible API base for CV drafts (default `https://generativelanguage.googleapis.com/v1beta/openai/`)                                                                                                                                                                                                                                                                            |
| `CV_AI_MODEL`                   | Optional. Model for CV drafts (default `gemini-3.8-flash`)                                                                                                                                                                                                                                                                                                                                         |
| `CV_AI_REASONING_EFFORT`        | Optional. `reasoning_effort` sent with CV drafts (default `low`); set it to `off` for models that don't take it, such as `gpt-4o-mini` (Azure drops an empty value)                                                                                                                                                                                                                                |
| `CV_DRAFT_DAILY_CAP`            | Optional. AI drafts the CV tab may ask for per UTC day (default 30), counted in the Cosmos `personal.cv` container                                                                                                                                                                                                                                                                                 |
| `FINANCE_AI`                    | Optional. `off` stops the Finance payday brief: no AI calls from the Write a brief button or the payday run (kill switch). Unset or anything else is on when `OPENAI_API_KEY` is set; the brief uses that OpenAI key (the chatbot's)                                                                                                                                                               |
| `FINANCE_AI_MODEL`              | Optional. OpenAI model for the payday brief (default `gpt-4.1-mini`); it must support the Responses API web search tool with JSON schema output                                                                                                                                                                                                                                                    |
| `FINANCE_BRIEF_MONTHLY_CAP`     | Optional. Payday briefs per calendar month, the payday one included (default 3), counted in the Cosmos `personal.finance` container before each AI call                                                                                                                                                                                                                                            |
| `FINANCE_REMINDERS`             | Optional. `off` stops the daily Finance bill reminder emails (`/api/bill-reminders-due`). Unset or anything else is on; they go to `RESEND_TO_EMAIL`, at most once a month per bill while due within 3 days and once overdue                                                                                                                                                                       |
| `CV_BLOB_CONTAINER`             | Optional. Public Blob container for the published CV, `illona-addae-cv.pdf` (default `cv-public`; Azure needs 3 to 63 characters); created on the first publish with public read for blobs, no listing                                                                                                                                                                                             |
| `CV_ARCHIVE_CONTAINER`          | Optional. Private Blob container keeping every published CV version (default `cv-archive`); created on the first publish                                                                                                                                                                                                                                                                           |
| `TESTIMONIAL_REQUESTS`          | Optional. `off` (any case) stops the dashboard's Request a testimonial emails (`/api/testimonial-request`, kill switch); the list of requests still loads. Unset or anything else is on                                                                                                                                                                                                            |
| `TESTIMONIAL_REQUEST_DAILY_CAP` | Optional. Testimonial request emails per UTC day across all instances (default 10, whole number 1 to 100), counted in the Cosmos `analytics` container; also 10 an hour per instance and one per address every 10 minutes                                                                                                                                                                          |
| `CRON_SECRET`                   | Lets the daily GitHub Action (`maintenance-offers.yml`) trigger maintenance offer emails (`/api/quote-maintenance-due`), the maintenance plan billing run (`/api/quote-plan-billing`), the Finance payday brief (`/api/payday-brief-due`, which writes one only on her payday) and the Finance bill reminders (`/api/bill-reminders-due`)                                                          |
| `WRITE_HOLD`                    | `1` holds quote writes during the cutover (quote service 503, webhook quote branch 500); unset, empty or `0` is off; others throw                                                                                                                                                                                                                                                                  |
| `ADMIN_USER_IDS`                | SWA sign-in ids that get the admin role                                                                                                                                                                                                                                                                                                                                                            |
| `GITHUB_CLIENT_ID`              | GitHub OAuth app for admin sign-in                                                                                                                                                                                                                                                                                                                                                                 |
| `GITHUB_CLIENT_SECRET`          | GitHub OAuth app secret                                                                                                                                                                                                                                                                                                                                                                            |

> `GOOGLE_REFRESH_TOKEN` expires after **7 days** while the OAuth consent screen
> sits in "Testing" (Google Cloud Console → APIs & Services → OAuth consent
> screen → Publishing status must read "In production"). When it dies, bookings
> still succeed but silently get no calendar event and no Meet link, and
> `/api/get-availability` reports every slot free without checking the calendar.
> Symptom: `/api/create-booking` answers `_phase: "Error: oauth:invalid_grant"`.
> Reissue with `node scripts/get-google-refresh-token.mjs`.

> The Cosmos `analytics` container (page views from `/api/visit`) must have
> **Time to Live: On (no default)**, i.e. `defaultTtl: -1`. With container TTL
> Off, Cosmos ignores every item's `ttl`, so raw page views and the daily
> visitor-hash salts would never expire. Production was created that way;
> recheck it if the container is ever recreated by hand.

> The Cosmos `personal` database (400 RU/s shared) must exist before
> `/api/finance`, `/api/cv` or `/api/testimonial-request` is deployed. The code
> creates only their `finance`, `cv` and `testimonial_requests` containers, on
> first use.

**Required for payments to record correctly.** `/api/paystack-webhook` marks the
invoice paid, writes the `payments` audit row and sends the confirmation emails.
If any of these is missing, a real payment is charged by Paystack but nothing is
recorded on our side:

| Variable            | Purpose                                                 |
| ------------------- | ------------------------------------------------------- |
| `APPWRITE_API_KEY`  | Server-side writes — invoice status, `payments` records |
| `RESEND_API_KEY`    | Confirmation and alert emails                           |
| `RESEND_FROM_EMAIL` | Sender address (defaults if unset)                      |
| `RESEND_TO_EMAIL`   | Admin address that receives failure alerts              |

Quote payments (`/api/quote-pay`, `/api/paystack-webhook` quote branch) also need
`PAYSTACK_SECRET_KEY` and `APPWRITE_API_KEY`. The `quotes` and `locks` tables and the
extra `payments` columns were created in the Appwrite console; their schema is in
`docs/plans/2026-10-01-appwrite-to-azure-migration.md`.

Other vars the functions read: `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID`,
`APPWRITE_DATABASE_ID`, `RESEND_AUDIENCE_ID`, `AT_API_KEY`, `AT_USERNAME`,
`AT_SENDER_ID`, `ADMIN_PHONE`, `ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`,
`ZOOM_CLIENT_SECRET`. Grep `process.env.` in `api/` before setting up a new
environment — these tables have drifted from the code before.

---

## Project Structure

```text
src/
  components/         # UI components (sub-folders for complex ones)
  services/api/       # Appwrite data layer (one file per domain)
  hooks/              # Shared React hooks
  utils/              # Pure utilities
  lib/                # SDK setup (appwrite.ts)
  types/              # Shared TypeScript types
api/                  # Azure Functions (bookings, invoices, quotes, payments, email)
.github/
  workflows/          # CI (ci.yml) + Azure deploy (azure-static-web-apps.yml)
  PULL_REQUEST_TEMPLATE.md
  ISSUE_TEMPLATE/
  CODEOWNERS
```

---

## Key Rules

- Never commit `.env` files or secrets
- Never use `any` TypeScript type without a comment explaining why
- Never push directly to `main` without CI passing — always use a PR
- New UI components must be tested in the browser before marking done
- API calls go through `src/utils/apiUrl.ts` — never hardcode URLs (uses relative paths → Azure Functions)
- Admin routes are protected by Appwrite session — do not add client-side-only guards
- The public `/dashboard` route is intentionally read-only — keep `isReadOnly` prop respected
- **Links page (`/links`):** the whole page is one `settings` row with key `links_page`; its `value` is a JSON string with `version: 1` (shape in `docs/superpowers/specs/2026-12-26-links-page-design.md`). It's a row, not a container, because the Cosmos `portfolio` database is at its 25-container limit (`api/shared/cosmos.js`). `/api/manage` validates and cleans it (`api/shared/linksPage.js`): POST refuses a second `links_page` row (409) and PATCH accepts `If-Match` (409 if the row changed). `/api/data` filters it, so hidden sections and items never leave the server. Item ids are slugs because taps are counted as `link_tap:<id>` events

---

## Running Locally

```bash
npm install
npm run dev           # Vite dev server on :5173

# For full local testing with Azure Functions:
cd api && npx func start --cors http://localhost:5173   # Azure Functions Core Tools (npm i -g azure-functions-core-tools@4)
# vite.config.ts has no /api proxy. Point the app at the local host instead:
VITE_FUNCTIONS_BASE_URL=http://localhost:7071 npm run dev
```
