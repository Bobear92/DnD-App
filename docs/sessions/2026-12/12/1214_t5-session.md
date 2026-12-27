---
session_id: c95b160d-a214-4815-a4e9-21fe158009d5
title: Player legends T5 — NPCs on the shared path
date: 2026-12-12
started: 12:14
branch: main
area: campaign-tools
tags: [build, qa, campaign-tools, worlds, starting-points, player-editing, visibility, migration, user-rule, guard-test, worldbuilding-demo]
issues: [presentation, mechanism-extended]
summary: NPCs join the one create path from a sheet or legend; relationships go both ways; Do-you-mean names linked matches
turns: 10
stepped_in: true
last_uuid: b0fd47f5-9f22-41fd-b7b8-21aba0d046b6
---

# Player legends T5 — NPCs on the shared path

<!-- Claude fills the sections below with /log. area is one of: character-system, campaign-tools, encyclopedia, backend, tooling -->

## Summary

- NPCs onboarded onto `gm/worlds/anchors.py`: `CREATABLE["npc"]` (name-only quick create; `prepare` fills race ""; summary
  race · occupation, redacted) + `LinkSpec`s on `character_npcs` and `npc_relationships` (label = `relationship_type`).
- Migration a5c9e3b7d1f4: `created_by_user_id` on `character_npcs` / `npc_relationships`.
- Removed (not wrapped): the sheet's `/api/characters/{id}/npcs` routes and the NPC `/relationships` routes; the sheet's
  inline NPC form + "share with campaign" box and NPCDetail's add-relationship dialog → the block.
- NPC delete by its creator until someone else edits it (`can_delete`, player Delete on NPCDetail).
- Character move copies link tables from the `ANCHORS["character"]` registry (was three hand-copied loops).
- Generic anchors.py additions: NOT NULL link text gets "", bounded text 400, no self-link 400, `LinkSpec.symmetric`.
- QA fixes: relationships list on both NPCs; "Do you mean …?" names an already-linked match ("Already linked").
- Tests: full backend 1568 passed / frontend 4186 passed; anchors matrix gained npc × both.
- Shipped ba91c2d. Re-QA'd 2026-12-15 on `feature/t5-qa` (Already-linked match, both-ways relationship, GM unlink from the far side): all good, docs-only ship.

## Where Claude struggled / where Robert stepped in

- **Robert overruled the ticket default** on QA: "a relationship goes both ways" — B's page must list A → B. I had kept
  "B's page does not list it" from the ticket without asking; it was the ticket's own open question. Built as
  `LinkSpec.symmetric` (`mechanism-extended`). Should have put the question to Robert before building.
- **"Do you mean …?" read as broken a second time** (T3 had the same QA confusion): hiding an already-linked match
  makes the check look dead and allows a duplicate (`presentation`). T3's session explained it away instead of fixing
  the UX — a repeated QA confusion is a design bug, not a script bug. Fixed: the match is named "Already linked".
- Minor self-inflicted churn: removed `_readable_npc_view` along with the relationship routes though the
  player-relationship routes still used it; a stale `.test` was pinning the old hide-it behaviour.

## Decisions

- NPC relationships are symmetric (Robert, 2026-12-12): listed from both ends, removable from either end by its manager under the same rules, B → A while A → B exists = 409.
- The block's "how it is linked" for NPC↔NPC is `relationship_type`; the old free-text `description` is no longer shown (column kept, contract later).
- Old routes deleted rather than wrapped (as T4): the block is the one path.
- The sheet's NPC list lost its portrait thumbnails (the block shows name, summary, label) — accepted.

## Open threads

- T6 (last ticket): unplaced shared locations under Unknown Locations for players — `docs/tickets/player-legend-editing.md`.
- Contract later: drop `npc_relationships.description` (unused since T5).
- T1/T3/T4 in-app QA still marked pending in the ticket.

## Turn log

<!-- Appended automatically after every response by .claude/hooks/session-log.mjs. Do not edit. -->

### 1. 2026-12-12 12:14

**Robert:**
> Lets begin T5

**Claude:**
> T5 is built and its docs are updated, but I don't have the final test results yet. The full backend and frontend suites are still running in the background. The backend restart, which also applies the new migration to your dev database, has to wait until pytest finishes. Everything is uncommitted on `feature/player-legends-t5`.
> 
> **What changed**
> - **One way to create and link NPCs.** NPCs now go through the same create/link path as locations and events, from a character sheet or from a legend NPC.
>   - From a sheet, the player gives just a name ("my old mentor") and fills in the rest on the NPC's page. The new NPC is shared with whoever can see the character, and the player can edit it.
>   - From a legend, linking another NPC records a relationship ("rival"). It gives no edit rights, and an NPC can't be linked to itself.
> - **New migration** `a5c9e3b7d1f4` records who made each NPC link, so …

