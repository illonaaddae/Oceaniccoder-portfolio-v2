# CV AI Drafts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a project row in the CV tab, "Draft with AI" asks an OpenAI-compatible model (Gemini by default) for a role line and 3 to 5 bullets, saves them as a draft, and lets the owner edit and approve or discard it.

**Architecture:** A provider client and validator in `api/shared/cv/draft.js` (fetch injected), three new `/api/cv` actions (`draft`, `approveDraft`, `discardDraft`) that reserve the daily cap in a versioned write before calling the model, a server-side project reader for grounding, and a draft panel on project rows in the existing tab.

**Tech Stack:** Azure Functions (CommonJS, Node 22+ `fetch`), Cosmos `personal.cv` via `api/shared/personal.js`, React 19 + TypeScript, Vitest + Testing Library.

**Spec:** `docs/plans/2026-11-02-living-cv-design.md`: section 7.4, and the section "AI drafts (PR 4): provider changed, owner approval 2026-12-05", which wins where they differ.

## Global Constraints

- Settings and defaults: `CV_AI_API_KEY` (none: AI off), `CV_AI_BASE_URL` = `https://generativelanguage.googleapis.com/v1beta/openai/`, `CV_AI_MODEL` = `gemini-3.8-flash`, `CV_AI_REASONING_EFFORT` = `low` (empty string: not sent), `CV_DRAFT_DAILY_CAP` = 30.
- Request: `POST {base}chat/completions`, `Authorization: Bearer <key>`, `max_tokens` 4000, 25 s abort, no retry on transport errors; one retry only when the answer fails validation.
- Draft shape: `{ roleLine: string, bullets: string[3..5], warnings: string[] }`; bullet at most 200 characters, role line at most 160 (`ROLE_LINE_MAX`); em and en dashes replaced; warnings at most 5, each at most 200 characters.
- Prompt input at most 12,000 characters; no profile, contact or referee data in any prompt.
- Every action stays behind `requireAdmin`; writes carry the screen's `version` (409 when stale).
- Logs: `cv.draft` with model, ms, outcome and token counts only; never prompt or answer text.
- Commits: `type(OC-0): summary`, no AI attribution. Copy: plain words, no em dashes.
- UI: design-system tokens and the Finance building blocks (`Button`, `Card`, `FormError`, `TextField`, `Badge`); 44px targets; status via `state.announce`; works at 390 and 1280, light and dark.

## Review Focus

1. Two quick clicks, or two tabs, drafting at once: only one model call is made per cap slot; the other gets 409 before any call (Task 2 test "parallel drafts make one call").
2. The model wraps JSON in a fence, adds prose, or returns 6 bullets: fence accepted, anything else retried once, then 502, never stored (Task 1 tests).
3. The owner edits the entry (switch, notes, order) while the model is answering: those edits survive and the draft lands on top (Task 2 test "keeps edits made during the call").
4. No key set: `load` says `ai.enabled: false`, no button, `draft` answers 503 without reading the project or counting usage (Task 2 and Task 4 tests).
5. A new UTC day: the count starts again from 0 (Task 2 test "a new day starts at zero").

---

### Task 1: Provider client and draft validation

**Files:**

- Create: `api/shared/cv/draft.js`
- Test: `api/shared/cv/draft.test.js`

**Interfaces:**

- Produces:
  - `aiConfig(env = process.env) -> { enabled: boolean, apiKey, baseUrl, model, reasoningEffort: string | null, cap: number }` (cap: positive integer from env, else 30; base URL gets a trailing `/`).
  - `buildMessages({ subject, examples }) -> Array<{ role, content }>` where `subject = { kind: "site" | "notes", title: string, facts: Record<string, string | string[]> }` and `examples = Array<{ roleLine, bullets }>` (at most 2 used). The user message carries the facts as JSON text truncated to 12,000 characters.
  - `parseDraft(text: string) -> { roleLine, bullets, warnings }`, throws `DraftRejected` (an `Error` subclass, exported) with a reason.
  - `createDrafter({ config, fetch, now = Date.now }) -> async (messages) -> { roleLine, bullets, warnings, usage: { model, ms, promptTokens, completionTokens, attempts } }`, throws `HttpError` from `../http`: 503 "The AI isn't set up. Add CV_AI_API_KEY in Azure." when disabled; 503 "The AI didn't answer in time. Try again." on abort or network error; 503 "The AI is busy or out of free requests for today. Try again later." on 429; 502 "The AI refused the key. Check CV_AI_API_KEY." on 401/403; 502 "The AI service had a problem. Try again." on other non-2xx; 502 "The AI's answer couldn't be used. Try again." after two rejected answers.

