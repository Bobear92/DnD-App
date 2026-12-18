---
session_id: 21effaec-bbeb-4305-9237-a88fb49fa298
title: Demo prep — maps, portraits, loose event dates
date: 2026-12-17
started: 13:02
branch: feature/organizations
area: campaign-tools
tags: [build, qa, bugfix, campaign-tools, migration, player-editing, worldbuilding-demo]
issues: [rework]
summary: Map zoom past 100%, drag-to-pan, Explore Map; NPC portrait lightbox; Before/After/c. event dates
turns: 13
stepped_in: true
last_uuid: e5ed7cb6-8593-48da-970d-6db4aaab7165
---

# Demo prep — maps, portraits, loose event dates

<!-- Claude fills the sections below with /log. area is one of: character-system, campaign-tools, encyclopedia, backend, tooling -->

## Summary

- Map viewer: zoom above 100% works (the canvas was a shrinkable flex item), drag-to-pan, Explore Map, wheel no longer scrolls the page.
- NPC portrait: a click enlarges it, for everyone; upload stays on "Change portrait" and drag-drop.
- Timeline events: `date_qualifier` (on / before / after / around), migration `e015f75b94cd`, a Timing dropdown, and sort order within the year.
- Checked in a real browser against a throwaway world before shipping.

## Where Claude struggled / where Robert stepped in

- Rework: the drag code passed its jsdom tests with two bugs, found on a re-read at ship time: a drag released off the map swallowed the next click, and pressing the scrollbar could start a pan. Drive pointer code in a real browser when it is built, not at ship time.
- Claude said the feedback button was not in production, but v0.8.0 had shipped it from another session. Check the `production` branch before stating what is live.
- Robert interrupted twice around the loose-date question; the proposal was then accepted as offered.
- Robert found that a location's Timeline tab cannot link an event.

## Decisions

- Loose dates are a qualifier beside the year, not a fake year: `absolute_year` is untouched and only the sort rank changes.
- Clicking an existing portrait enlarges it for the GM too, instead of opening the file picker.

## Open threads

- Organizations (council, resistance, guild…): proposed as a new world content type with a Secret switch per member. Robert has not confirmed the scope; grill and ticket it next. See docs/backlog.md.
- "Link an event" on a location's Timeline tab: offered, not answered.
- Production: Robert's account still needs `is_admin` for the feedback inbox.

## Turn log

<!-- Appended automatically after every response by .claude/hooks/session-log.mjs. Do not edit. -->

### 1. 2026-12-17 13:02

**Robert:**
> Okay lets start the front end and back end. Locally i am going to get ready what i want for the demo. We will see how it looks and then get ready to deloy it together for good.

**Claude:**
> Both servers are running. I created the branch `feature/demo-prep` from an up-to-date `main` first, so any fixes from this session stay off `main`.
> 
> - **Frontend:** http://localhost:5173
> - **Backend:** http://localhost:8000. The health check answers "healthy", and the database migrations were applied when it started.
> 
> Go ahead and set up what you want for the demo. I'll wait for you and won't touch the app or add data. Tell me if you hit anything you want fixed.
> 
> For deploying: the feedback button is on `main` but isn't in production yet, so `/release` will push it along with whatever we fix here. Before the demo, we should also check that your production account has admin turned on, so the feedback inbox shows up for you.

**Commands run:** 5

### 2. 2026-12-17 13:12

**Robert:**
> For maps. The most you can zoom in is 100%. Even if you go beyond that it doesnt zoom in. Id like to be able to zoom in closer on maps.

**Claude:**
> I added drag-to-pan and an "Explore Map" button to the map viewer. Your browser should have picked up the changes already, but refresh if not.
> 
> - **Drag to pan:** the cursor is a hand over the map; hold the mouse button and drag to move around. A drag won't drop a pin or open one, but a plain click still works as before. While you're placing or moving a pin, the cursor is a crosshair instead.
> - **Explore Map:** a new button next to Add Pin. It hides the small map list on the left and makes the map fill nearly the whole screen. Click "Exit Explore" or press Esc to go back.
> - **Mouse wheel:** it now only zooms the map. Before, it also scrolled the page at the same time.
> 
> Players get the Explore button too. I added tests for zooming past 100%, Explore mode, the cursors, and drag versus click. The map tests all pass. In the full frontend run, one git-hook test unrelated to maps timed out whi …

**Files edited:** `frontend/src/locations/pages/LocationDetail.jsx` · **Commands run:** 16

### 3. 2026-12-17 14:02

**Robert:**
> For the npc sheet. When you click on the image lets expand it so they can see closer up.