**Files edited:** `backend/migrations/versions/a5c9e3b7d1f4_npc_link_creators.py`, `backend/players/characters/models.py`, `backend/gm/campaigns/campaign_tools/npcs/models.py`, `backend/gm/campaigns/campaign_tools/npcs/service.py` · **Commands run:** 87

### 2. 2026-12-12 12:36

**Robert:**
> <task-notification>
> <task-id>bhr1u6by4</task-id>
> <tool-use-id>toolu_01Q85XDyA7bPWLNzsN8mdvwB</tool-use-id>
> <output-file>C:\Users\<user>\AppData\Local\Temp\claude\045254e682df5b07\c95b160d-a214-4815-a4e9-21fe158009d5\tasks\bhr1u6by4.output</output-file>
> <status>completed</status>
> <summary>Background command "Run the full frontend test suite" completed (exit code 0)</summary>
> </task-notification>

**Claude:**
> _(no text reply)_

### 3. 2026-12-12 12:36

**Robert:**
> <task-notification>
> <task-id>bdllj124z</task-id>
> <tool-use-id>toolu_01Kc5CL7N7ZwjWQ5T6353DxX</tool-use-id>
> <output-file>C:\Users\<user>\AppData\Local\Temp\claude\045254e682df5b07\c95b160d-a214-4815-a4e9-21fe158009d5\tasks\bdllj124z.output</output-file>
> <status>completed</status>
> <summary>Background command "Wait for frontend suite result" completed (exit code 0)</summary>
> </task-notification>

**Claude:**
> The full frontend suite passed: 4,185 tests in 196 files. The backend pytest run is still going. When it finishes I'll restart the backend, which applies the new migration to your dev database, and report the result.

**Commands run:** 1

### 4. 2026-12-12 12:53

**Robert:**
> <task-notification>
> <task-id>bfvpxhobh</task-id>
> <tool-use-id>toolu_01BZp2maGAaVEt3LfWjsJkmK</tool-use-id>
> <output-file>C:\Users\<user>\AppData\Local\Temp\claude\045254e682df5b07\c95b160d-a214-4815-a4e9-21fe158009d5\tasks\bfvpxhobh.output</output-file>
> <status>completed</status>
> <summary>Background command "Run full backend test suite" completed (exit code 0)</summary>
> </task-notification>

**Claude:**
> T5 is finished and every test passes. The backend has been restarted and your dev database now has the new migration.
> 
> - **Frontend:** all 4,185 tests pass.
> - **Backend:** 1,568 tests pass, 1 skipped.
> - **Backend server:** restarted and responding normally; the dev database is on migration `a5c9e3b7d1f4`.
> 
> It's ready for your in-app check:
> - On a character sheet, the Narrative › Backstory sub-tab now has a Related NPCs block: create "my old mentor" with just a name, then fill it in on the NPC's page.
> - On a legend NPC, the Relationships tab now has NPC and location blocks: link "my rival" to another legend.
> 
> Everything is still uncommitted on `feature/player-legends-t5`, waiting for `/ship-it`.

**Commands run:** 2

### 5. 2026-12-12 12:55

**Robert:**
> give me instructions for QA and test users emails

**Claude:**
> Everything happens in the **Yaara** campaign on the dev servers. These accounts are already set up for it:
> 
> | Role | Email | Password | What they have |
> |---|---|---|---|
> | GM | `gm@dnd.com` | `password123` | GM of Yaara |
> | Player 1 | `test@test.com` | `password123` | owns **TestUser Character**, can edit the legend **Test NPC** |
> | Player 2 | `test4@test.com` | `password123` | a second player in Yaara, used to check what others see |
> 
> (`testuser3@dnd.com` no longer belongs to any campaign, so skip it.)
> 
> **Setup (GM):** share **TestUser Character** with the Yaara campaign, so you can check that new NPCs copy its sharing. Share **Test NPC** with the campaign too, for step 3.
> 
> ### 1. From the sheet (Player 1)
> 1. Open TestUser Character → Narrative → Backstory. Under **Related NPCs**, the old form with its "Share with the whole campaign" box is gone; you should see the block with **Link ex …

**Commands run:** 1

### 6. 2026-12-12 13:06

**Robert:**
> Like before 1.4 doesnt work. 
> For 3.3 Why dont i see the relationship on Prince Thep. A relationship goes both ways. 
> 
> Besides that everything looks good.

