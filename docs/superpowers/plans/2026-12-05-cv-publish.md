# CV Publish, History and Rollback Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner publishes her CV once by hand. After that, every change that affects the PDF
rebuilds the public file at a stable Blob URL, with a version history she can open and roll back.

**Architecture:**

- `api/shared/cv/store.js` writes and reads the two Blob containers.
- `api/shared/cv/publish.js` holds the publish logic. It is a pure function of injected deps (repo,
  sites, render, store, log), keeping its pointer and history in one `cv-publish` document that
  changes only by etag swap.
- `/api/cv` gets new actions and runs an automatic rebuild after each PDF-affecting action.
- `/api/manage` runs the same rebuild after writes to the four site collections.
- The CV tab gets a Publish view.

**Tech Stack:** Azure Functions (CommonJS), `@azure/storage-blob` (already a dependency), Cosmos via
`api/shared/personal.js`, React 19 + TS, Vitest + Testing Library.

**Spec:** `docs/plans/2026-11-02-living-cv-design.md`, section "Publish, history and rollback
(PR 5), owner approval 2026-12-05", plus section 7.5 and Q4 for blob names and headers.

## Global Constraints

- Containers: `CV_BLOB_CONTAINER` (default `cv`), with public read for blobs only (no listing);
  `CV_ARCHIVE_CONTAINER` (default `cv-archive`), private. Both are created on the first publish if
  missing (`createIfNotExists`). The account is `AZURE_STORAGE_ACCOUNT` / `AZURE_STORAGE_KEY`.
- Public file `illona-addae-cv.pdf` with these headers:
  - `Cache-Control: public, max-age=300`;
  - `Content-Type: application/pdf`;
  - `Content-Disposition: inline; filename="Illona-Addae-CV.pdf"`;
  - metadata `cvversion=<n>`.
- Archive name `v0007-20261205.pdf` (4-digit version, UTC date), written create-only (`If-None-Match: *`).
- Order: archive, then pointer, then public file, then synced.
- A failed automatic rebuild never fails the save it follows.
- Automatic rebuilds run only after the first manual publish, and never while paused. A rollback
  pauses them.
- Empty CV: a manual publish answers 422, an automatic one is skipped. More than 3 pages only warns.
- A project waiting for approval stays off the PDF, as `resolveCv` already does.
- Copy (exact):
  - "Publish my CV";
  - "Your public CV is behind. Update it now";
  - "Turn automatic updates back on";
  - "Pause automatic updates";
  - "Roll back";
  - "Open".
- Project rules: WCAG 2.2 AA, 44px targets, tokens only, both themes; no `any`; commits
  `feat(OC-0): …`, no AI attribution.

## Review Focus

1. Rendering stamps a new creation date, so PDF bytes always differ. The "nothing changed" check
   must hash the resolved CV content, not the PDF. Hiding an item that is already hidden, or
   editing a site field the CV doesn't use, makes no new version (Task 2 test "a change the PDF
   doesn't show makes no new version").
