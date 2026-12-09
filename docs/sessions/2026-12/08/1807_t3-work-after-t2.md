---
session_id: 27b8187f-160b-42c3-8c01-13f0c769725b
title: Locations, maps and pins move to grants (T3)
date: 2026-12-08
started: 18:07
branch: main
area: campaign-tools
tags: [build, qa, worlds, visibility, campaign-tools, migration, security, user-rule, worldbuilding-demo]
issues: [wrong-surface, rework]
summary: World vs campaign T3 — location/map/pin flags become grants; top location IS the Locations page; player-rooted tree
turns: 18
stepped_in: true
last_uuid: dff5c299-5d60-4830-a952-2c9656f038ff
---

# Locations, maps and pins move to grants (T3)

<!-- Claude fills the sections below with /log. area is one of: character-system, campaign-tools, encyclopedia, backend, tooling -->

## Summary

- T3 of `docs/tickets/world-vs-campaign.md`: `is_visible_to_players` dropped from locations, maps, pins (migration
  `d4f1a7c9e2b6`); all reads go through `gm/worlds/visibility.py`. Registry: location (details/lore/environment/
  adventure), map (no sections, `world_query` via location), pin (`description`). Map shows only while its location is
  visible; pin only while its map is. NPC last-known location, session/timeline location links filtered too.
- Frontend: location Sharing tab; maps as `Map: <name>` chips on the location's RevealControl rows (`childPieces`);
  pin sharing in the pin Edit dialog; old toggles removed.
- From Robert's QA: the top-level location's page is embedded as the Locations page (`LocationPanel`, its own address
  redirects); a player's tree roots at the uppermost location they can see; adding a grantee turns everything on.
- Tests: frontend 4095 pass; backend suite (1288) re-run at ship.

## Where Claude struggled / where Robert stepped in

- Forgot to restart the backend after the migration → Robert hit "Failed to load locations". Restart right after any
  migration, before handing over.
- Migrations (T2's and T3's) shared every "visible" row with EVERY campaign of the world → a location showed as shared
  with a campaign that never had it. Robert: "the default for everything should be hidden." Both migrations rewritten to
  share nothing; 65 dev-DB grants cleaned.
- `wrong-surface`: map sharing first shipped as a hover-only share icon + dialog. Robert shared the location, expected
  the map to follow, and couldn't find the icon ("shouldn't the map permissions just be one of the options I toggle").
  Moved to chips on the location's row. Hover-only controls for a required step should have been a red flag.
- `rework`: built read-only pins on the World Hierarchy map preview, then Robert asked for the whole top-level page
  there — the preview and its pins were deleted within the hour. Asking what "info" meant before building would have
  skipped a round.
- Chose map chips OFF on add (to honour "hidden by default"); Robert: "Everything should be on." Hidden-by-default is
  about content nobody has shared, not about the act of sharing.