- [ ] **Step 1: Write the failing tests** in `draft.test.js` (`// @vitest-environment node`, fetch stubbed with `vi.fn`):
  - `aiConfig` defaults: `{}` gives `enabled: false`; `{ CV_AI_API_KEY: "k" }` gives base `https://generativelanguage.googleapis.com/v1beta/openai/`, model `gemini-3.8-flash`, effort `low`, cap 30; `CV_AI_REASONING_EFFORT: ""` gives `null`; `CV_DRAFT_DAILY_CAP: "x"` and `"0"` give 30, `"5"` gives 5.
  - `parseDraft` accepts a plain object and one wrapped in ` ```json ... ``` `; replaces `—` and `–` (with surrounding spaces) by `, ` in role line and bullets; trims; rejects: not JSON, 2 bullets, 6 bullets, a bullet over 200 characters, empty role line, non-string bullet, extra prose before the object.
  - `buildMessages` never includes keys named `phone`, `email` or `lines` (pass them in facts; assert absent), says "JSON" in the system message, includes both examples, and truncates a 20,000-character fact so the user message is at most 12,000 characters plus the fixed wrapper.
  - `createDrafter` sends `POST https://.../chat/completions` with `Authorization: Bearer k`, body `model`, `messages`, `max_tokens: 4000`, `reasoning_effort: "low"` (absent when config effort is null), and an `AbortSignal`; returns parsed draft and `usage` from the response's `usage.prompt_tokens` / `completion_tokens`.
  - Retries once: first answer `"not json"`, second valid → returns it, `attempts: 2`, fetch called twice; two bad answers → 502 "couldn't be used".
  - Maps 429 → 503 busy, 401 → 502 key, 500 → 502 problem, a rejected fetch → 503 in time; none of these retry (fetch called once).
  - Disabled config → 503 "isn't set up", fetch not called.

- [ ] **Step 2: Run them to see them fail**
      Run: `npx vitest run api/shared/cv/draft.test.js`
      Expected: FAIL, cannot find module `./draft`.

- [ ] **Step 3: Implement `api/shared/cv/draft.js`.** System prompt (exact rules): write a CV role line and 3 to 5 bullets for the project in the facts; reply with one JSON object `{"roleLine": "...", "bullets": ["..."], "warnings": ["..."]}` and nothing else; past tense action verbs (present for a current role); one claim per bullet; at most 200 characters per bullet; use only facts given, no invented numbers, metrics, team sizes, clients or dates; no em or en dashes; role line pattern "Context | Type | Role" like the examples; an optional last bullet "Tech stack: ..." when technologies are given; put any claim you could not ground, or a missing fact you needed, in `warnings`. Timeout with `AbortController` + `setTimeout(…, 25_000)` cleared in `finally`. Read `choices[0].message.content`; blank content counts as a rejected answer.

- [ ] **Step 4: Run the tests to see them pass**
      Run: `npx vitest run api/shared/cv/draft.test.js`
      Expected: PASS.

- [ ] **Step 5: Commit**
      `git add api/shared/cv/draft.js api/shared/cv/draft.test.js && git commit -m "feat(OC-0): add an OpenAI-compatible CV draft client that validates the answer"`

### Task 2: Draft, approve and discard actions with the daily cap

**Files:**

- Modify: `api/shared/cv/model.js` (add `USAGE_ID = "cv-ai-usage"`, `parseDraftApproval(input, sec)` reusing `parseApproved`)
- Modify: `api/shared/cv/repo.js` (add `createProjectReader({ database } = {}) -> async (id) -> { project, caseStudy } | null`)
- Modify: `api/cv/actions.js` (`load` adds `ai`; new `draft`, `approveDraft`, `discardDraft`)
- Modify: `api/cv/index.js` (deps `ai: aiConfig()`, `drafter`, `projects`, `limiter`)
- Test: `api/cv/cv.test.js`, `api/shared/cv/repo.test.js`, `api/shared/cv/model.test.js`

**Interfaces:**