**Claude:**
> Clicking an NPC's portrait now opens it in a large window over the page, sized to fit your screen. Click outside it, press Esc, or use the X to close it. All frontend tests pass, including three new ones for this.
> 
> - **Players can open it too.**
> - **One behaviour changed for you as GM:** clicking the portrait used to open the file picker, and now it enlarges the image. To swap the image, use the "Change portrait" link under it or drop a new file onto the box. If an NPC has no portrait yet, clicking the empty box still opens the picker.
> 
> Character sheet portraits don't do this. Say if you want the same for those. Everything is still uncommitted on `feature/demo-prep`.

**Commands run:** 10

### 4. 2026-12-17 14:08

**Robert:**
> yes it works

**Claude:**
> Good, glad it works. Keep going with your demo setup and send me the next thing you find.
> 
> So far on `feature/demo-prep`, all uncommitted:
> - Map zoom now goes past 100%.
> - You can drag the map to move around it, and the "Explore Map" button gives it nearly the whole screen.
> - Clicking an NPC's portrait opens it large.
> 
> When you're happy with the demo, run `/ship-it` to merge it into `main`, then `/release` to deploy. The release will include the feedback button too.

### 5. 2026-12-17 14:09

**Robert:**
> I have a point on my calendar i am having issues with 
> 
> What if i want just a pre 30,000 years like the first entry here on my calendar. So not a specific date just a before.

**Claude:**
> Right now a timeline event has to sit on an actual year: era plus year, with month and day optional. The event can't say "before" that year, so the only workaround is something like year 30,001 BBF with "Pre" in the title. That's a hack, and players would see a precise date that isn't true.
> 
> **My suggestion:** add a small "Timing" choice to the event's date with four options:
> - **On:** the normal case, how every event works today.
> - **Before:** shows "Before 30,000 BBF" and sorts just ahead of everything in 30,000 BBF.
> - **After:** shows "After 30,000 BBF" and sorts just after everything in that year.
> - **Around:** shows "c. 25,783 BBF", for dates the lore only knows roughly.
> 
> It's one new column on timeline events, and every existing event defaults to "On". Nothing changes for current data, and it's safe to roll back on deploy. In the event form it's one dropdown next to the year. The t …

**Commands run:** 1

### 6. 2026-12-17 14:10

**Robert:**
> Sure

**Claude:**
> A location's Timeline tab only lists events that are already linked to it. It has no button to add one. The link is made from the event's side instead:
> 
> 1. Open the **Timeline** page.
> 2. Click the event to expand it.
> 3. Under **Locations**, choose "Add location…", pick Yaara, optionally write a note, and add it.
> 
> It then shows up on Yaara's Timeline tab.
> 
> NPC pages do have a block for linking and creating events right on the page, but locations never got one. I can add a "Link an event" control to the location's Timeline tab: pick an existing event, add an optional note, and link it, using the same link the Timeline page makes. Unlinking would work from there too.
> 
> The Timing work (Before / After / Around) is finished, pending the test runs still going. Backend: 207 timeline and anchor tests pass, and the migration is applied to your local database. Frontend: the new timeline and locatio …

**Files edited:** `frontend/src/timeline/dateQualifier.js`, `frontend/src/timeline/dateQualifier.test.js` · **Commands run:** 41

### 7. 2026-12-17 14:22

**Robert:**
> <task-notification>
> <task-id>b12zz39dy</task-id>
> <tool-use-id>toolu_01Kg7i3aHesLaMZ3Bw8m6tPH</tool-use-id>
> <output-file>C:\Users\<user>\AppData\Local\Temp\claude\045254e682df5b07\21effaec-bbeb-4305-9237-a88fb49fa298\tasks\b12zz39dy.output</output-file>
> <status>completed</status>
> <summary>Background command "Run full frontend suite" completed (exit code 0)</summary>
> </task-notification>

**Claude:**
> The full frontend run passed: 4,269 tests in 202 files, all green, including the new Timing tests. The full backend run is still going, and I'll report when it finishes.
> 
> Should I add a "Link an event" control to the location's Timeline tab?

**Commands run:** 1

### 8. 2026-12-17 14:42

**Robert:**
> <task-notification>
> <task-id>b8jz663he</task-id>
> <tool-use-id>toolu_014UuYL8enrGQPqnZNz5Yx6B</tool-use-id>
> <output-file>C:\Users\<user>\AppData\Local\Temp\claude\045254e682df5b07\21effaec-bbeb-4305-9237-a88fb49fa298\tasks\b8jz663he.output</output-file>
> <status>completed</status>
> <summary>Background command "Run full backend test suite" completed (exit code 0)</summary>
> </task-notification>

**Claude:**
> The Timing feature (Before / After / Around) is ready to try. Both full test suites pass: backend 1,621 passed with 1 skipped, frontend 4,269 passed.
> 
> In an event's Start Date there's a new **Timing** dropdown with four choices:
> - **On:** the default, and what every existing event already is.
> - **Before:** shows "Before 30,000 BBF" and sorts ahead of everything else in that year.
> - **After:** shows "After 30,000 BBF" and sorts behind everything else in that year.
> - **Around:** shows "c. 25,783 BBF".
> 
> For your first entry, set the year to 30,000 BBF and Timing to Before. The wording also appears on a location's Timeline tab and on the event cards on NPC and character pages.
> 
> Your local database already has the new column. It's a safe add-only change, so it's fine to deploy. Everything is still uncommitted on `feature/demo-prep`.
> 
> Should I add a "Link an event" control to the location's Ti …

