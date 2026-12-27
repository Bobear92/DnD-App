---
session_id: 6cf73e39-9f29-48ae-8010-f1907f94cf13
title: Production-ready plan; rules left out of production
date: 2026-12-26
started: 12:42
branch: main
area: tooling
tags: [build, tooling, docs, deployment, campaign-mode, app-shell, campaign-settings, ci, e2e-sweep, guard-test, ai-workflow, worldbuilding-demo]
issues: []
summary: 11 tickets to a player-ready production; T5 built (no D&D rules in the live build); /grill plans concurrency
turns: 11
stepped_in: true
last_uuid: 9ffdaa8d-ce40-4d0e-b5e7-2c22fabfc2b0
---

# Production-ready plan; rules left out of production

<!-- Claude fills the sections below with /log. area is one of: character-system, campaign-tools, encyclopedia, backend, tooling -->

## Summary

- The red CI run (70d3f2d) was already fixed by 0249ca7; nothing to change.
- Grilled "production ready for players" → GO, 11 tickets: `docs/tickets/production-ready.md`.
- Built T5: `RULES_ENABLED` / `VITE_RULES_ENABLED`, rules routes split into `rulesRoutes.jsx` with a stub for rules-off
  builds, a CI check that no rules text is in the bundle, `e2e-up.sh --rules-off`, a real browser tab title.
- `/grill` section 6: how many tickets can run at once, in two lanes (Claude, Robert).

## Where Claude struggled / where Robert stepped in

- Proposed copying Yaara and seeding the compendium in production; Robert chose to rebuild Yaara by hand and leave rules out.
- Recommended making the repo private; it is public on purpose (resume).
- The first `--rules-off` try exported the switch to the seed step too, which needs the rules API. Fixed by scoping it to the
  two servers.

## Decisions

- Production starts empty and is world-building only for everyone, admin included, until the rules are ready.
- The rules are cut by swapping the routes module at build time, not by hiding pages: the bundle is public before login.
- Sign-up needs a code; players use a domain Robert buys; a new Gmail owns the app's services.

## Open threads

- The production API did not answer on 2026-12-26; the free database probably expired (T3).
- Next: T1–T3 with Robert in one session, T6 (sign-up code) in another. Only the T6 session edits files.
- Campaign Settings still mentions characters in the end/delete campaign text of a rules-off build (harmless, left).

## Turn log

<!-- Appended automatically after every response by .claude/hooks/session-log.mjs. Do not edit. -->

### 1. 2026-12-26 12:42

**Robert:**
> It looks like the CI part of my project failed in github. Lets take a look and fix it.

