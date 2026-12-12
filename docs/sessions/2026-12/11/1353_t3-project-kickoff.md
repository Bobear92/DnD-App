---
session_id: 0bd838fb-b647-445f-94c4-aafcfd8ee114
title: Player legends T3 shared create path
date: 2026-12-11
started: 13:53
branch: main
area: campaign-tools
tags: [build, qa, campaign-tools, worlds, visibility, player-editing, starting-points, narrative-tab, migration, security, worldbuilding-demo]
issues: []
summary: One create path from a character or legend NPC; player delete/unlink only of their untouched pieces
turns: 14
stepped_in: true
last_uuid: f37a2a96-625d-4515-9ba2-0573a7ec1034
---

# Player legends T3 shared create path

<!-- Claude fills the sections below with /log. area is one of: character-system, campaign-tools, encyclopedia, backend, tooling -->

## Summary

- Built player legends T3 on `feature/player-legends-t3` (shipped via /ship-it this turn).
- Backend: `gm/worlds/anchors.py` (`ANCHORS` character/npc, `CREATABLE` location, `LinkSpec`) + `/api/anchors/…` routes; migration `d8f2b4c6e1a3` (`created_by_user_id` on npcs/locations/timeline_events/location_npcs, new `character_locations`); `update_location` via `require_editable` + revisions (GM saves too); delete by creator or GM; `can_edit`/`editable_fields`/`can_delete` on location responses; move copies location links.
- Frontend: `anchorService.js`, `LinkedContentBlock` (list, quick create, "Do you mean …?", link existing, unlink) on CharacterDetail (Backstory) and NPCDetail (Relationships); LocationDetail player Edit / Delete / History.
- Tests: `test_anchors.py` (matrix over starting point × type, 39), `TestLeakLocationEdit` (5), frontend block/service/page tests. Backend 1487 pass, frontend 4187 pass.
- Robert QA'd the full flow in the app: all as described. T3 shipped as `131550a`.
- Follow-up (Robert's rulings on the 4 build decisions): a player's delete is now blocked once the GM or another player changes the piece (`revisions.edited_by_others` + a GM map). Robert QA'd it in the app. Tests: `TestPlayerDeleteIsBlockedOnceSomeoneElseEdits`, `TestOwnerSeesNoGmOnlyText`. Shipped as `155a5d2`.
- Unlink rule (Robert chose option 3): the GM's unlink keeps the piece; a player's X shows only on their own link to a piece purely theirs and DELETES it (confirm first); every other link stays. `character_locations.created_by_user_id` (migration `e3a7c9d1f5b8`); registry test requires a creator column on every link table. Robert QA'd it.

## Where Claude struggled / where Robert stepped in

- Robert interrupted the start: another session had just shipped to `main`, so I had to re-pull and re-branch (the old `feature/shared-create-path` branch was gone). Fetching `main` first thing would have caught it.
- I ran `restart-backend.sh` while a full pytest run was going in the background. The script kills every python process, so the run died at 19% and cost a full ~18-minute rerun. Never restart the backend during a pytest run.
- Circular import: `locations/service.py` imported `revisions` by name. Fixed with a module import, the same way it already imports `vis`.
- Three new frontend tests failed the first time: the campaign scope is the string `'42'`, not a number, and NPCDetail's tabs aren't mocked, so the Relationships tab had to be opened first.
- Robert's answer to the unlink question mixed up removing a link with deleting the location; I laid out three readings and asked instead of guessing (he chose 3). My first explanation of that question should have been clearer about link vs location.
- QA confusion I caused: my instructions implied typing "mill" would show a "Do you mean …?" match. It correctly shows nothing when the only match is already linked. The QA script should have named a visible, unlinked location (Stormkeep) to type instead.

## Decisions

- A character's sharing is copied as its OWNER plus its grantees, so the owner sees what the GM made from their sheet (flagged to Robert for confirmation).
- `location_npcs.created_by_user_id`: on an NPC starting point a player unlinks only the links they made. On their own character they unlink any link.
- A character in an ended campaign is refused as a starting point, the same as a frozen one.
- Locations made by the GM through the existing create route also write a first revision.
- One generic router at `/api/anchors/{anchor}/{id}/{type}` rather than a route per page.
- Unlink, option 3 (Robert): a player removes only their own link to a piece purely theirs, and that deletes it; the GM's unlink keeps the piece.
- Robert's rulings: (1) the owner sees GM-made pieces, never GM-only text; (2) on an NPC a player never removes the GM's or another player's link; (3) only active characters in active campaigns add to the world; (4) a player's delete is blocked once someone else edits it (GM save, another player's save, GM restore, GM map).

## Open threads

- T4/T5: `character_timeline_events`, `character_npcs`, `timeline_event_npcs` and `npc_relationships` need `created_by_user_id` (the registry test fails a LinkSpec without one), plus a `player_delete_refusal` and a `delete` on each `CREATABLE` row.
- Dev data: testuser's 3 older sheet links have no recorded maker, so only the GM can remove them.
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

### 9. 2026-12-11 16:16

**Robert:**
> /ship-it

**Claude:**
> The delete rule is on `main` at **`155a5d2`**, pushed. The feature branch is deleted.
> 
> - **Tests:** the full frontend suite (4187) passed after the last code change. The backend tests covering this change passed (73 in the starting-point and leak-test files, 209 in the location, history, sharing and world files). I didn't rerun the whole backend suite after this follow-up.
> - **Feat-coverage check:** OK.
> - **In the app:** you confirmed it — once the GM edits a location, testuser can no longer delete it.
> - **Docs:** the session log, the ticket, the visibility system doc and the API reference record your four rulings.
> 
> **Still open:** whether a player should be blocked from removing a link you made on their own character sheet, the way they already are on a legend NPC. It's in the session log and ticket notes. The T4 and T5 tables need the same change, so it's cheapest to decide before T4.

**Commands run:** 2

### 10. 2026-12-11 16:19

**Robert:**
> What is the item still open? Explain it to me.

**Claude:**
> It's about who can remove a link from a player's own character sheet.
> 
> **What a link is.** A link connects a location to a character or an NPC, with a note like "Born here." Removing it doesn't delete the location; the location just stops being listed on that sheet or NPC.
> 
> **On a legend NPC it's settled.** You ruled that a player can remove only the links they made themselves. If you linked "Stormkeep — fought here" to testuser's legend, testuser can't remove it. The app knows who made each NPC link because it records that.
> 
> **On a character sheet it works differently.** Today the owner can remove any location link on their own sheet, including one you added. Say you, as GM, link "The Cult's Temple — was imprisoned here" to testuser's character. testuser could remove that link from their sheet. The location itself would still exist, but the connection you made would be gone.
> 
> The app ca …

### 11. 2026-12-11 16:21

**Robert:**
> Delete the location of a link only if the only one who has edited it is the player who make the location and link in the first place. If it was made by someone else or after made also edited by someone else then no dont delete it.

**Claude:**
> That rule is already in place for deleting the location itself, as of the last ship (`155a5d2`):
> 
> - A player can delete a location only if they made it and nobody else has changed it since.
> - If you made it, or you or another player edited it after they made it, they can't delete it. Only you can.
> 
> The open question is about the **link**, not the location. Removing a link never deletes anything; it only takes the location off that sheet. So I'm not sure which of these you mean:
> 
> 1. **When a player removes a link, delete the location too if it's purely theirs.** If they made it and nobody else touched it, removing it from their sheet deletes it entirely. Otherwise only the link goes and the location stays.
> 2. **Apply the same test to removing links.** A player can remove a link from their sheet only if they made that link and the location is purely theirs. A link you made, or a location s …

### 12. 2026-12-11 16:24

**Robert:**
> 3

**Claude:**
> Option 3 is built on `feature/unlink-deletes-own`, uncommitted.
> 
> **How removing a link works now** (the same on the character sheet and on a legend NPC):
> - **You (GM):** the X removes the link, and the location stays.
> - **A player, on their own link to a location only they have worked on:** the X asks "Delete …? Only you have worked on it…" and then **deletes the location**. Their own edits don't count against it.
> - **A player, on any other link:** no X, and a direct request is refused with "This link stays…". That covers a link you made, a link to someone else's location, and a link to a location someone else has edited since.
> 
> **What changed to support it:**
> - The sheet's location links now record who made them (migration `e3a7c9d1f5b8`). It's applied to the dev database, and the backend has been restarted and is healthy.
> - A registry test now fails any future link table that doesn't r …

**Files edited:** `backend/migrations/versions/e3a7c9d1f5b8_character_location_link_creator.py` · **Commands run:** 10

### 13. 2026-12-11 16:48

**Robert:**
> Yep everything works. 
> /ship-it

**Claude:**
> The unlink rule is shipped: `main` is at **`483afd6`**, pushed, and the feature branch is deleted.
> 
> - **Tests:** the full frontend suite passed (4188), and the affected backend test files passed (327). I didn't rerun the whole backend suite for this change.
> - **Feat-coverage check:** passed.
> - **Database:** `alembic check` shows the migration matches the models.
> - **In the app:** you confirmed the new rule works.
> - **Docs:** the session log, the ticket and the reference docs record your option-3 rule.
> 
> Player legends now stand at 3 of 6, with T4 (timeline events) next. Per the ticket notes, T4 adds a third content type to the shared create path. It also has to give the sheet's event links a "made by" column and give events the same delete rule; the registry test fails until it does.

**Commands run:** 2

### 14. 2026-12-11 16:50

**Robert:**
> okay we will do this in a new session

**Claude:**
> Sounds good. Everything from this session is on `main` at `483afd6`, and the ticket says where T4 starts.
> 
> In the new session, start with "let's begin T4" and it will pick up from `docs/tickets/player-legend-editing.md`.
