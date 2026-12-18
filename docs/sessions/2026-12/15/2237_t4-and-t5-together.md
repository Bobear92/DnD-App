---
session_id: af3e60c3-0fb2-4b82-ad5d-0ee71c051e03
title: Feedback screenshots, snapshots, recent errors
date: 2026-12-15
started: 22:37
branch: feature/demo-prep
area: backend
tags: [build, qa, feedback, migration, security, worldbuilding-demo]
issues: []
summary: Feedback T4 (≤3 screenshots per report) + T5 (server-built snapshot, recent failed calls/errors); QA'd and shipped
turns: 11
stepped_in: false
last_uuid: 6c3937c7-0df6-46ad-af43-a94021eeec0b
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

### 5. 2026-12-15 23:00

**Robert:**
> oh i got it. Its fine everything is working. 
> 
> Lets /ship-it

**Claude:**
> The whole Feedback button feature (T1–T5) is on `main` and pushed: **`3c61865`**. `feature/feedback-button` is deleted locally and on GitHub.
> 
> - **Tests:**
>   - Frontend: 4,256 passed and the production build succeeds.
>   - Backend: 1,616 passed and 1 skipped. I re-ran the teardown and feedback tests after editing a comment in `teardown.py` during the run; all 76 passed.
>   - The feat-coverage check is OK.
> - **Checked in the real app:** your QA covered screenshots, snapshots and recent errors.
> - **Docs:** the API, schema, frontend map, backend-test list, backlog and ticket file are updated, and all tickets are marked QA'd. CLAUDE.md didn't need anything new this session, and the agent and command files had nothing out of date.
> - **Session log:** written, with a new `feedback` tag added to the tag list.
> 
> Still to do before the January demo:
> - **Not released.** Production doesn't have this ye …

**Commands run:** 17

### 6. 2026-12-15 23:15

**Robert:**
> okay if i do the release command can i turn my computer off or should i wait until tomorrow

**Claude:**
> You can turn the computer off once the release has pushed to `production`. The deploy itself runs on GitHub and Render, not on your machine. Plan on about 30 minutes for the whole thing:
> 
> 1. **Wait for CI on `main`** (about 10 minutes). I just pushed `3c61865`, so CI is running on it now, and `/release` waits for it to pass.
> 2. **Your "yes"**, then I set the version and fast-forward and push `production`. This takes a minute or two.
> 3. **Render deploys** after CI passes again on `production` (about 10 more minutes). The two new migrations run when the backend starts.
> 4. **Check the live site.** I confirm the backend health check, the new frontend and that the database is migrated.
> 
> If you shut down after step 2, the deploy still finishes, but nobody checks it until tomorrow. A failed deploy normally just leaves the previous version running, so the risk is small. Your production data is t …

**Commands run:** 1

### 7. 2026-12-17 12:44

**Robert:**
> <task-notification>
> <task-id>b9zio8qrh</task-id>
> <tool-use-id>toolu_016iP5KeTMVLykDb3m7E1Jej</tool-use-id>
> <status>stopped</status>
> <summary>Background shell command didn't finish before the previous session ended</summary>
> <note>No completion record was found for it in the previous session. It may have been stopped (via the UI, Monitor timeout, or agent teardown — these leave no transcript marker), or it may have been running when the previous Claude Code process exited. Check the output file for partial results before assuming it completed.</note>
> </task-notification>

**Claude:**
> _(no text reply)_

### 8. 2026-12-17 12:44

**Robert:**
> sorry i had to leave. Is it ready for release?

**Claude:**
> Yes, it's ready.
> 
> - **CI passed** on `3c61865`, the feedback-button commit (finished on the 15th, about 20 minutes).
> - **`main` is in sync with GitHub**, and nothing else has landed since.
> - **What would ship:** `production` is at `6c1b145` (player legends T6), so this release is just the Feedback button (T1–T5), plus its two migrations.
> 
> If you run `/release`, it will take about 20–30 minutes. I'll show the version and release notes and wait for your yes before pushing anything. After that, Render takes about 10 minutes to deploy, then I check the live site. Once the push is done you can shut down if you need to; you'd only miss the live-site check.
> 
> After it deploys, your production account still needs the admin flag before the inbox appears there.

**Commands run:** 1

### 9. 2026-12-17 12:47

**Robert:**
> /release

**Claude:**
> The release checks are done and it's ready to go. Before anything is pushed I need your yes, plus one step in the Render dashboard.
> 
> **Version: `v0.8.0`.** This is a new feature players will see, so the middle number goes up.
> 
> **Commits:** `v0.7.0..3c61865`, a single commit.
> 
> **Release notes**
> - *Features*
>   - A **Feedback** button on every page, once you're logged in. A player can send a bug report or a suggestion. It can include up to 3 screenshots, picked from files or pasted.
>   - Each report automatically includes the page it was sent from, a copy of the character, NPC, location or session on screen (private notes removed), and any recent errors.
>   - A new **Feedback inbox** at `/admin/feedback`, for the admin account only. It can be filtered, and each report can be marked New, Seen or Done, given a private note, or deleted.
> - *Behind the scenes*
>   - A report keeps the names of the w …

**Commands run:** 4

### 10. 2026-12-17 12:51

**Robert:**
> nothing in production is set data we need to save. Delete everything i dont care. 
> 
> Yes you can release/

**Claude:**
> CI on `production` takes about 20 minutes (the backend suite is long). It's running in the background; I'll pick up when it finishes and then check the live site.

**Commands run:** 3

### 11. 2026-12-17 13:11

**Robert:**
> <task-notification>
> <task-id>btxay7ihc</task-id>
> <tool-use-id>toolu_0111Raiamg4oS6M1G7d6y8pv</tool-use-id>
> <output-file>C:\Users\<user>\AppData\Local\Temp\claude\045254e682df5b07\af3e60c3-0fb2-4b82-ad5d-0ee71c051e03\tasks\btxay7ihc.output</output-file>
> <status>completed</status>
> <summary>Background command "Wait for production CI run" completed (exit code 0)</summary>
> </task-notification>

**Claude:**
> **`v0.8.0` is live in production** (commit `3c61865`). Both the frontend and the backend deployed.
> 
> **Checked from outside:**
> - The frontend changed to the new build (`index-RfLc0RKJ.js` became `index-C2aWD65o.js`).
> - The backend health check returns 200.
> - The new `/api/feedback` route answers 401 without a login, so the new backend is running. The backend only starts after `alembic upgrade head` succeeds, so both migrations ran.
> - A login with a made-up account gets 401, so the database is reachable.
> - API docs return 404, so they're still off.
> - The site is still allowed to call the API (CORS).
> - `/campaigns/1/characters` and `/admin/feedback` both load (200).
> 
> I skipped the backup and the rehearsal, as you said. Nothing in production was deleted.
> 
> **Left for you:**
> 1. **Smoke test in the browser.** Log in, open a campaign, then open an existing character, save it, reload it and check …

**Commands run:** 5