**Claude:**
> The CI failure you saw is already fixed, and `main` is green, so I didn't change anything. The failed run was on the "Responsive close-out" commit (`70d3f2d`, Dec 23). The next commit, `0249ca7`, fixed it about 3 hours later, and all five CI jobs passed on it. That commit is the current tip of `main`, both locally and on GitHub.
> 
> Two things had failed, and `0249ca7` addresses both:
> 
> | Job | What went wrong | Fix |
> |---|---|---|
> | **Frontend tests** | This was a real, timing-dependent bug on the feedback admin page. Text typed into the private note box could be wiped just after the page loaded, which left the Save button disabled. | [FeedbackAdminPage.jsx](frontend/src/admin/FeedbackAdminPage.jsx#L137) now resets the box only when a newly saved note arrives. A regression test was added. |
> | **Responsive sweep (WebKit)** | The Rest dialog was reported as too tall for a phone in landscape. …

**Commands run:** 2

### 2. 2026-12-26 12:44

**Robert:**
> oh okay if its fixed then we are good. We will move on to other stuff.

**Claude:**
> Sounds good. What would you like to work on next? Once you pick something, I'll start a fresh branch off `main` for it.
> 
> Your notes list these as the next open items:
> - **Locations on a phone:** a `/grill` planning session, the next step after the responsive work.
> - **Items deep dive:** paused after T2, so it would pick up at T3 in [items-deep-dive.md](docs/tickets/items-deep-dive.md).
> - **January demo prep:** getting the world-building tools ready to show your players.

### 3. 2026-12-26 12:46

**Robert:**
> Let set the locations on phone for a future development. I want to get production ready so i can start adding data and inviting my players to make account and inviting them to my session 0 campaign. 
> 
> What do we need to do to get production ready. I imagine finish up the work for password recovery and pay for our database so data is solid and safe.

**Claude:**
> **Production looks down right now, so that comes first.** The website loads, but its backend didn't answer any of my requests (one waited 90 seconds, two waited 40). The likely cause is the free database, which was due to expire around Dec 18: the backend can't start without it. I can't see Render, so check the `dnd-app-db` status and the `dnd-app-api` logs there.
> 
> You're right about the database and password recovery. Password recovery is already built and only needs an email service connected. This is the order I'd go in:
> 
> | # | Step | Who |
> |---|---|---|
> | 1 | **Pay for the database (~$6/mo) and backend (~$7/mo).** This adds daily backups and stops the backend sleeping. If the old database is gone, we make a new one, since it only held test data. Prices are from our November notes. | You, I'll guide |
> | 2 | **Buy a domain (~$10–15/yr) and start Postmark approval.** Do this early, beca …

**Commands run:** 8

### 4. 2026-12-26 12:50

**Robert:**
> So we can start from scratch. There was nothing in the database we need to save. And we will get everything set up before inviting players.

**Claude:**
> Good, that makes this simpler: we create a new, empty production database and don't need to rescue the old one. I'm taking "nothing to save" to mean **production only**. Your local Yaara world stays untouched, and we can decide whether to copy it over once production is running.
> 
> **Your part now, in Render (about $13/mo total going by our November notes, so check the prices shown):**
> 
> 1. **Check the old database.** Open `dnd-app-db` and see whether it says expired or suspended. That would confirm why the site is down.
> 2. **Create the new one.** Go to New → Postgres and name it `dnd-app-db-prod`. Choose region **Virginia (US East)**, the same as the backend, and pick the cheapest **paid** plan. Make sure it isn't the free one.
> 3. **Upgrade the backend.** Open `dnd-app-api` and change its instance type to **Starter**. It will stop going to sleep, and we'll get a shell for loading the spell …

### 5. 2026-12-26 12:52

**Robert:**
> okay before we start I have some questions. 
> 
> I think i shoud set up an new Gmail account that is just for this app in poduction. So it would be in all our varius acconts (Render, Cloudflare, ect) use that new account. That way as the app grows its not crowding up or being lost in my normal professional account. 
> 
> How does that sound? Lets do a grill for the work to get production player ready and then we will ticket everything.

**Claude:**
> **Grill verdict: GO.** The work is now 11 tickets in [production-ready.md](docs/tickets/production-ready.md), on a new branch, `feature/production-ready`. Nothing is committed yet, and I haven't changed any app code.
> 
> | # | Ticket | Who |
> |---|---|---|
> | T1 | New Gmail account; move Render and Cloudflare to it | You |
> | T2 | Buy the domain and request Postmark approval | You |
> | T3 | Get production running again on paid services | You, I check |
> | T4 | Test Organizations and the phone layout | You test, I fix |
> | T5 | Leave the rules out of the live site | Me |
> | T6 | Sign-up code | Me |
> | T7 | Release on the new domain | Me, with your yes |
> | T8 | Turn on email and test a password reset | Both |
> | T9 | Your admin account, plus a backup we've actually restored | Both |
> | T10 | Full practice run as a player | Both |
> | T11 | Build the session 0 world and invite players | You |
> 
> **Your answ …

**Commands run:** 7

### 6. 2026-12-26 12:59

**Robert:**
> Let us look at this one, but also update the grill skill to see how many tickets can be run concurrently.

**Claude:**
> T5 is built and working locally, and the grill skill now covers running tickets at the same time. The full backend test suite is still running, so I'll confirm that result when it finishes. Nothing is committed or released.
> 
> **T5: rules left out of the live site**
> - **Rules text is out of the download.** A production-style build contains none of the 12 rules phrases I search for, and it's less than half the size (1.3 MB, down from 2.8 MB).
> - **The server refuses rules requests too.** Character, encounter, loot table, spell, class and item addresses don't exist when the switch is off. Every campaign is world-building only, including yours.
> - **World-building still works.** I opened every page and tab as both GM and player and found no errors, failed requests or links to rules pages. All 4,513 frontend tests pass.
> - **It stays that way.** GitHub's tests now build this version every time an …

**Commands run:** 21

### 7. 2026-12-26 13:09

**Robert:**
> So we can run the long chain in sessions that i am doing most of the work and then another session for T6. Can we run those two tegether without stepping on each others toes?

**Claude:**
> **Yes, they can run together.** Your chain (T1, T2 and T3) happens on the Gmail, Cloudflare, Postmark and Render websites, while T6 is all code, so they barely touch.
> 
> **Ship T5 first.** It's uncommitted, and T6 changes some of the same files. The full backend test suite is still running, so wait until I confirm it passed, then type `/ship-it`.
> 
> **Then open two sessions:**
> 
> | | Session A: your chain | Session B: T6 |
> |---|---|---|
> | **Does** | Guides you through T1, T2 and T3, and checks production | Builds and tests the sign-up code |
> | **Project files** | Changes none | The only session that edits files |
> | **Branch** | Doesn't create or switch branches | Its own new branch from `main` |
> 
> You can paste these to start them:
> 
> > **Session A:** Guide me through T1, T2 and T3 in docs/tickets/production-ready.md, one step at a time. Another session is building T6 in this same folder, so don' …

**Commands run:** 1

### 8. 2026-12-26 13:10

**Robert:**
> Should we /ship-it  what we have here first?

**Claude:**
> **Yes, ship this first, but not quite yet.** The full backend test suite is still running. It started about 8 minutes ago, and the same suite takes around 21 minutes on GitHub. I'll tell you when it finishes.
> 
> - **If it passes:** type `/ship-it`, then open the two sessions.
> - **If anything fails:** I'll fix it before you ship.
> 
> **What would ship:** T5, the 11 tickets, the grill skill update and the matching docs. It goes to `main` only, so the live site won't change until the T7 release.
> 
> **You don't have to wait to start T1.** Creating the Gmail account and switching the Render and Cloudflare emails to it doesn't touch the project.

**Commands run:** 1

### 9. 2026-12-26 13:12

**Robert:**
> okay when the backend test suite is done /ship-it

**Claude:**
> Everything for the ship is ready except the backend suite, which is still running. **Nothing is committed or pushed yet.**
> 
> | Check | Result |
> |---|---|
> | Frontend tests | All 4,513 pass |
> | Feat coverage check | Passes, unchanged |
> | Every page on every device size (860 views) | Nothing cut off or scrolling sideways |
> | World pages with rules off, phone and tablet (122 views) | Nothing cut off or scrolling sideways |
> | Docs and session log | Updated |
> | Full backend tests | Still running |
> 
> **Your shipping rules ask for your OK on the phone screens before I commit.** With the rules on, as you run it locally, the pages should look the same as before. Two screens change in the rules-off version your players will get:
> 
> - **[Campaign Settings](frontend/e2e/screenshots/slot-0/phone/gm/campaigns_campaignId_settings.png):** the mode choice and all the rules settings are gone, which leaves name …

**Commands run:** 7

### 10. 2026-12-26 13:30

**Robert:**
> <task-notification>
> <task-id>b80kkttcu</task-id>
> <tool-use-id>toolu_014TmYmbfWKz7mb6QV9rNHqb</tool-use-id>
> <output-file>C:\Users\<user>\AppData\Local\Temp\claude\045254e682df5b07\6cf73e39-9f29-48ae-8010-f1907f94cf13\tasks\b80kkttcu.output</output-file>
> <status>completed</status>
> <summary>Background command "Run the whole backend test suite" completed (exit code 0)</summary>
> </task-notification>

**Claude:**
> **The full backend suite passed:** 1,794 tests, with 1 skipped. Your local backend is restarted, healthy, and still has the rules on. Nothing new has landed on `main`, so the merge should go straight through.
> 
> Every check is now done. I haven't committed or pushed, because your shipping rules need your OK on the phone screens first, and I only have that from you, not from the tests passing.
> 
> - **[Campaign Settings](frontend/e2e/screenshots/slot-0/phone/gm/campaigns_campaignId_settings.png)** in the version players will get: no mode choice and no rules settings.
> - **Add Campaign:** no longer asks for 5e or 5.5e. I have no phone screenshot of that window.
> 
> Once you say yes, I'll commit, move `main` forward, push and delete the feature branch. The live site won't change. You can then open the two sessions, T1–T3 and T6.
> 
> Are you OK with those phone screens, and should I commit and push to ` …

**Commands run:** 3

### 11. 2026-12-26 13:32

**Robert:**
> yes commit and push.

**Claude:**
> **T5 is shipped.** It's on `main` as `d4a1c3d` and pushed, and the feature branch is deleted. The live site hasn't changed: `production` is still at v0.8.0 until the T7 release.
> 
> GitHub's tests are running on it now, including the new check that no rules text gets into the live build. The last few runs took about 20 to 25 minutes. I'll tell you the result here, and if something fails I'll look into it.
> 
> **You can open both sessions now:**
> 
> > **Session A (your chain):** Guide me through T1, T2 and T3 in docs/tickets/production-ready.md, one step at a time. Another session is building T6 in this same folder, so don't edit files, switch branches, run tests or restart servers. Keep a list of doc updates to make after T6 ships.
> 
> > **Session B (T6):** Build T6 in docs/tickets/production-ready.md on a new branch from main. Another session is guiding me through T1 to T3 and won't edit files. Don …

**Commands run:** 3
