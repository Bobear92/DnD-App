# Feedback button — ticket worklist

**Goal:** any logged-in user can send Robert a bug report or suggestion from any page, with enough automatically
captured context (where they were, what was on screen, what errored) to reproduce it; Robert reads and triages them on
an admin-only page.

**Why (Robert, 2026-12-15):** before the January world-building demo, so players' bugs and ideas reach development with
real detail. It cannot go to the GM — any user can be a GM — so it goes to the one admin account (Robert's). Planned in
conversation, grilled GO the same day.

**Source list:** no machine worklist — the units are the surfaces below.

**Status:** 5/5 done — all QA'd by Robert 2026-12-15. T1–T3 together are the proving slice (a report is not proven until Robert can read it).

**Decisions (Robert, 2026-12-15):**
- **Stored in the database, read on an admin page** — not email-first (Postmark is not live; email can't be triaged).
- **Deletion stays hard everywhere.** Instead of soft-deleting worlds/campaigns, a report keeps a **snapshot** of the
  on-screen record, plus the world/campaign/character/user **names as text**. Its FKs to world/campaign/character are
  `SET NULL`, so a report outlives any delete and still reads correctly.
- **Snapshots strip `personal_notes` and `gm_notes`.**
- **The dialog says what is sent:** the page you're on, a copy of what's on screen, and recent errors.
- **Done = archived** (hidden by default, kept for history); a separate **Delete** removes the report and its screenshots.
- **Admin page at `/admin/feedback`**, reached by a button on the top-level world/campaign selection screen, shown only
  to `is_admin` (Robert's account is the only admin).
- **Limits:** text ≤ 5,000 chars; ≤ 3 screenshots × 5 MB; ~10 reports per user per hour.
- **Deferred to `docs/backlog.md`:** players see their own reports' status; an email alert per new report once Postmark
  is set up (on a new email address made for this project).

**Grill findings that shape the build:**
- The button is mounted **once**, in `App.jsx`, for logged-in routes — never per page (routes wrap themselves
  individually and most don't use `MainLayout`).
- Reuse, don't add: `auth/rate_limit.py` `Throttle` (keyed by user id) for the rate limit; `shared/file_storage.py` for
  screenshots; `lib/apiClient.js` (the single client) for capturing failed calls.
- **The snapshot is built on the SERVER** from ids the client sends, through the same read path as the requester — so
  the requester's permissions apply (no snapshotting a character they can't see) and stripping happens in one place.
- `tests/test_teardown.py` counts every table's rows before/after a delete — `feedback` must be registered in
  `teardown.py` as outliving deletes on purpose (like `content_revisions`).
- There is no app version today (`package.json` is `0.0.0`): bake one in at build time via Vite `define` from
  `RENDER_GIT_COMMIT`, falling back to `git rev-parse --short HEAD`.

---

## T1 — Backend: the `feedback` module  ✅
- deps: none
- scope: `backend/feedback/` (models, schemas, service, routes — via `/new-backend-module`), a migration, `main.py`
  router, `gm/campaigns/teardown.py` registration, `auth/rate_limit.py` (a per-user throttle)
- table: `id`, `user_id` FK users, `world_id` / `campaign_id` / `character_id` FKs `SET NULL`, `user_name` /
  `world_name` / `campaign_name` / `character_name` text, `kind` (`bug`|`suggestion`), `message` (≤ 5,000),
  `context` JSONB, `snapshot` JSONB (filled in T5), `status` (`new`|`seen`|`done`, default `new`), `admin_note`,
  `created_at`, `updated_at`
- routes: `POST /api/feedback` (any logged-in user; names resolved server-side from the ids; caller must have access to
  the world/campaign/character they name, else the link is dropped); `GET /api/admin/feedback?status=` (done hidden
  unless asked); `PATCH /api/admin/feedback/{id}` (status, admin_note); `DELETE /api/admin/feedback/{id}` — all admin
  routes `require_admin`
- guard: `tests/test_feedback.py` — submit round-trip; a GM who isn't admin and a player both get 403 on every admin
  route; message length 422; throttle 429; a report survives deleting its campaign and then its world with links NULL
  and names intact; a list `TestFeedbackListFieldRoundTrip`; `test_teardown.py` still green with feedback registered
- done: migration not empty and `alembic check` clean; backend restarted, `/health` 200
- **built (2026-12-15):** migration `865ce84c5a52`. `Throttle` keys generalised to any parts (`FEEDBACK` keyed by user
  id; login/reset unchanged). Character access via the new `characters.service.readable_character` (same rule as GET).
  `teardown.OUTLIVES_DELETES` registry + an orphan-guard test that its FKs are all SET NULL. Context capped at 20 KB.
  The list carries no `snapshot` (PATCH returns it) — T5 may add `GET /api/admin/feedback/{id}` for it.

## T2 — Frontend: Feedback button + dialog with automatic context  ✅
- deps: T1
- scope: `frontend/src/feedback/` (`FeedbackButton.jsx`, `FeedbackDialog.jsx`, `captureContext.js`),
  `services/feedbackService.js` (via `createApiClient`), `App.jsx` (mount once for logged-in routes),
  `vite.config.js` (`__APP_VERSION__`)
- context: route, world/campaign/character ids from the URL + campaign context, role in campaign, app version,
  viewport/screen size, user agent
- dialog: Bug | Suggestion toggle, one text box with a counter, the disclosure line, Send → success toast
- guard: component tests (sends kind/message/context, disclosure line shown, 5,000 limit, not shown when logged out);
  `captureContext` unit tests; `singleApiClient.test.js` stays green
- done: in the app, a report sent from a character sheet carries the right ids and route
- **built (2026-12-15):** files live in `frontend/src/feedback/` (service included, per the per-module service
  convention — there is no `services/` folder). Button mounted outside the `ErrorBoundary` so a crashed page can still
  be reported. No toast library exists: a 4 s fixed status line instead. Disclosure already names the screen copy and
  recent errors, which arrive in T5. In-app check of the ids still to do (needs T3's inbox or a DB look).

## T3 — Admin inbox page  ✅
- deps: T1, T2
- scope: `frontend/src/admin/FeedbackAdminPage.jsx`, route `/admin/feedback` (admin-only guard), an "Admin" button on
  `CampaignSelection` when `user.is_admin`, `docs/frontend-map.md` route row
- page: list newest first — who, world, campaign, character, date/time, kind, message, context (expandable); filter by
  status (done hidden by default); mark New / Seen / Done; private note; Delete with confirm
- guard: page tests (renders fetched rows — await fetched text, per the async-anchoring rule; status change calls PATCH;
  delete confirms); route/button hidden for non-admin
- done: Robert sends a report as a player account and triages it from his account. **Proving slice complete** — confirm
  Robert's production account has `is_admin` before the demo
- **built (2026-12-15):** `frontend/src/admin/FeedbackAdminPage.jsx`, `shared/components/AdminRoute.jsx` (non-admin →
  `/campaigns`), `feedbackService` admin calls. No backend change. Filter "Open" = the server's default (not done); a
  report whose new status leaves the current view drops out of it. A link whose record was deleted shows the kept name
  with "(deleted)". The Context panel links to the reported page. The `is_admin` → "Game Master" badge on Your Worlds
  (wrong: admin is not a GM role) was replaced by the Admin button.
- **QA'd (Robert, 2026-12-15):** a player's bug from a character sheet and suggestion from an NPC page arrived with the
  right world/campaign/character names and routes (closes T2's in-app id check). Noted: `page_title` is "frontend" on
  every page (index.html's `<title>`; pages don't set one) — useless until pages set titles; T5's snapshot names the
  NPC/location a report came from.

## T4 — Screenshots  ✅ (QA'd 2026-12-15)
- deps: T3
- scope: `shared/file_storage.py` (`FEEDBACK_IMAGE` kind, 5 MB, images), feedback upload route + attachments column or
  table, `teardown.py` registration of the upload folder, the dialog (file picker + paste from clipboard, ≤ 3,
  thumbnails with remove), the admin page (thumbnails → full size)
- guard: backend — 4th image refused, oversize/non-image refused, Delete removes the files, a report's images survive
  its world/campaign delete; frontend — paste adds an image, limit of 3
- done: a pasted screenshot shows on the admin page; deleting the report removes the file
- **built (2026-12-15):** a `screenshots` JSONB list of keys on `feedback` (migration `b7e2c4f19a30`), not a table.
  `POST /api/feedback/{id}/screenshots` — the SENDER only (others 404), one file per call, row-locked count ≤ 3. The
  dialog uploads them one by one after the report is created, so a failed upload never loses the report (the sent
  notice says how many failed). GIF refused (screenshots are PNG/JPEG/WebP). Like every upload, a screenshot is served
  at its unguessable `uploads/...` URL without auth. teardown.py documents the folder (keyed by report id, so world /
  campaign deletes never touch it) rather than registering it — nothing there would read a registry entry.

## T5 — Server-side snapshot + recent-error capture  ✅ (QA'd 2026-12-15)
- deps: T3
- scope: `backend/feedback/service.py` (snapshot builders per record type, reusing each module's read/strip path for
  the requester), `lib/apiClient.js` (ring buffer of the last ~10 failed requests: method, path, status, time — no
  bodies), a `window` error/unhandledrejection buffer, `captureContext.js`, the admin page (snapshot + errors viewer)
- snapshot types: character (full `character_data`), npc, location, session note — whichever the page is on
- guard: backend — snapshot never contains `personal_notes` / `gm_notes`; a player naming a character they can't see
  gets no snapshot (and no link); frontend — the buffers cap at their size and are attached to the report
- done: a report from a character sheet shows the sheet's data on the admin page; a forced failed call shows up in it
- **built (2026-12-15):** `service.build_snapshot` calls each module's own GET as the sender (NPC → location →
  session → character, first readable wins), dumps it through that route's response schema, then `strip_private`
  removes `gm_notes`/`personal_notes` at ANY depth — for the GM too. A location is read in the report's resolved world
  and a session in its resolved campaign (never a client id). A snapshot error is logged and dropped; the report still
  saves. Stored `{type, id, name, data}`; the list carries `snapshot_summary` only and the admin page fetches
  `GET /api/admin/feedback/{id}` when the panel is opened. Client: `lib/recentErrors.js` (10 failed calls from
  apiClient — method, path w/o query, status; 10 script errors from window + ErrorBoundary) sent as `context.recent`.