- Player tree rooted only at the world's top level → a player with only their town saw "No hierarchy configured".
  Robert supplied the rule (uppermost visible level is the player's root).
- A PowerShell Get-Content/Set-Content edit mangled en dashes in a test file (cp1252) → 5 false failures. Use Python/
  Edit for file edits, never PowerShell Set-Content on UTF-8 sources.

## Decisions

- Everything starts hidden: flag-retiring migrations share nothing; no default grants (memory `feedback_default_hidden`).
- Adding a grantee shares the piece, all sections and all child maps; the GM unticks.
- Maps are their own `map` grant but are toggled from the location's row; pins stay per-pin in the Edit dialog.
- A pin's description is its own section.
- The top-level location IS the Locations page; `/locations/:id` for it redirects; unset it and the page returns.
- A player's hierarchy starts at the uppermost location they can see; several roots → separate trees, no embedded page.

## Open threads

- T4 next (timeline eras/events → grants), then T5 sessions, T6 characters — drop flags with no grant backfill.
- `?location_id=` filters on other modules can confirm a hidden location exists (noted in the ticket for T4/T5).
- A–Z/search cards for the top-level location go via its address and redirect to the hierarchy view (fine, not ideal).
- Not yet released: production is still 9f2ceb9; T1–T3 ship together on `/release`.

## Turn log

<!-- Appended automatically after every response by .claude/hooks/session-log.mjs. Do not edit. -->

### 1. 2026-12-08 18:07

**Robert:**
> okay lets work on T3 here now that we have finished T2 in the last session.

**Claude:**
> T3 is built but not finished: the full backend test run is still going and the backend hasn't been restarted yet.
> 
> **Tests so far**
> - Frontend: all 4084 tests pass.
> - Backend: the location, security and grant test files pass (`test_locations.py` 76, the two security suites, `test_content_grants.py`).
> - The migration ran up, down and up again on the dev database without errors, and Alembic sees nothing missing from it.
> - I'll restart the backend once the full suite reports; the restart script kills every Python process, so it can't run during the tests.
> 
> **What changed for you as GM**
> - **Locations** share like NPCs do, from a GM-only Sharing tab. There are four sections, matching the Info cards: Details, Lore & Culture, Environment and Adventure. The eye toggles on the list and tree are now read-only shared / not-shared markers.
> - **Maps** have a share icon on each thumbnail that opens a …

**Files edited:** `backend/migrations/versions/d4f1a7c9e2b6_grants_replace_location_map_pin_flags.py` · **Commands run:** 77

### 2. 2026-12-08 18:44

**Robert:**
> Are there no locations in yaara yet?
> Or is this a bug?

**Claude:**
> That was my bug, not an empty world. I migrated the database, which dropped the old visibility columns, but didn't restart the backend. The old server kept asking for those columns, so every location request failed. It's restarted on the new code now; refresh the page and Yaara's locations should be back.
> 
> Your data wasn't touched. Every location, map and pin that was visible to players before is now shared with every campaign in Yaara. Anything that was hidden stays unshared until you share it.
> 
> The full backend test run was still going when I restarted, and the restart would have killed it, so I stopped it and started it again. It's running in the background now and I'll tell you the result. I should have restarted the backend straight after the migration, before telling you T3 was built.

**Commands run:** 3

### 3. 2026-12-08 18:46

**Robert:**
> This was never on the test campaign one. I dont like that it defaulted to being visible. The default for everything should be hidden.

**Claude:**
> Fixed. Everything now starts hidden.
> 
> - **Your dev data:** I removed the 65 shares the migrations had created, so every location, pin and NPC in Yaara is now hidden. That includes Silvi, whom the T2 migration had quietly shared with Yaara the same way. Prince Thep keeps what you shared by hand in T2's QA: his identity with Yaara and his backstory with one player. Refresh the location's Sharing tab and it should say "Not shared".
> - **Production:** the T2 and T3 migrations now just drop the old checkbox and share nothing. T2 hasn't been released yet, so editing its migration is safe. Both migrations still run cleanly up and down on the dev database.
> - **Going forward:** the "everything starts hidden" rule is now in the ticket, the visibility design doc and my memory, so the later tickets (timeline, sessions, characters) follow it.
> 
> The location grid's eye marker and the Not shared badges a …

**Files edited:** `../../../.claude/projects/c--Users-rober-Documents-Projects-dnd-app/memory/feedback_default_hidden.md` · **Commands run:** 9

### 4. 2026-12-08 18:59

**Robert:**
> <task-notification>
> <task-id>bi223bbmw</task-id>
> <tool-use-id>toolu_01MPLc1JBjpDTJpq5ec2F9r2</tool-use-id>
> <output-file>C:\Users\<user>\AppData\Local\Temp\claude\045254e682df5b07\27b8187f-160b-42c3-8c01-13f0c769725b\tasks\bi223bbmw.output</output-file>
> <status>completed</status>
> <summary>Background command "Rerun full backend test suite" completed (exit code 0)</summary>
> </task-notification>

**Claude:**
> All backend tests now pass.
> 
> The full run had a single failure: an NPC test that still made its location visible with the old checkbox, which the server now ignores, so the player was refused. I changed that test to share the location the new way, and the NPC tests now pass (40). The rest of the full run had already passed (1287), and the frontend passed earlier (4084).
> 
> The backend doesn't need another restart. Since the last one I've changed only tests, migration files and docs, and the edited migration is already applied to your dev database.
> 
> T3 is ready for your check in the app. Everything starts hidden now, so for the two-player test, share the location with both campaigns first. Then share one map with each player or campaign and confirm each sees only their own.

**Commands run:** 4

### 5. 2026-12-08 19:54

**Robert:**
> give me instructions on what i need to test

**Claude:**
> These steps use the Yaara world, which has two campaigns:
> 
> | Account | Role |
> |---|---|
> | **gm_user** | GM of both campaigns |
> | **testuser** | Player in the Yaara campaign (A) |
> | **testuser3** | Player in TestCampaing2 (B) |
> 
> testuser4 is also in Yaara. You don't need them, but they're handy for checking a share to one player rather than the whole campaign.
> 
> Every location, map and pin starts hidden, so the steps begin with you sharing things. A section with no text shows nothing to a player. Make sure Tho-Ri Plateau has something written in **Details** (description) and in **Lore & Culture** (e.g. History) before starting.
> 
> ### Setup (as gm_user)
> 1. Open **Tho-Ri Plateau**. It has one map; upload a second one (any image) so there are two.
> 
> ### 1. Nothing is shared by default
> 2. Log in as **testuser**, then as **testuser3**. Both should see an empty Locations page with no error.
> 
> ### 2 …

**Commands run:** 1

### 6. 2026-12-08 19:56

**Robert:**
> give me the emails for the users

**Claude:**
> These are from your local dev database:
> 
> | Account | Email | Role |
> |---|---|---|
> | gm_user | gm@dnd.com | GM of both campaigns |
> | testuser | test@test.com | Player in the Yaara campaign |
> | testuser3 | testuser3@dnd.com | Player in TestCampaing2 |
> | testuser4 | test4@test.com | Player in the Yaara campaign (optional) |
> 
> My notes have the password for gm@dnd.com as `password123`. I don't know the players' passwords, because only hashed versions are stored. If `password123` doesn't work for them, tell me and I can reset those three to a password you choose.

**Commands run:** 1

### 7. 2026-12-08 22:13

**Robert:**
> for the testing there are multiple maps under the plateau map for 1. Testuser is in the yaara campaign and testuser3 is in the other testing campaign.

**Claude:**
> My database shows one map on Tho-Ri Plateau, "Tho-Ri Plateau (9_1_22)". It has two pins, **Cang Shing** and **Gur Ma**, and each links to its own location. Cang Shing also has a map of its own, which may be the second map you're seeing. If the plateau really shows more than one map on your screen, tell me, because that would be a bug.
> 
> Nothing about locations is shared yet. The only shares in the database are Prince Thep's. Here's the test plan using the plateau:
> 
> **1. Everything starts hidden**
> - Log in as testuser (Yaara) and as testuser3 (TestCampaing2). Neither should see Tho-Ri Plateau in their locations.
> 
> **2. Share the location with one campaign (as gm@dnd.com)**
> - On Tho-Ri Plateau, open the Sharing tab and share it with the **Yaara campaign only**.
> - testuser should now see the plateau, with only the sections you ticked. testuser3 still sees nothing.
> - The map isn't shared yet, …

**Commands run:** 2

### 8. 2026-12-08 22:23

**Robert:**
> Still cant see the map for testuser and so cant see the Cang Shing pin

**Claude:**
> I don't think this is a bug. The map was never shared. The plateau and the Cang Shing pin are shared with Yaara, but the database has no share for the map "Tho-Ri Plateau (9_1_22)". A pin only shows while its map is visible, so testuser sees neither.
> 
> The map share does work. I shared the map with Yaara directly against the backend, and it saved. I then removed it, so your data is as you left it.
> 
> The likely problem is that the share button is hard to find. It only appears when you hover over the map thumbnail, as a small icon in the top-right corner next to the delete icon.
> 
> To continue the test, sign in as gm@dnd.com and open Tho-Ri Plateau. Hover over the map thumbnail, click the share icon, and pick "Share with… → Campaign: Yaara". testuser should then see the map with the Cang Shing pin on it, but not Gur Ma.
> 
> If you'd prefer, I can make the "Not shared" badge on the thumbnail click …

**Commands run:** 4

### 9. 2026-12-08 22:25

**Robert:**
> The map is shared see look

**Claude:**
> That screenshot is the Sharing tab for the location, Tho-Ri Plateau. It is shared with Yaara, and that's working. The map inside it, "Tho-Ri Plateau (9_1_22)", is shared on its own, and it isn't shared with anyone yet.
> 
> The rule is:
> - **Location shared:** testuser sees the plateau and its Info. That matches what you saw.
> - **Map:** needs its own share. That's the step still missing.
> - **Pin:** shows once its map is visible. Cang Shing is already shared.
> 
> You can share the map from the Maps & Pins tab. Hover over the map thumbnail and click the small share icon in its top-right corner.
> 
> You read this tab as covering the map, so the design is confusing. I'd fix that by listing each map on this Sharing tab with its own "Shared with" control. Then everything you share for a location is in one place, and you don't have to hover to find a hidden icon. Do you want me to make that change, or kee …

### 10. 2026-12-08 22:26

**Robert:**
> This doesnt make any sense. Why is sharing the location seperate from sharing the map. Shouldnt the map permissions just be one of the options i toggle

**Claude:**
> The docs are updated. Now I'm waiting for the full test run to finish.

**Commands run:** 13

### 11. 2026-12-08 22:29

**Robert:**
> One other thing this top level world hierarchy view is off. This top level should have all the pins and info that the location that it is should have. So in this case the Tho-Ri Plateau page info.

**Claude:**
> Both changes are in, and all 4091 frontend tests pass. Vite reloads on its own, so just refresh the page.
> 
> **1. A map is now a toggle on the location's Sharing tab.** Each campaign or player row has a "Map: Tho-Ri Plateau (9_1_22)" chip next to Details, Lore and the other sections. The hover share icon and the separate map dialog are gone.
> - When you add a campaign or player, map chips start off, to keep the hidden-by-default rule.
> - Removing a campaign or player with the × also unshares their maps.
> - Each map is still its own share underneath. Pins are still shared from the pin's Edit dialog, and a pin only shows while its map is visible.
> 
> **2. The World Hierarchy map now has its pins and opens its location.**
> - Pins appear on the map. Clicking one shows its description and a "Go to Cang Shing" button.
> - Clicking anywhere else on the map opens Tho-Ri Plateau's page.
> - In Player View, an …

**Commands run:** 11

### 12. 2026-12-08 22:37

**Robert:**
> Yes lets put the locations info on the hierarchy page. Lets get rid of the individual page for a map once it is set as the top level and remake it if it is taken off of the top level. Or just dont have a way to get to it. It seems redundent. The top level page should just be where we start so this case Tho-Ri with all the info that page has.

**Claude:**
> The Locations page now opens on Tho-Ri Plateau's full page, with the hierarchy tree below it. All 4090 frontend tests pass. It's a frontend-only change, so just refresh the page.
> 
> - **Hierarchy view:** the top of the page is the plateau's complete page, with its header, Maps & Pins (pins, editing, Add Pin), Info and Sharing. The read-only map preview and its amber notice are gone.
> - **Player View:** the page's Player View button controls the embedded location too. Players get the same page, showing only what's shared with them.
> - **No separate page:** the plateau no longer has its own page. Any link to it, such as a pin elsewhere pointing at it or an NPC's last-seen location, lands on the Locations page. Clicking it in the tree does nothing, since it's already on screen.
> - **Changing the top level:** if you tick "Top level" on another location while on its page, you're taken to the Locat …

**Commands run:** 24

### 13. 2026-12-08 22:43

**Robert:**
> okay give me the rest of the testing instructions and the test users emails

**Claude:**
> Logins (all from your local dev database):
> 
> | Account | Email | Where |
> |---|---|---|
> | gm_user | gm@dnd.com | GM of both campaigns (password `password123`) |
> | testuser | test@test.com | Player in Yaara |
> | testuser3 | testuser3@dnd.com | Player in TestCampaing2 |
> | testuser4 | test4@test.com | Player in Yaara (optional) |
> 
> I don't know the players' passwords. If they don't work, I can reset them.
> 
> Tho-Ri Plateau is already shared with Yaara with every section on, and so is the Cang Shing pin. The map isn't shared yet. Do the steps in order; each one starts as gm@dnd.com on the Locations page.
> 
> **1. The Locations page is the plateau's page**
> - As the GM: the top of Locations should be Tho-Ri Plateau's full page (Maps & Pins, Info, Sharing), with the tree below it.
> - Clicking Tho-Ri Plateau in the tree should do nothing. Clicking Cang Shing in the tree should open its own page.
> - Pick an …

### 14. 2026-12-08 22:57

**Robert:**
> Things to note: 
> 
> 1: When first sharing a map the map toggle is off by default. Everything should be on. 
> 2: When the top level is not visible all children are hidden even though i have set them to be able to see. This is an issue. The natural progression of a campaign is to start small and go big. The players may only have a map of their town and not the whole world and they should still be able to see that. The top level of the hierarchy for the whole campaign we set, but the top level for the player's view should just be the upper most level of the hierarchy they have access to see.

**Claude:**
> I fixed both issues, and all 4095 frontend tests pass. It's frontend-only, so refresh the page.
> 
> **1. Sharing turns everything on.** When you add a campaign or player in "Share with…", the location's Name, every section and every "Map: …" chip start on. You switch off what they shouldn't know yet. Removing a campaign or player with the × still unshares their maps. I saved this rule to memory for the later tickets.
> 
> **2. A player's hierarchy starts at the highest place they can see.** The world's top level stays the GM's starting point. For a player, the starting point is now the highest location shared with them.
> - If Tho-Ri Plateau is hidden but Cang Shing is shared, testuser's Locations page opens on Cang Shing's full page, with its children in the tree below.
> - If two unrelated places are shared and neither one's parent is, both appear as separate trees and there's no page at the top. …

**Commands run:** 10

### 15. 2026-12-08 23:03

**Robert:**
> Yep seems to be working

**Claude:**
> T3 is done. I've marked it in the ticket as checked by you in the app on 2026-12-08. All 4095 frontend tests pass after the last fixes. The full backend run had one failing test, which I fixed and reran on its own; I haven't rerun the whole backend suite since.
> 
> Changes from this round of testing, all on `feature/world-grants-locations` and not committed:
> - **Maps are toggles on the location's share row.** They're no longer a separate share dialog.
> - **Sharing turns everything on:** adding a campaign or player turns on the location's sections and its maps.
> - **The Locations page opens on the top location's full page.** The top location no longer has a separate page of its own.
> - **A player's hierarchy starts at the highest place shared with them,** such as their town before the world.
> 
> Run `/ship-it` when you're ready to merge it. T4 (timeline eras and events) is next in the ticket.

**Commands run:** 2

### 16. 2026-12-08 23:04

**Robert:**
> /ship-it

**Claude:**
> The backend suite is still running; it takes about 15 minutes. I'll commit and merge once it reports.

**Commands run:** 10

### 17. 2026-12-08 23:19

**Robert:**
> <task-notification>
> <task-id>b1zbbjfv3</task-id>
> <tool-use-id>toolu_01H3kEQ5uKZy4DXaeQvr1ZnF</tool-use-id>
> <output-file>C:\Users\<user>\AppData\Local\Temp\claude\045254e682df5b07\27b8187f-160b-42c3-8c01-13f0c769725b\tasks\b1zbbjfv3.output</output-file>
> <status>completed</status>
> <summary>Background command "Run the full backend test suite" completed (exit code 0)</summary>
> </task-notification>

**Claude:**
> T3 is shipped. `main` is at **fd3c4c7** and pushed, and the feature branch is deleted.
> 
> **Checks**
> - Frontend: all 4095 tests pass, and the production build succeeds.
> - Backend: 1288 tests pass and the feat-coverage check passes. The backend restarted and is healthy.
> - Runtime check: you tested the flow in the running app yourself.
> 
> **Housekeeping**
> - I updated the security-review agent and the new-backend-module command, which still described only the old visibility flag.
> - I wrote the session log. It records the problems that came up: the backend wasn't restarted after the migration, the migrations shared everything with every campaign, the map share icon was hard to find, and the map preview was replaced soon after I built it.
> 
> Production is still on 9f2ceb9, so T1–T3 go out together when you run `/release`. T4 (timeline eras and events moving to grants) is next.

**Commands run:** 2

### 18. 2026-12-09 12:15

**Robert:**
> Okay we will do T4 in another session if you are all done here with this one

**Claude:**
> I'm all done here. T3 is merged to `main` (fd3c4c7) and pushed. The backend is restarted and healthy, and the session log is written.
> 
> The next session can start from a fresh branch off `main` and pick up T4 (timeline eras and events moving to grants) from `docs/tickets/world-vs-campaign.md`.