**Claude:**
> I fixed both findings. The backend is restarted, and all frontend tests and the affected backend test files pass.
> 
> **1.4 "Do you mean …?"** The check was working, but it hid any match already linked to this sheet. Because Old Mira was already on the sheet, typing "Old Mir" showed nothing and you could create a second Old Mira. This is the same confusion we hit in T3, so I changed how it behaves rather than the QA script. Now the box lists that NPC with **"Already linked"** and nothing to click. Matches you can see that aren't linked yet still get **Link this one**. This applies to locations and events too.
> 
> **3.3 Relationships go both ways.** Prince Thep's Relationships tab now lists Test NPC with the same "Rival" label. The rules on both pages:
> - Either side can be the one to remove it. The GM always can; a player can only remove a link they made themselves, so the player who edits Prin …

**Commands run:** 13

### 7. 2026-12-12 13:38

**Robert:**
> okay looks good lets /ship-it

**Claude:**
> T5 is shipped: `main` is at **ba91c2d** and pushed, and the feature branch is deleted. Production is untouched until you run `/release`.
> 
> Before committing I re-checked everything:
> - **Tests:** the full frontend suite passes (4,186). The full backend run (1,568 passed, 1 skipped) finished before the two QA fixes. After them I re-ran the backend test files those fixes touch, and they all pass.
> - **Feat coverage check:** passes.
> - **Frontend build:** succeeds.
> - **Running app:** on the live backend, Prince Thep's relationships list Test NPC as "Rival", and testuser has no X on it.
> 
> The session log is in `docs/sessions/2026-12/12/1214_t5-session.md`. It records the two corrections you made: you overruled the ticket's "B's page doesn't list it" default, and "Do you mean …?" was the same QA confusion as in T3, so I changed what the box shows instead of explaining it again.
> 
> What's left on the …

**Commands run:** 10

### 8. 2026-12-15 12:39

**Robert:**
> okay i was away. Run the front end and back end and give me the instructions for QA along with the test users emails

**Claude:**
> Both servers are up:
> - **Frontend:** http://localhost:5173
> - **Backend:** http://localhost:8000 (health check OK)
> 
> I branched `feature/t5-qa` off the latest `main` in case this pass turns up fixes.
> 
> **Test users** (all in the **Yaara** campaign):
> 
> | Role | Email | Password | What they have |
> |---|---|---|---|
> | GM | `gm@dnd.com` | `password123` | GM of Yaara |
> | Player 1 | `test@test.com` | `password123` | owns **TestUser Character**, can edit the legend **Test NPC** |
> | Player 2 | `test4@test.com` | `password123` | second player, used to check what others see |
> 
> Your data from last time is still there: Old Mira is on TestUser Character's sheet (linked as "Mentor"), and Test NPC → Prince Thep is linked as "Rival".
> 
> ### 1. The two QA fixes
> 1. **"Do you mean …?"** (Player 1): open TestUser Character → Narrative → Backstory → Related NPCs → **Create new**, and type "Old Mir". The box should …

**Commands run:** 3

### 9. 2026-12-15 12:47

**Robert:**
> everything looks good. If we are ready lets /ship-it

**Claude:**
> Shipped: `main` is at **e492933** and pushed, and the QA branch is deleted.
> 
> Your QA pass needed no code changes, so this commit only updates docs:
> - The ticket now marks T5 as QA'd on 2026-12-15.
> - The session log records the re-check.
> 
> I didn't re-run the tests or check the running app for this one; the suites passed on the same code when T5 shipped at ba91c2d.
> 
> Production is untouched until you run `/release`. Next is **T6**, the last ticket: a player sees an unplaced shared location under Unknown Locations. In-app QA for T1, T3 and T4 is still marked pending in the ticket.

**Commands run:** 2

### 10. 2026-12-15 12:49

**Robert:**
> we will do T6 in a new session then bring everything to the release branch

**Claude:**
> Noted in my saved notes for this project: **T6 next, in a new session, then `/release` everything to production.**
> 
> Where things stand:
> - `main` is at **e492933** and pushed, and the working tree is clean. T1–T5 are on `main` and T5 is QA'd. In-app QA for T1, T3 and T4 is still marked pending.
> - To start T6, ask to "begin T6". It's in [docs/tickets/player-legend-editing.md](docs/tickets/player-legend-editing.md): a player sees an unplaced shared location under Unknown Locations until the GM places it.
> - **Release:** production is still on v0.6.0 from 2026-12-10, so `/release` will carry all of T1–T6, including these migrations:
>   - T3's player-legend migrations
>   - the location link creators (`e3a7c9d1f5b8`)
>   - the event link creators (`f4b8d2a6c9e1`)
>   - the NPC link creators (`a5c9e3b7d1f4`)
>   
>   All are additive only. `/release` checks the data and asks for your yes before anything i …

**Commands run:** 2