- Consumes: Task 1 `aiConfig`, `buildMessages`, `createDrafter`.
- Produces (client relies on these):
  - `load` adds `ai: { enabled: boolean, used: number, cap: number }` (`used` is today's count, 0 on a new UTC day).
  - `{ action: "draft", id, version }` → `{ entry }` with `entry.draft = { roleLine, bullets, warnings, createdAt }`. Only `projects` entry ids (400 otherwise). 503 when AI is off, 429 "You've used today's 30 AI drafts. Write this one by hand or try tomorrow." at the cap, 429 "Wait a moment before drafting again." past 3 per minute per instance (`createRateLimiter({ limit: 3 })`, key `"cv-draft"`).
  - `{ action: "approveDraft", id, roleLine, bullets, version }` → `{ entry }` with `approved = { roleLine, bullets, approvedAt: now }`, `draft: null`. 409 "There is no draft to approve. Refresh and try again." when the entry has no draft.
  - `{ action: "discardDraft", id, version }` → `{ entry }` with `draft: null`.
  - Usage document: `{ id: "cv-ai-usage", kind: "usage", day: "YYYY-MM-DD", count }`, written with `create` the first time, `replace` after.

- [ ] **Step 1: Write the failing tests.** Extend `setup()` in `cv.test.js` with `ai = { enabled: true, cap: 30, model: "m" }`, a `drafter` `vi.fn` resolving a valid draft with `usage`, and `projects` returning `{ project: { $id: "p1", title: "Clinic Scheduler", description: "Books clinic visits.", technologies: ["React"], email: "x@example.com" }, caseStudy: { challenge: "Paper queues." } }`. Tests:
  - `load` returns `ai: { enabled: true, used: 0, cap: 30 }`; with `ai.enabled: false` returns `enabled: false`.
  - `draft` on `entry.projects.p1` (no entry yet) creates the entry shown, with `draft.roleLine`, `draft.bullets`, `draft.createdAt`; `approved` stays null; usage doc count 1; `drafter` got messages containing "Clinic Scheduler" and "Paper queues." and not "x@example.com" (the reader's extra fields are not passed through: build `facts` from title, description, longDescription, role, teamSize, timeline, technologies, keyFeatures, challenge, solution, results only).
  - `draft` on a CV-only project uses its title and `sourceNotes`; `projects` not called.
  - Disabled AI: 503, `drafter`, `projects` and `repo.write` not called.
  - At the cap (usage doc `{ day: today, count: 30 }`): 429, `drafter` not called. A usage doc from yesterday with count 30: draft succeeds and count becomes 1 ("a new day starts at zero").
  - "parallel drafts make one call": two `draft` calls with the same version in `Promise.all` → one 200, one 409, `drafter` called once, usage count 1.
  - "keeps edits made during the call": `drafter` mock, before resolving, runs `call({ action: "setShown", id, show: false })` with a fresh version; the stored entry ends with `show: false` and the draft.
  - Drafter throws `HttpError(503, …)`: response 503, usage count stays 1, entry has no draft.
  - Project gone after the call (`projects` returns null): 404 `SITE_ITEM_GONE`, nothing but usage written.
  - Non-project id (`entry.experience.j1`): 400.
  - Fourth draft within a minute: 429 "Wait a moment", `drafter` not called again.
  - `approveDraft` stores the edited text, `approvedAt` = NOW, clears draft; rejects 7 bullets (400); no draft → 409. `discardDraft` clears draft and keeps `approved`.
  - Stale version on each of the three: 409, nothing written (add them to the existing `WRITES` `it.each`).
  - `repo.test.js`: `createProjectReader` with a fake database returns the project via `fromCosmos` and the case study found by `projectId`; a 404 read returns null.

- [ ] **Step 2: Run them to see them fail**
      Run: `npx vitest run api/cv api/shared/cv`
      Expected: FAIL on the new tests (unknown action `draft`, missing `ai` in load).

- [ ] **Step 3: Implement.** `draft` order, exactly:
  1. Rate limit, then `ai.enabled` (503), then `id` and section check.
  2. `readForWrite(repo, input)`; compute today's count from the usage doc; at cap → 429.
  3. Write the usage doc (count + 1) with the read version. This is the reservation; a stale version fails here, before any call.
  4. Build the subject: an existing CV-only entry → `{ kind: "notes", title: entry.fields.title, facts: { notes: entry.sourceNotes } }`; otherwise `projects(sourceId)` (null → 404 `SITE_ITEM_GONE`) → `{ kind: "site", … }` with the listed fields only. Examples: up to two other project entries with `approved`, newest `approvedAt` first.
  5. `await drafter(buildMessages(…))`; log `cv.draft` with `usage` and outcome.
  6. `repo.read()` again; find the entry (or the site item, as `setShown` does, created shown); set only `draft`; write with the fresh version. On a 409 from that write, read and try once more; then give up with the 409.
     `approveDraft` / `discardDraft` follow `setShown`'s shape (`readForWrite`, `touch`, `replace`).

- [ ] **Step 4: Run the tests to see them pass**
      Run: `npx vitest run api/cv api/shared`
      Expected: PASS, including the existing finance and CV tests.

- [ ] **Step 5: Commit**
      `git commit -m "feat(OC-0): add CV AI draft, approve and discard actions with a daily cap"`

### Task 3: Client and types

**Files:**

- Modify: `src/types/cv.ts` (`CvAiStatus = { enabled: boolean; used: number; cap: number }`; `CvData.ai: CvAiStatus`)
- Modify: `src/services/api/cv.ts` (`draft(id, version)`, `approveDraft(id, text: CvApprovedText, version)`, `discardDraft(id, version)`, each returning `{ entry: CvEntry }`)
- Modify: `src/components/AdminDashboard/tabs/Cv/useCv.ts` (`EMPTY.ai = { enabled: false, used: 0, cap: 0 }`)
- Test: `src/services/api/cv.test.ts`

- [ ] **Step 1: Failing test:** each new call posts `{ action, id, version }` (plus `roleLine`, `bullets` for approve) to `/api/cv` and returns the parsed body; a 429 body `{ error }` surfaces as `CvApiError` with status 429 and that message.
- [ ] **Step 2: Run** `npx vitest run src/services/api/cv.test.ts`. Expected: FAIL (not a function).
- [ ] **Step 3: Implement** in the existing `cvApi` object.
- [ ] **Step 4: Run** the same command plus `npm run type-check`. Expected: PASS, no type errors (update the `DATA` fixture in `CvTab.test.tsx` with `ai`).
- [ ] **Step 5: Commit** `git commit -m "feat(OC-0): add the CV AI draft calls and status type to the client"`

### Task 4: Draft panel on project rows

**Files:**

- Create: `src/components/AdminDashboard/tabs/Cv/DraftPanel.tsx`
- Modify: `src/components/AdminDashboard/tabs/Cv/SectionsView.tsx` (project rows: button and panel), `cvItems.ts` (row carries `draft`)
- Test: `src/components/AdminDashboard/tabs/Cv/CvTab.test.tsx`

**Interfaces:**

- Consumes: Task 3 `cvApi.draft/approveDraft/discardDraft`, `state.data.ai`.
- Produces: `DraftPanel({ row, state }: { row: CvRow; state: CvState })`.

- [ ] **Step 1: Failing tests** (describe "CvTab AI drafts"):
  - With `ai.enabled` and a project row with no draft: a button "Draft Clinic Scheduler with AI" exists; the Projects card shows "AI drafts today: 0 of 30". Clicking calls `draft("entry.projects.p1", '"v1"')`, shows "Drafting…" on the button (`aria-disabled`), then announces "Draft ready for Clinic Scheduler".
  - `ai.enabled: false`: no draft button, no usage line.
  - `used === cap`: the button is replaced by "No AI drafts left today."
  - A row whose entry has a draft shows a "Draft" badge and a panel labelled "AI draft for Clinic Scheduler" with editable "Role line" and one text box per bullet ("Bullet 1"…), the warnings as a list, and "Approve" and "Discard". Editing bullet 2 then Approve calls `approveDraft(id, { roleLine, bullets: [...edited] }, '"v1"')` and announces "Approved Clinic Scheduler"; Discard asks for confirmation ("Discard this draft?") and calls `discardDraft`.
  - Approve with an empty bullet removes it before sending; fewer than 1 bullet shows "Keep at least one bullet." and focuses Bullet 1.
  - A failed draft (`CvApiError` 429 with the server message) shows that message in the row's `role=alert`.
  - The panel states "Written by AI. Check every line before approving." (AI content labelled).
- [ ] **Step 2: Run** `npx vitest run src/components/AdminDashboard/tabs/Cv`. Expected: FAIL.
- [ ] **Step 3: Implement** with `state.mutate`, `Button`, `TextField`, `TextAreaField`, `Badge`, `FormError`, and `useConfirm` as the rest of the tab does. Focus: after Draft, the panel's Role line; after Approve or Discard, the row's draft button (or the row name).
- [ ] **Step 4: Run** the same tests, then `npm run lint && npm run type-check`. Expected: PASS.
- [ ] **Step 5: Browser check:** mock `/api/cv` as in the earlier CV tab check (load with `ai` and a drafted entry; `draft` returns it), screenshot Sections at 390 and 1280 in light and dark; no horizontal scroll at 390.
- [ ] **Step 6: Commit** `git commit -m "feat(OC-0): draft, edit and approve CV project bullets with AI in the CV tab"`

### Task 5: Docs

**Files:**

- Modify: `CLAUDE.md` (Azure table: replace the `ANTHROPIC_API_KEY` row's purpose with "Unused: the AI quote drafter was never built"; add `CV_AI_API_KEY`, `CV_AI_BASE_URL`, `CV_AI_MODEL`, `CV_AI_REASONING_EFFORT`, `CV_DRAFT_DAILY_CAP` with their defaults)
- Modify: `docs/plans/2026-11-02-living-cv-design.md` (a "Built: AI drafts" note listing any place the code differs from the provider section)

- [ ] **Step 1:** Edit both; run `npm run format:check`. Expected: PASS.
- [ ] **Step 2: Commit** `git commit -m "docs(OC-0): document the CV AI draft settings"`