**Commands run:** 1

### 9. 2026-12-18 11:57

**Robert:**
> <task-notification>
> <task-id>b8z4m7rnd</task-id>
> <task-id>bun57emuu</task-id>
> <task-id>__orphan_summary__:shell</task-id>
> <status>stopped</status>
> <summary>2 background shell command tasks didn't finish before the previous session ended. Task ids: b8z4m7rnd, bun57emuu.</summary>
> <note>No completion record was found for them in the previous session. They may have been stopped (via the UI, Monitor timeout, or agent teardown — these leave no transcript marker), or they may have been running when the previous Claude Code process exited. They have been marked stopped. Task ids in this notification …

**Claude:**
> _(no text reply)_

### 10. 2026-12-18 11:58

**Robert:**
> My computer restarted. Lets restart the frontend and backend

**Claude:**
> Both servers are running again, and the database is up with the Timing migration applied.
> 
> - **Frontend:** http://localhost:5173
> - **Backend:** http://localhost:8000
> 
> The restart didn't lose any work. The map zoom, drag and Explore changes, the larger NPC portraits and the event Timing options are all still on `feature/demo-prep`, uncommitted.
> 
> **Correction on the feedback button:** I told you it wasn't in production yet. My notes now say it went live on December 17 as v0.8.0, so the next release only needs to carry this branch's changes. Your production account still needs admin turned on before you can see the feedback inbox.
> 
> Should I add a "Link an event" control to the location's Timeline tab?

**Commands run:** 4

### 11. 2026-12-18 13:40

**Robert:**
> One thing i see we dont have is an orgalization tab. So that would be for a group of people, a council, a resistance group, etc.

**Claude:**
> You're right, and nothing like it was ever planned: no to-do, no design notes. The app already knows how to share, edit and track history for NPCs and locations, so organizations can plug into that instead of being built from scratch.
> 
> **What I'd build first**
> - **An Organizations page in the sidebar**, next to NPCs and Locations. Like those, organizations belong to the world, so all your campaigns in it can use them.
> - **Each organization's page, in short tabs:**
>   - **Details:** name, type (council, resistance, guild, cult and so on, or type your own), status (active, disbanded, secret, unknown), emblem, summary and description
>   - **Goals & Beliefs:** what they want, what they stand for, and their methods
>   - **Members:** NPCs and player characters, each with a role such as "Leader" or "Spy"
>   - **Locations:** headquarters and other places they operate
>   - **Timeline:** events they we …

**Commands run:** 2

### 12. 2026-12-18 13:43

**Robert:**
> sure lets run /ship-it on current stuff not pushed

**Claude:**
> Everything is shipped: `main` is now at **`2a01372`** and pushed to GitHub, and `feature/demo-prep` is deleted. It isn't in production yet; that takes a `/release`.
> 
> **What went in**
> - **Maps:** zoom past 100%, drag to move around, and Explore Map.
> - **NPC portraits:** click to see them large.
> - **Timeline events:** Timing can be On, Before, After or Around.
> 
> **Two bugs fixed while shipping:** I found these when I reread the map drag code.
> - If you let go of a drag outside the map, your next click was ignored.
> - Dragging the map's scrollbar could also start moving the map.
> 
> **Checks**
> - **Frontend:** all 4,270 tests pass and the production build works.
> - **Backend:** the full run passed yesterday (1,621 passed, 1 skipped), and that code hasn't changed since.
> - **Real browser:** I tried every new feature in a temporary world, which I then deleted. Your demo data wasn't touched.
> - **GitHub …

**Commands run:** 9

### 13. 2026-12-18 13:57

**Robert:**
> sure lets do it in another session. Make sure you have everything you need for there.

**Claude:**
> Everything is ready for the next session. The plan is in [docs/tickets/organizations.md](docs/tickets/organizations.md), and I've suggested a new session called **"Organizations: grill, then T1"** that you can start with its button. If you open one yourself, just say "start on docs/tickets/organizations.md".
> 
> **What's in the file**
> - **The plan you agreed to:** the tabs, links that show from both sides, the Secret switch, and what's saved for later.
> - **Four steps, with you testing after each one:**
>   1. The page itself, with sharing and history
>   2. Members and the Secret switch
>   3. Locations and events
>   4. A final pass for the demo
> - **What I learned from the code:** what can be reused, plus one problem to settle before building: the app's current linking system has no way to keep a link secret.
> 
> **Two questions you'll be asked**
> - Should a new member start out secret or visible to p …

**Commands run:** 5