2. Two saves at once both rebuild. The one that loses the pointer swap reads again and retries
   once. Version numbers never repeat and no history entry is lost (Task 2 test "two rebuilds at
   once get versions 2 and 3").
3. The public-file write fails after the pointer moved. The save still answers 200, `load`
   reports `behind`, and "Update it now" copies the current archive to the public file without
   a new version (Task 2 "a failed public write leaves it behind and Update fixes it"; Task 3
   handler test).
4. After a rollback, an edit does not rebuild (paused), and "Turn automatic updates back on"
   followed by an edit does (Task 2 "rollback pauses automatic updates").
5. Before the first manual publish, edits in the CV tab or the Projects tab write nothing to Blob
   (Task 2 "automatic rebuilds wait for the first publish"; Task 4 manage test).

---

## File structure

| File                                                                                                                   | Responsibility                                                                                                     |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `api/shared/media.js` (modify)                                                                                         | export `getBlobService()` → `{ service, credential, account }`, used by `getContainer`                             |
| `api/shared/cv/store.js` (new) + test                                                                                  | Blob I/O for the CV: `createBlobCvStore()`, `createFakeCvStore()`                                                  |
| `api/shared/cv/publish.js` (new) + test                                                                                | `contentHash`, `publishCv`, `autoPublish`, `rollbackCv`, `setAutoUpdate`, `publishSummary`, `createAutoPublisher`  |
| `api/cv/actions.js`, `api/cv/index.js`, `api/cv/cv.test.js` (modify)                                                   | actions `publish`, `rollback`, `setAutoUpdate`, `openVersion`; `load.publish`; rebuild after PDF-affecting actions |
| `api/manage/index.js`, `index.test.js` (modify)                                                                        | rebuild after site writes                                                                                          |
| `src/types/cv.ts`, `src/services/api/cv.ts` (+test) (modify)                                                           | types and client calls                                                                                             |
| `src/components/AdminDashboard/tabs/Cv/PublishView.tsx` (new), `CvTab.tsx`, `Checklist.tsx`, `CvTab.test.tsx` (modify) | the Publish view, the behind banner, checklist step 4                                                              |
| `CLAUDE.md`, design doc (modify)                                                                                       | env rows, "Built: publish (PR 5)"                                                                                  |

### Task 1: Blob store for the CV

**Files:**

- Modify: `api/shared/media.js` (`getConfig`/`getContainer` region, exports)
- Create: `api/shared/cv/store.js`, `api/shared/cv/store.test.js`

**Interfaces:**

- Produces: `createBlobCvStore({ service?, credential?, account?, env? })` and
  `createFakeCvStore()`, both returning:
  - `ensure(): Promise<void>`;
  - `putArchive(name: string, pdf: Buffer): Promise<void>`, create-only; throws `ArchiveExists`
    if the name is taken;
  - `readArchive(name): Promise<Buffer>`;
  - `putLatest(pdf: Buffer, version: number): Promise<void>`;
  - `archiveUrl(name, minutes = 10): string`, a read SAS;
  - `latestUrl: string`.
- Also: `archiveName(version: number, now: Date) => "v0007-20261205.pdf"`. The fake records
  `{ archive: Map, latest: { pdf, version } | null }` and takes
  `failLatest`/`failArchive` flags for tests.

- [ ] **Step 1: Write failing tests** in `store.test.js`, with a stub `service` whose
      `getContainerClient(name)` returns recording clients:
  - `archiveName(7, new Date("2026-12-05T10:00:00Z"))` is `"v0007-20261205.pdf"`;
  - `ensure()` calls `createIfNotExists({ access: "blob" })` on `cv` and `createIfNotExists()`
    (no access) on `cv-archive`;
  - `putArchive` uploads with `conditions: { ifNoneMatch: "*" }` and content type
    `application/pdf`;
  - a 409 or `BlobAlreadyExists` becomes `ArchiveExists`;
  - `putLatest(pdf, 7)` uploads `illona-addae-cv.pdf` with the four headers and metadata
    `{ cvversion: "7" }` from Global Constraints;
  - `latestUrl` is `https://oceaniccodermedia.blob.core.windows.net/cv/illona-addae-cv.pdf`
    with the default env;
  - `env.CV_BLOB_CONTAINER="cv-test"` changes both the container and the URL;
  - the fake keeps archives create-only.
- [ ] **Step 2:** `npx vitest run api/shared/cv/store < /dev/null`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement. `media.js` gets `getBlobService()`, and `getContainer` uses it.
      `store.js` uses `uploadData`, with `blobHTTPHeaders` (`blobContentType`, `blobCacheControl`,
      `blobContentDisposition`) and `metadata`, and builds `archiveUrl` with
      `generateBlobSASQueryParameters` (`r`, now plus `minutes`).
- [ ] **Step 4:** run again. Expected: PASS.
- [ ] **Step 5: Commit** `feat(OC-0): add the Blob store for the published CV`

### Task 2: Publish logic

**Files:** Create `api/shared/cv/publish.js`, `api/shared/cv/publish.test.js`

**Interfaces:**

- Consumes: Task 1's store; `repo.readOne/swap/read` (`personal.js`, STALE on etag loss);
  `resolveCv(split(docs), sources)` and `hasContent(cv)`. Move `hasContent` and `split` from
  `actions.js` into `publish.js` and export them; `actions.js` imports them back.
- Produces:
  - `PUBLISH_ID = "cv-publish"`.
  - The pointer document:
    `{ id, kind: "publish", current, synced, hash, paused, behind: null | { at, message }, history: Version[] }`.
  - `Version = { version, file, pages, bytes, hash, trigger, publishedAt }`, newest first,
    capped at 500.
  - `contentHash(cv) => string`: SHA-256 hex of stable-key JSON of the resolved CV plus
    `RENDER_REV = 1`.
  - `publishCv(deps, { trigger, manual, now })`, where `deps = { repo, sites, render, store, log }`.
    Returns
    `{ status: "published" | "unchanged" | "synced" | "off" | "paused" | "empty", version?, pages?, warnings? }`.
    A manual call on an empty CV throws `HttpError(422, "There is nothing to put on the CV yet. Add your profile first.")`.
  - `autoPublish(deps, { trigger, now })`: never throws. On error it logs
    `cv.publish failed` and best-effort swaps `behind: { at, message: "Couldn't update the public CV." }`.
  - `rollbackCv(deps, { version, now })` → `{ version }`. A version not found is 404; the live
    version is 400 "That version is already live."
  - `setAutoUpdate(deps, { on })` → `{ paused }`. Before any publish it is 409
    "Publish your CV first."
  - `publishSummary(pointer | null, store)` →
    `null | { current, synced, paused, behind, latestUrl, versions: history }`.
  - `createAutoPublisher()` → a lazily wired `(trigger, log) => Promise<void>` for the real
    function app. It requires `render.js` inside the function, so `/api/manage` doesn't load
    pdfkit at cold start.

`publishCv` algorithm (not determined by the tests alone):

```
p = repo.readOne(PUBLISH_ID)
if !manual: if !p → off; if p.doc.paused → paused
{docs} = repo.read(); sources = sites(); {cv, warnings} = resolveCv(split(docs), sources)
if !hasContent(cv): manual → 422; else → empty
hash = contentHash(cv)
if p && p.doc.hash === hash:
  if p.doc.synced === p.doc.current → unchanged
  pdf = store.readArchive(currentFile); store.putLatest(pdf, current); swap synced=current, behind=null → synced
{pdf, pages, warnings} = render(cv, {creationDate: now}); n = (p?.doc.current ?? 0) + 1
store.ensure(); store.putArchive(archiveName(n, now), pdf)   // ArchiveExists → treat as lost race
swap pointer {current:n, hash, paused: false if manual else p.doc.paused, behind:null, history:[entry, ...old].slice(0,500)} with p.etag
  STALE → on the first attempt, retry the whole function once; on the second, rethrow
store.putLatest(pdf, n) → on error: swap behind, return {status:"published", version:n, behind:true}
swap synced=n (fresh readOne) → published
```

- [ ] **Step 1: Write failing tests** with `createFakePersonalRepo`, `createFakeCvStore`, the
      `fixture.js` sources and a stub `render` returning `{ pdf: Buffer.from("pdf-" + n), pages: 2, warnings: [] }`:
  - `contentHash` is equal for two resolves of the same data, even with a different `now`;
  - "a manual first publish archives v0001, moves the pointer, writes the public file and turns
    automatic updates on":
    - `fake.archive.has("v0001-20261205.pdf")`;
    - `latest.version === 1`;
    - pointer `{ current: 1, synced: 1, paused: false }`;
    - `history[0].trigger === "You published"`.
  - "automatic rebuilds wait for the first publish": `autoPublish` with no pointer leaves the
    store empty and writes no pointer.
  - "a change the PDF doesn't show makes no new version": publish, then `autoPublish` again with
    the same data. Status `unchanged`, `history.length === 1`.
  - "a change the PDF shows makes version 2 with its trigger": `history[0]`
    `{ version: 2, trigger: "Approved CV text" }`.
  - "two rebuilds at once get versions 2 and 3": run two `autoPublish` calls in `Promise.all`
    after different changes. Versions are `[3, 2, 1]` and the archive has 3 files.
  - "a failed public write leaves it behind and Update fixes it":
    - with `failLatest: true`, `autoPublish` resolves, and the pointer has `current: 2`,
      `synced: 1` and `behind` set;
    - then a manual publish with the failure cleared returns `synced`, the archive still has 2
      files, and `latest.version === 2`.
  - "rollback pauses automatic updates":
    - `rollbackCv(version 1)` sets `latest` to v1's bytes and gives `{ current: 1, paused: true }`;
    - a later `autoPublish` returns `paused`;
    - `setAutoUpdate({ on: true })` followed by `autoPublish` with a change gives version 3.
  - "an empty CV": a manual publish rejects with status 422, and `autoPublish` returns `empty`.
  - "autoPublish never throws": a `render` that throws resolves, logs, and sets `behind`.
- [ ] **Step 2:** `npx vitest run api/shared/cv/publish < /dev/null`. Expected: FAIL.
- [ ] **Step 3:** Implement as above.
- [ ] **Step 4:** run `npx vitest run api/shared/cv api/cv < /dev/null`. Expected: PASS (actions still green
      after the `split`/`hasContent` move).
- [ ] **Step 5: Commit** `feat(OC-0): publish the CV with history, rollback and automatic updates`

### Task 3: `/api/cv` actions and the automatic rebuild

**Files:** Modify `api/cv/actions.js`, `api/cv/index.js`, `api/cv/cv.test.js`

**Interfaces:**

- Consumes: Task 2.
- Produces:
  - Actions:
    - `publish({})` → `publishCv(..., { trigger: "You published", manual: true })`;
    - `rollback({ version })`;
    - `setAutoUpdate({ on })`;
    - `openVersion({ version })` → `{ url: store.archiveUrl(file) }`, or 404.
  - `load` also returns `publish: publishSummary(...)`.
  - The handler takes a `store` dep. After a successful action named in `AUTO_TRIGGERS` it awaits
    `autoPublish` with the trigger, then sends the action's body unchanged.
  - `AUTO_TRIGGERS = { saveProfile: "Edited your profile", saveEntry: "Edited an item", setShown: "Showed or hid an item", reorder: "Reordered a section", deleteEntry: "Deleted an item", approveDraft: "Approved CV text", importApply: "Imported your CV" }`.
- [ ] **Step 1: Write failing tests** in `cv.test.js`. Have `setup()` take `store` (default
      `createFakeCvStore()`) and `render` (stub).
  - `publish` returns 200 `{ status: "published", version: 1 }`, and `load` returns
    `publish.versions.length === 1` with `latestUrl`.
  - After a publish, `setShown` for an item answers 200 and `load` shows version 2 with trigger
    "Showed or hid an item".
  - `setShown` before any publish writes nothing to the store.
  - With `failLatest`, a `saveProfile` still answers 200 and `load.publish.behind` is set.
  - `rollback` of the live version answers 400.
  - `openVersion` of a missing version answers 404, and of v1 returns a `url`.
  - `setAutoUpdate` before publishing answers 409.
  - `draft` and `discardDraft` don't rebuild.
- [ ] **Step 2:** `npx vitest run api/cv < /dev/null`. Expected: FAIL.
- [ ] **Step 3:** Implement. `index.js` wires `store: () => (store ??= createBlobCvStore())`.
- [ ] **Step 4:** run again. Expected: PASS.
- [ ] **Step 5: Commit** `feat(OC-0): publish and roll back from /api/cv and rebuild after changes`

### Task 4: Rebuild after site edits in `/api/manage`

**Files:** Modify `api/manage/index.js`, `api/manage/index.test.js`

**Interfaces:**

- Consumes: `createAutoPublisher` from Task 2, as a module-level
  `const autoPublisher = require("../shared/cv/publish")`. It is called as
  `autoPublisher.refreshAfterSiteChange(trigger, context.log)`, a property lookup at call time so
  a test can `vi.spyOn` it.
- Produces: `refreshAfterSiteChange` exported from `publish.js` (wraps `createAutoPublisher`).
  `SITE_TRIGGER = { projects: "a project", journey: "a job", education: "a degree", certifications: "a certificate" }`,
  with verbs Added (POST), Edited (PATCH) and Deleted (DELETE). An example trigger is
  "Edited a project".
- [ ] **Step 1: Write failing tests:** spy `refreshAfterSiteChange` (resolves).
  - POST, PATCH and DELETE on `projects` call it once each with "Added a project",
    "Edited a project" and "Deleted a project".
  - A PATCH on `invoices` doesn't call it.
  - A failed write (`replaceError` 412) doesn't call it.
  - If it rejects, the PATCH still answers 200.
- [ ] **Step 2:** `npx vitest run api/manage < /dev/null`. Expected: FAIL.
- [ ] **Step 3:** Implement: after each successful write on those four collections, and before
      `reply`, run `await` on it inside `try/catch`.
- [ ] **Step 4:** run again. Expected: PASS.
- [ ] **Step 5: Commit** `feat(OC-0): update the public CV after site edits`

### Task 5: Publish view, behind banner, checklist

**Files:**

- Create: `src/components/AdminDashboard/tabs/Cv/PublishView.tsx`
- Modify: `src/types/cv.ts`, `src/services/api/cv.ts` (+ `cv.test.ts`), `CvTab.tsx`,
  `Checklist.tsx`, `CvTab.test.tsx`

**Interfaces:**

- Consumes: Task 3's actions and `load.publish`.
- Produces:
  - `CvPublishSummary`, `CvVersion` types;
  - `cvApi.publish(version)`, `rollback(n, version)`, `setAutoUpdate(on, version)`,
    `openVersion(n)`;
  - a `"publish"` view in `VIEWS` labelled "Publish".
  - Checklist step 4 "Publish" opens it, shows "Done" once published, and loses "Coming soon".
- [ ] **Step 1: Write failing tests** in `CvTab.test.tsx`:
  - Not yet published:
    - the Publish view shows "Publish my CV";
    - clicking it confirms first, then calls `publish`;
    - after that it announces "Published version 1".
  - Published:
    - the view shows the public link (`href` ends `?v=2`) and lists versions newest first, each
      with date, pages and trigger;
    - the live version is marked "Live" and has no "Roll back".
  - "Roll back" for v1 confirms, calls `rollback(1, '"v1"')`, and announces
    "Rolled back to version 1. Automatic updates are paused".
  - When `paused`, the view says automatic updates are paused and offers "Turn automatic updates
    back on", which calls `setAutoUpdate(true, …)`. When not paused it offers "Pause automatic
    updates".
  - "Open" calls `openVersion(1)` and `window.open`s the returned url with `noopener`.
  - When `publish.behind` is set, or `current !== synced`, the tab shows an alert-free banner
    "Your public CV is behind. Update it now". Its button calls `publish`.
  - Checklist step 4 is a button "Publish" that opens the view; it shows "Done" once published.
- [ ] **Step 2:** `npx vitest run src/components/AdminDashboard/tabs/Cv src/services/api/cv < /dev/null`.
      Expected: FAIL.
- [ ] **Step 3:** Implement with the Finance `ui.tsx` primitives (`Card`, `Button`, `FormError`,
      `focusRing`), `useConfirm`, `state.mutate` and `state.announce`. The view's history is a
      list of `<li>` with a "Live" `Badge`.
- [ ] **Step 4:** run again; then screenshots at 390 and 1280, light and dark, of the Publish view
      (unpublished, published with three versions, paused) using the scratchpad `pw/` script with
      `/api/cv` mocked. Expected: no horizontal scroll.
- [ ] **Step 5: Commit** `feat(OC-0): add the CV Publish view with history and rollback`

### Task 6: Docs

- [ ] **Step 1:**
  - Add `CV_BLOB_CONTAINER` and `CV_ARCHIVE_CONTAINER` rows to `CLAUDE.md` (Azure runtime table).
  - Add "Built: publish (PR 5)" to the design doc. It records:
    - history lives in the pointer document (one atomic swap), not `cv-pub-NNNN` records;
    - the change check hashes resolved content.
  - Run `npm run format:check`. Expected: PASS.
- [ ] **Step 2: Commit** `docs(OC-0): note how CV publishing was built`
