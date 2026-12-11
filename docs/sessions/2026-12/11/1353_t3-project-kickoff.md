---
session_id: 0bd838fb-b647-445f-94c4-aafcfd8ee114
title: Player legends T3 shared create path
date: 2026-12-11
started: 13:53
branch: feature/player-legends-t3-decisions
area: campaign-tools
tags: [build, qa, campaign-tools, worlds, visibility, player-editing, starting-points, narrative-tab, migration, security, worldbuilding-demo]
issues: []
summary: One create path from a character or legend NPC (anchors.py + LinkedContentBlock); player delete blocked once others edit
turns: 8
stepped_in: true
last_uuid: 50d49000-d222-46df-afcf-bf4a8171d850
---

# Player legends T3 shared create path

<!-- Claude fills the sections below with /log. area is one of: character-system, campaign-tools, encyclopedia, backend, tooling -->

## Summary

- Built player legends T3 on `feature/player-legends-t3` (shipped via /ship-it this turn).
- Backend: `gm/worlds/anchors.py` (`ANCHORS` character/npc, `CREATABLE` location, `LinkSpec`) + `/api/anchors/…` routes; migration `d8f2b4c6e1a3` (`created_by_user_id` on npcs/locations/timeline_events/location_npcs, new `character_locations`); `update_location` via `require_editable` + revisions (GM saves too); delete by creator or GM; `can_edit`/`editable_fields`/`can_delete` on location responses; move copies location links.
- Frontend: `anchorService.js`, `LinkedContentBlock` (list, quick create, "Do you mean …?", link existing, unlink) on CharacterDetail (Backstory) and NPCDetail (Relationships); LocationDetail player Edit / Delete / History.
- Tests: `test_anchors.py` (matrix over starting point × type, 39), `TestLeakLocationEdit` (5), frontend block/service/page tests. Backend 1487 pass, frontend 4187 pass.
- Robert QA'd the full flow in the app: all as described. T3 shipped as `131550a`.
- Follow-up (Robert's rulings on the 4 build decisions): a player's delete is now blocked once the GM or another player changes the piece (`revisions.edited_by_others` + a GM map). Robert QA'd it in the app. Tests: `TestPlayerDeleteIsBlockedOnceSomeoneElseEdits`, `TestOwnerSeesNoGmOnlyText`.

## Where Claude struggled / where Robert stepped in

- Robert interrupted the start: another session had just shipped to `main`, so I had to re-pull and re-branch (the old `feature/shared-create-path` branch was gone). Fetching `main` first thing would have caught it.
- I ran `restart-backend.sh` while a full pytest run was going in the background. The script kills every python process, so the run died at 19% and cost a full ~18-minute rerun. Never restart the backend during a pytest run.
- Circular import: `locations/service.py` imported `revisions` by name. Fixed with a module import, the same way it already imports `vis`.
- Three new frontend tests failed the first time: the campaign scope is the string `'42'`, not a number, and NPCDetail's tabs aren't mocked, so the Relationships tab had to be opened first.
- QA confusion I caused: my instructions implied typing "mill" would show a "Do you mean …?" match. It correctly shows nothing when the only match is already linked. The QA script should have named a visible, unlinked location (Stormkeep) to type instead.

## Decisions

- A character's sharing is copied as its OWNER plus its grantees, so the owner sees what the GM made from their sheet (flagged to Robert for confirmation).
- `location_npcs.created_by_user_id`: on an NPC starting point a player unlinks only the links they made. On their own character they unlink any link.
- A character in an ended campaign is refused as a starting point, the same as a frozen one.
- Locations made by the GM through the existing create route also write a first revision.
- One generic router at `/api/anchors/{anchor}/{id}/{type}` rather than a route per page.
- Robert's rulings: (1) the owner sees GM-made pieces, never GM-only text; (2) on an NPC a player never removes the GM's or another player's link; (3) only active characters in active campaigns add to the world; (4) a player's delete is blocked once someone else edits it (GM save, another player's save, GM restore, GM map).

## Open threads

- Unanswered: should the character sheet get the NPC unlink rule too (a player cannot remove a link the GM made on their sheet)? It needs `created_by_user_id` on `character_locations` (and on `character_npcs` / `character_timeline_events` in T4/T5).
- T4 (timeline events) and T5 (NPCs, moving `create_character_npc` onto the path; NPC relationships need a `created_by_user_id` too) should each be a set of new rows: `CREATABLE`, a `LinkSpec` per `ANCHORS` row, a `LINKED_TYPES` row, and the test matrix entries. If either needs more than that, stop and re-grill.
- T6: a player's unplaced shared location is still a loose top-level entry, not under Unknown Locations.
- T1 in-app QA is still listed as pending in the ticket.

## Turn log

<!-- Appended automatically after every response by .claude/hooks/session-log.mjs. Do not edit. -->

### 1. 2026-12-11 13:53 ⚠ interrupted by Robert

**Robert:**
> Lets begin T3

**Claude:**
> Now the character side — how the sheet's NPC/event create works today, and the character models.

**Commands run:** 7

### 2. 2026-12-11 13:59

**Robert:**
> Just shipped something in another session so relook at main and pull down before you begin.

**Claude:**
> T3 is built on `feature/player-legends-t3`, which I branched fresh off the updated `main` (`4a1cf4c`, the T3–T6 re-plan). Nothing is committed; it's waiting for your in-app QA and `/ship-it`.
> 
> **Tests:** backend 1487 passed, 1 skipped; frontend 196 files, 4187 tests passed. `alembic check` shows the migration matches the models. The backend has been restarted with the migration applied and is healthy.
> 
> **What a player can do now**
> - **From their own sheet:** the Narrative › Backstory tab has a new Locations block. They can create a location with just a name and how it's linked ("Born here"), link one they can already see, or unlink one.
>   - While they type a name, it offers **"Do you mean …?"** matches from locations they can see, so they link rather than make a duplicate.
> - **From a legend NPC they can edit:** the same block sits on the NPC's Relationships tab.
> - **What they make** is s …

**Files edited:** `backend/migrations/versions/d8f2b4c6e1a3_anchored_player_content.py`, `backend/gm/worlds/visibility.py`, `backend/gm/worlds/anchors.py`, `backend/gm/campaigns/campaign_tools/locations/schemas.py`, `backend/tests/test_anchors.py`, `frontend/src/shared/components/LinkedContentBlock.jsx`, `frontend/src/shared/components/LinkedContentBlock.test.jsx`, `.claude/agents/security-reviewer.md` · **Commands run:** 73

### 3. 2026-12-11 15:21

**Robert:**
> give me the instructions for QA along with the users emails

**Claude:**
> Both servers are up: frontend on http://localhost:5173, backend on :8000.
> 
> ## Accounts (all in the **Yaara** world, campaign **Yaara**)
> 
> | Role | Email | Password |
> |---|---|---|
> | GM | `gm@dnd.com` | `password123` |
> | Player A (creates things) | `test@test.com` (testuser) | `password123` |
> | Player B (only watches) | `test4@test.com` (testuser4) | `password123` |
> 
> - testuser already has **Can edit** on the NPC **"Test NPC"**, so it works as their legend.
> - Neither player has a character yet. The campaign is in full mode, so testuser can make one in step 1.
> - `testuser3@dnd.com` is in no campaign any more, so I left them out.
> 
> ## 1. From the character sheet (testuser)
> 1. Create a character in Yaara.
> 2. Open it → **Narrative › Backstory**. A **Locations** block sits under Related NPCs.
> 3. Click **Create new**, enter name "Millhaven" and how it's linked "Born here", then create it. It shou …

**Commands run:** 4

### 4. 2026-12-11 15:35

**Robert:**
> Nothing comes up when typing mill. 
> 
> Besides that everything is as you said. Great job!

**Claude:**
> That's correct behaviour, not a bug; my instructions made it sound like something should appear.
> 
> "Do you mean …?" only offers locations you can see that are **not already linked** to this character. When you took the screenshot ("1 linked"), Millhaven was the only location with "mill" in its name, and it was already on the sheet, so there was nothing to offer. Old Mill didn't exist yet: you made it afterwards, and it went straight onto the sheet too.
> 
> To see the prompt, type a name that matches something visible but unlinked. testuser can see **Stormkeep** (made from the legend NPC), **Knap Na** and **Jam**. Knap Na is already on the sheet, so:
> 
> - On the character sheet, click **Create new** and type **"Storm"**. Stormkeep should be offered with **Link this one**. Clicking it links Stormkeep instead of creating a duplicate.
> - Typing **"Jam"** should offer Jam the same way.
> 
> Everything e …

**Commands run:** 1

### 5. 2026-12-11 15:37

**Robert:**
> /ship-it

**Claude:**
> T3 is shipped: `main` is now at **`131550a`**, pushed, and the feature branch is deleted.
> 
> - **Checks:** all frontend tests passed (4187), the production build succeeded, and the feat-coverage check passed. The backend suite passed earlier (1487 passed, 1 skipped), and `alembic check` found nothing missing.
> - **Live check:** the running backend serves the new routes and fields. On testuser's own sheet the location list shows no unlink control, because you froze that character in QA step 5.3. That's correct.
> - **Docs:** updated in the commit, plus the session log and a new `starting-points` tag.
> 
> Still open from the T3 report:
> 1. **Four build decisions** need your yes or no:
>    - Should the owner see what the GM makes from their sheet?
>    - On a legend NPC, should a player be able to unlink only the links they made?
>    - Should a character in an ended campaign be refused as a starting poi …

**Commands run:** 10

### 6. 2026-12-11 15:49

**Robert:**
> 1: As long as it is not hidden stuff that only the GM sees like GM Notes. 
> 2: Yes not link the GM made or other players have made. 
> 3: Yes. Only active characters in active campaigns should have the power to edit the world and add things. 
> 4: Lets block a delete once someone else (the GM or another player somehow) edits the location after player A made it.

**Claude:**
> Rulings 1–3 already match what's built. Ruling 4 needed a change: a player can no longer delete a location once anyone else has changed it. It's on a new branch, `feature/player-legends-t3-decisions`, uncommitted. The backend has been restarted and is healthy; the failed-restart notice was the old backend process being stopped by the new restart.
> 
> 1. **The owner sees GM-made pieces:** no change. GM notes are never shown to players, and a new test checks that on both the location and its history.
> 2. **Unlinking on an NPC:** no change. A player can't remove a link the GM or another player made.
>    - On their **own character sheet**, the owner can still remove any link, including ones you made. That's because the character's link table doesn't record who made each link. If you want the NPC rule there too, it's a small migration; say if you want it.
> 3. **Only active characters in active camp …

**Commands run:** 7

### 7. 2026-12-11 16:10

**Robert:**
> give me the tesuser email

**Claude:**
> testuser's email is **`test@test.com`** and the password is **`password123`**.
> 
> Use the GM account (`gm@dnd.com` / `password123`) for the GM side of the check.

### 8. 2026-12-11 16:15

**Robert:**
> Yep everything works. Once the GM edits it the test user cannot delete it.

**Claude:**
> Good, rule 4 works in the app. With the earlier checks, the backend tests that cover the change (73 plus 209) and the full frontend suite (4187) are green.
> 
> The change is still uncommitted on `feature/player-legends-t3-decisions`. Run `/ship-it` when you want it on `main`.
> 
> The one open question from before: should the character sheet get the same unlink rule as legend NPCs, so a player can't remove a location link you made on their sheet? It's a small migration if you want it.
