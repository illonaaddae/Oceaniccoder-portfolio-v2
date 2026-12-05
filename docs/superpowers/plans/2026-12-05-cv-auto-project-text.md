# Automatic CV text for projects: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** saving a project (or its case study) writes its CV text with the AI and puts it on the CV with no approval step. A one-time button covers the projects that already exist.

**Architecture:** a new shared step, `api/shared/cv/autoText.js` `writeProjectText`, reuses the existing prompt (`buildMessages`), drafter and daily-cap counter. It stores `approved` with `by: "ai"` and `factsHash` on the entry's own etag. `/api/manage` runs it before the existing CV rebuild. `/api/cv` gains `writeWithAi` and `confirmText`. The CV tab gets a badge, "Mark as checked" and a bulk button.

**Tech Stack:** Azure Functions (CommonJS) and Cosmos via `api/shared/personal.js`; React 19 + TS; Vitest.

**Spec:** `docs/plans/2026-11-02-living-cv-design.md`, section "Automatic project text (PR 5b), owner approval 2026-12-05".

## Global Constraints

- AI text is stored as `approved: { roleLine, bullets, approvedAt, by: "ai", factsHash }`.
- Never rewrite approved text that has no `by: "ai"`.
- Never touch a pending `draft`.
- Counts against the daily cap (`reserveDraft`). At the cap, return `{ status: "capped" }`; don't throw on the manage path.
- Entry writes use `repo.readOne` / `repo.swap` (the entry's own etag), not the store version.
- The deadline on the manage path is 12 s (`AUTO_TEXT_DEADLINE_MS = 12000`).
- Copy:
  - "Written by AI"
  - "Mark as checked"
  - "Write CV text with AI for N projects"
  - "Writing 3 of 16…"
- WCAG 2.2 AA, design tokens only, 44 px targets.

## Review Focus

1. A project the owner wrote text for is edited on the site: her text must stay.
2. A project edit that doesn't change any AI-read fact (e.g. a featured flag): no AI call, no cap spent.
3. The daily cap is reached during the bulk run: stop with the cap message, keep what was written.
4. A hidden project gets no AI call.
5. The CV tab is open while `/api/manage` writes AI text: the tab's next edit isn't refused as stale.

---

### Task 1: `writeProjectText`

**Files:**

- Create: `api/shared/cv/autoText.js` (+ `autoText.test.js`).
- Modify: `api/cv/actions.js` to import `DRAFT_FACTS`, `draftSubject`, `reserveDraft`, `entryOrNew` and `examplesFor` from the new module (move, don't duplicate).

**Interfaces:**

- Produces: `writeProjectText({ repo, ai, drafter, projects, log }, { id, now, deadlineMs })`. It returns `{ status }`:
  - `written`, with `entry`;
  - `kept` when the text is hers;
  - `unchanged` when the facts hash matches;
  - `hidden`;
  - `off` when the AI isn't set up;
  - `capped`;
  - `gone` when the site project is gone;
  - `failed`, with `message`.
- Also produces `factsHash(facts)`.

- [ ] Failing tests (fake personal repo, a `drafter` stub returning `{roleLine, bullets, warnings: [], usage: {...}}`, `projects` stub):
  - a site project with no entry gets an entry with `approved.by === "ai"` and a `factsHash`;
  - an entry with her own approved text returns `kept` and makes no drafter call;
  - the same facts return `unchanged` and make no drafter call, with the usage counter not raised;
  - changed facts rewrite AI text;
  - a hidden entry returns `hidden`;
  - at the cap: `capped`, no drafter call;
  - a drafter that exceeds `deadlineMs` returns `failed` and the entry is unchanged;
  - a pending `draft` stays;
  - the store version (`repo.read().version`) is unchanged after a write.
- [ ] Implement; move the helpers out of actions.js; `npx vitest run api/shared/cv api/cv < /dev/null` green.
- [ ] Commit `feat(OC-0): write project CV text with AI in one shared step`.

### Task 2: `/api/cv` actions `writeWithAi`, `confirmText`

**Files:** `api/cv/actions.js`, `api/cv/cv.test.js`.

**Interfaces:**

- `writeWithAi({id})` runs `writeProjectText` with a 25 s deadline and returns its result. It shares the `cv-draft` limiter, but bulk calls come one at a time, so the per-instance limiter is not raised; the limit stays 3 a minute per instance (`createRateLimiter({limit: 3})`, keyed per action call). **Ruling to check:** if the limiter blocks a sequential bulk run, key `writeWithAi` separately with a limit of 20.
  - `capped` becomes HttpError 429 with the cap message.
  - `failed` becomes 502 with the message.
  - Not in `AUTO_TRIGGERS`.
- `confirmText({id, version})` drops `by` and `factsHash` from `approved` with a versioned write. It returns 409 when there's no AI text.

- [ ] Failing tests: writeWithAi writes text and `load` shows `approved.by === "ai"`; a capped run gives 429; confirmText clears `by`; confirmText on her text gives 409; `writeWithAi` doesn't rebuild.
- [ ] Implement; green; commit `feat(OC-0): add writeWithAi and confirmText to /api/cv`.

### Task 3: `/api/manage` writes the text before the rebuild

**Files:** `api/manage/index.js`, `api/manage/index.test.js`, `api/shared/cv/publish.js` (`refreshAfterSiteChange`).

**Interfaces:**

- `refreshAfterSiteChange(trigger, log, { projectId } = {})`. When `projectId` is set, it first awaits `writeProjectText(..., { id: "entry.projects." + projectId, deadlineMs: 12000 })` inside try/catch, then `autoPublish`.
- The manage handler passes `projectId`:
  - projects POST/PATCH: the row's id;
  - `project_case_studies` POST/PATCH: the row's `projectId`, with the trigger "Edited a project".
  - Projects DELETE: no `projectId`.

- [ ] Failing tests: POST and PATCH on projects pass `{ projectId }`; a case-study PATCH calls with the case study's `projectId` and "Edited a project"; DELETE passes none.
- [ ] Implement; green; commit `feat(OC-0): write CV text when a project is saved`.

### Task 4: CV tab

**Files:**

- `src/types/cv.ts` (`CvApprovedText` gets `by?: "ai"`);
- `src/services/api/cv.ts` (+ test): `writeWithAi(id)`, `confirmText(id, version)`;
- `SectionsView.tsx` or the row component, plus a new `AutoTextButton.tsx`;
- `CvTab.test.tsx`.

- [ ] Failing tests:
  - a row with `approved.by === "ai"` shows "Written by AI" and "Mark as checked", which calls `confirmText`;
  - the projects card shows "Write CV text with AI for 2 projects" when 2 are waiting;
  - pressing it calls `writeWithAi` for each in order, announces "Writing 1 of 2…", then the done message, then reloads;
  - a 429 stops the run with the message;
  - when published, the run calls `updatePublic` once at the end;
  - the button is hidden when the AI is off or nothing is waiting.
- [ ] Implement with the Finance `ui.tsx` primitives and the `Badge`; green.
- [ ] Screenshots at 390 and 1280, light and dark (the pw scratch script, `/api/cv` mocked). Expected: no horizontal scroll.
- [ ] Commit `feat(OC-0): label AI project text and write it for every waiting project`.

### Task 5: Docs

- [ ] Add "Built: automatic project text (PR 5b)" to the design doc; run `npm run format:check`; commit `docs(OC-0): note how automatic project text was built`.
