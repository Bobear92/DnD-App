---
session_id: af3e60c3-0fb2-4b82-ad5d-0ee71c051e03
title: Feedback screenshots, snapshots, recent errors
date: 2026-12-15
started: 22:37
branch: feature/feedback-button
area: backend
tags: [build, qa, feedback, migration, security, worldbuilding-demo]
issues: []
summary: Feedback T4 (≤3 screenshots per report) + T5 (server-built snapshot, recent failed calls/errors); QA'd and shipped
turns: 4
stepped_in: false
last_uuid: 26a5e3a0-85d2-400c-ab3e-776090ad948d
---

# Feedback screenshots, snapshots, recent errors

<!-- Claude fills the sections below with /log. area is one of: character-system, campaign-tools, encyclopedia, backend, tooling -->

## Summary

- **T4 screenshots:** `feedback.screenshots` JSONB (migration `b7e2c4f19a30`), `FEEDBACK_IMAGE` upload kind (5 MB,
  PNG/JPEG/WebP), `POST /api/feedback/{id}/screenshots` (sender only, ≤ 3, row-locked); dialog picker + paste with
  thumbnails, uploads after the report is created; admin thumbnails → full size; Delete removes the folder.
- **T5 snapshot:** `build_snapshot` runs the sender through each module's own GET (NPC → location → session →
  character), dumps via the response schema, `strip_private` removes gm_notes/personal_notes at any depth.
  `GET /api/admin/feedback/{id}`; list carries `snapshot_summary`; admin panel loads it on open.
- **T5 recent errors:** `lib/recentErrors.js` ring buffers (10 failed calls from apiClient, 10 script errors from
  window + ErrorBoundary), sent as `context.recent`; "Recent errors (n)" panel on the admin page.
- Tests: backend TestScreenshots + TestSnapshot (14 new); frontend recentErrors.test.js (7) + dialog/admin/context
  additions. All feedback tickets T1–T5 QA'd and shipped together.

## Where Claude struggled / where Robert stepped in

- Stopping the backend for the recent-errors QA: killing the uvicorn reloader + worker left the `--reload` multiprocessing
  child holding :8000 — took a second look at the socket owner. Couldn't use `restart-backend.sh` to bring it back
  (it kills all python*, which would have killed the running pytest), so started uvicorn directly.
- Robert reported recent errors missing; the server log showed no report had been sent after the restart (the
  screenshot report pre-dated the outage). Robert then confirmed it worked — the QA steps I gave could have said
  plainly "send the report AFTER the backend is back, from the same tab".
- Minor: an NPC snapshot test failed because NPC create requires `race`.

## Decisions

- Screenshots as a JSONB key list on the row, uploaded after submit by a separate route — keeps POST JSON and a failed upload never loses the report.
- Snapshot strips gm_notes/personal_notes for every sender, the GM included (the admin is neither GM nor owner).
- One snapshot per report, the most specific record on the page; location/session read in the server-resolved world/campaign.
- Snapshot data off the list (large); fetched by `GET /api/admin/feedback/{id}` on open.
- No GIF screenshots; no request bodies or query strings in recent errors.
- teardown.py documents the feedback upload folder in a comment instead of an unread registry constant.

## Open threads

- Deferred (backlog): players see their own reports' status; email alert per report once Postmark is live.
- `page_title` is "frontend" on every page until pages set a `<title>`.
- Screenshots are served at unguessable but unauthenticated `uploads/` URLs, like every upload.
- Confirm Robert's production account has `is_admin` before the January demo.

## Turn log

<!-- Appended automatically after every response by .claude/hooks/session-log.mjs. Do not edit. -->

### 1. 2026-12-15 22:37

**Robert:**
> Lets do T4 and T5 together as T4 is small

**Claude:**
> T4 and T5 are built. Everything is still uncommitted on `feature/feedback-button`. All 4,256 frontend tests pass, and the touched suites also pass with `SLOW_MOCKS=1`. The feedback, teardown and file-storage backend tests pass (108). The full backend suite is still running. When it finishes I'll report the result and re-run the teardown and feedback tests, because I edited a comment in `teardown.py` mid-run. The database is migrated (`b7e2c4f19a30`, `alembic check` clean) and the backend is restarted with health 200.
> 
> **T4 — Screenshots**
> - In the Feedback dialog you can add up to 3 screenshots with an **Add** button or by pasting an image anywhere in the dialog. Pasting text still goes into the message box. Each one shows as a thumbnail with a remove button. Only PNG, JPEG or WebP up to 5 MB are accepted, and the dialog says why a file was refused.
> - The screenshots upload one at a time …

**Files edited:** `backend/shared/file_storage.py`, `backend/feedback/models.py`, `backend/migrations/versions/b7e2c4f19a30_feedback_screenshots.py`, `backend/gm/campaigns/teardown.py`, `frontend/src/lib/recentErrors.js`, `frontend/src/lib/recentErrors.test.js` · **Commands run:** 50

### 2. 2026-12-15 22:56

**Robert:**
> stop the backend so i can test recent errors

**Claude:**
> The backend is stopped: `/health` no longer answers. The frontend is still running on 5173.
> 
> 1. Click around in the app so a few calls fail. Open a character sheet or an NPC list, for example. You'll see load errors, which is expected.
> 2. Tell me when you're done and I'll start the backend again (or ask whenever you like).
> 3. With the backend back up, send a report from the **same tab**. The list of recent errors lives only in that tab and is lost if you reload the page.
> 4. On `/admin/feedback`, open **Recent errors (n)**. Each failed call should show as `GET /api/... → NETWORK`, because no status comes back when the server is down.
> 
> To stop it, I ended only the backend server I had started, plus the worker it leaves behind when it reloads. The full backend test run I started earlier is still going, and I'll report its result when it finishes.

**Commands run:** 7

### 3. 2026-12-15 22:57

**Robert:**
> okay i clicked around so we should have some errors. Start it again

**Claude:**
> The backend is running again on :8000, and its health check answers.
> 
> Without reloading the page, send a report from the same tab you clicked around in. Then open `/admin/feedback` and expand **Recent errors (n)**. The calls that failed while the server was down should show as `GET /api/... → NETWORK`.
> 
> The backend test run is still going, and I'll report its result when it finishes.

**Commands run:** 2

### 4. 2026-12-15 22:59

**Robert:**
> So everything worked except for recent errors. Those didnt come up on the admin page, but all the screen shot stuff did.

**Claude:**
> I don't think this is a bug. No report was sent after the backend came back up, so none could include the errors.
> 
> From the server log since the restart:
> 
> - You logged in (`POST /api/auth/login`).
> - You opened the admin inbox.
> - You viewed report 3's screenshot and then deleted report 3.
> - There is **no `POST /api/feedback`** at all.
> 
> So report 3, the one with the screenshot, was sent **before** I stopped the backend, when there were no failed calls yet. It also had to be sent while the server was up, because a report can't be submitted while the server is down. The failed calls from while it was down were only ever held in that browser tab. They would only reach the server inside a report sent from that same tab afterwards.
> 
> To test it, in this order:
> 
> 1. As the player, in one tab, click around **while the backend is down**. Tell me when, and I'll stop it again.
> 2. Once I've restarted i …

**Commands run:** 3
