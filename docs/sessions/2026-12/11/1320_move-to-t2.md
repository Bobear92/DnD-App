---
session_id: d6545797-d1c8-407b-9690-b075f076aeda
title: Legend portrait upload, shared create path plan
date: 2026-12-11
started: 13:20
branch: main
area: campaign-tools
tags: [build, docs, campaign-tools, player-editing, visibility, security, worldbuilding-demo, guard-test]
issues: [mechanism-extended]
summary: Legends T2 shipped (player uploads legend portrait); T3–T6 re-grilled as ONE create path from sheet or legend
turns: 7
stepped_in: false
last_uuid: 8810f5b5-a0ba-43f7-aeaf-96d10a44045f
---

# Legend portrait upload, shared create path plan

## Summary

- Player legends T2 (`docs/tickets/player-legend-editing.md`), shipped from `feature/legend-portrait`.
- `visibility.require_upload(view, id, field)` is the one upload guard. `image_path` came out of `player_never_edits`, so it sits in `editable_fields` when Appearance is shared. `require_editable` now refuses any `file_fields` key on a normal save.
- NPC image upload and delete go through the guard and record a revision. The new file is saved before the old one is deleted. Theme music stays GM-only.
- NPCDetail: the portrait controls follow `canChangePortrait` (= not view-only and `image_path` editable). A player's save drops keys the form doesn't hold.
- Shipped as `df14b7e`.
- Robert widened the plan: players also create NPCs/locations/events from their own character sheet. `/grill` → GO: ONE `create_from_anchor` + `ANCHORS` table (starting points: character, npc) and one `LinkedContentBlock`; the sheet's two hand-copied create paths get moved onto it. Ticket T3–T6 rewritten; project memory updated.
- Tests: `TestLeakNpcPortrait` (5), `TestPlayerPortrait` (4), 3 NPCDetail tests. Results: 4164/4164 frontend; the four related backend files 206 passed; build OK. Robert checked it in the app.

## Where Claude struggled / where Robert stepped in

- `mechanism-extended`: the visibility registry gained a file-field rule (`require_upload`; `file_fields` refused in `require_editable`).
- A security test assumed a PUT of `image_path` gives 403. `NPCUpdate` has no such field, so it is silently dropped (200). The test now asserts nothing is written. Check the schema before asserting a status.
- A PowerShell `Get-Content -Raw | Set-Content` edit re-encoded NPCDetail.test.jsx as cp1252 mojibake (em-dashes), which broke an unrelated test. Reversed in Python. Never round-trip a UTF-8 file through PowerShell 5.1 Get/Set-Content; use Python or the Edit tool.
- branchGuards.test.js timed out once under full-suite load; it passed alone and on the next full run.
- Robert stepped in only to QA it (and asked for the dev account emails).

## Decisions

- (Robert, grill) New content copies the starting point's sharing once; the sheet's "share with campaign" checkbox goes.
- (Robert, grill) Quick create (name / title+date + link text), then edit on the piece's own page — no second create form.
- (Robert, grill) First slice: locations from both starting points. Prod has no player data, so no backfills.

- One generic `require_upload` instead of an NPC-only check: a future player upload is one call.
- File fields are writable by a player only through their upload route, never through the update payload.

## Open threads

- T3 is next (new session): the shared create path on locations from the sheet and the legend. Migration: `created_by_user_id` on npcs/locations/timeline_events + `character_locations`. See docs/tickets/player-legend-editing.md T3.
- T2 QA'd by Robert in the app 2026-12-11; T1's in-app QA still open in the ticket. T4–T6 remain.

## Turn log

<!-- Appended automatically after every response by .claude/hooks/session-log.mjs. Do not edit. -->

### 1. 2026-12-11 13:20

**Robert:**
> okay lets move to T2

**Claude:**
> T2 is built on `feature/legend-portrait` and not committed. A player who can edit their legend NPC can now upload, replace and remove its portrait, but only when the GM has shared the NPC's Appearance section with them. Theme music stays GM-only. You haven't checked it in the app yet.
> 
> **How it works**
> - **Backend:** I made the check reusable rather than writing it just for NPCs. There's now one upload guard in `visibility.py` (`require_upload`): the GM can always upload, and a player only when the portrait is among the fields they're allowed to edit. The edit check also now refuses any uploaded-file field sent through a normal save. The NPC image upload and delete routes use the new guard, and every portrait change is saved to the history with who made it.
> - **Frontend:** [NPCDetail.jsx](frontend/src/npcs/pages/NPCDetail.jsx) shows the portrait controls (click, drop, "Upload portrait", …

**Files edited:** `.claude/agents/security-reviewer.md` · **Commands run:** 36

### 2. 2026-12-11 13:37

**Robert:**
> give me the user emailos

**Claude:**
> These are the accounts in your local dev database:
> 
> | Username | Email | Role in campaign "Yaara" |
> |---|---|---|
> | gm_user | gm@dnd.com | GM |
> | testuser | test@test.com | player |
> | testuser4 | test4@test.com | player |
> | admin | admin@dnd.com | admin, not in the campaign |
> | zz_ammo_player | zz-ammo-player@dnd.com | not in the campaign |
> | testuser3 | testuser3@dnd.com | not in the campaign |
> 
> For the T2 check, log in as **gm@dnd.com** (password `password123`) and use **test@test.com** or **test4@test.com** as the player. The only password I know is the GM's; if you don't remember the player ones, I can reset one for you.

**Commands run:** 2

### 3. 2026-12-11 13:39

**Robert:**
> Yep works. 
> 
> Lets /ship-it

**Claude:**
> T2 is shipped: commit `df14b7e` is on `main` and pushed, and the feature branch is deleted. It is not on production; that only moves when you run `/release`.
> 
> **Checks before shipping:**
> - All 4164 frontend tests pass and the production build succeeds.
> - The backend files for NPCs, sharing, history and security pass (206 tests). I didn't run the full backend suite; CI runs it on this push.
> - The feat-coverage gate is OK.
> - You confirmed the portrait upload works in the app.
> 
> The ticket now marks T2 as done and checked by you. T1 is still marked as waiting for your in-app check, since I only saw T2 confirmed; tell me if you've already checked T1 and I'll tick it off. The session log is written and included in the commit.
> 
> Next is T3: creating or linking a location from the legend's page.

**Commands run:** 7

### 4. 2026-12-11 13:44

**Robert:**
> Wonderful. I have been thinking of another case we probably need to add. 
> 
> As of now the GM makes the NPC first then gives permission to a player to edit and from there they can make timeline events or locations. But the player should also be able to make these and new npcs from their own character sheet. As of now they can link all of these things to their character sheet, but they should also be able to make. 
> 
> What do you think?

**Claude:**
> I agree, and it's a smaller change than it sounds. **Part of this already exists**: the character sheet's "add NPC" and "add timeline event" buttons create real world content today (`create_character_npc` and `create_character_timeline_event` in [players/characters/service.py](backend/players/characters/service.py#L557)). The player who makes it can see it, and can optionally share it with their campaign. What's missing is everything T1–T4 is building:
> 
> - **They can't edit what they made.** The share they get doesn't include edit rights, so a player who creates "my old mentor" from their sheet can never fix a typo in it.
> - **No history.** Events created from the sheet don't record a revision. NPCs do.
> - **No era check.** An event can be dated in an era the player hasn't been shown.
> - **Only the GM can delete it.** There's no "created by" field, so we can't tell who the creator was.
> - **N …

**Commands run:** 4

### 5. 2026-12-11 13:45

**Robert:**
> No actual player data is in production so we dont need to worry. We can wipe everything. 
> 
> /grill this new flow

**Claude:**
> The grill came back **GO**, as one shared create path rather than six separate ones. I've rewritten T3–T6 in [docs/tickets/player-legend-editing.md](docs/tickets/player-legend-editing.md). The ticket change is on a new branch, `feature/shared-create-path`, and isn't committed; no code has changed yet.
> 
> **The plan:**
> - **One backend function, `create_from_anchor`, driven by a small table with one row per starting point** (your character, or a legend you can edit). Each row says who may create from it, how its sharing is read, and which link table each type uses. The function records who created the item, gives the creator edit rights, copies the starting point's sharing, checks the era for events, records the first history version and adds the link. The sheet's two existing create paths will be moved onto it.
> - **One frontend block, `LinkedContentBlock`**, with list, "Link existing", "Cre …

**Commands run:** 7

### 6. 2026-12-11 13:53

**Robert:**
> okay wonderful. We will start T3 in a new session

**Claude:**
> The re-planned ticket is on the `feature/shared-create-path` branch and isn't committed, since I only ship when you run `/ship-it`.
> 
> That branch is already named for T3's work, so the next session can carry on there rather than branching off `main` again. The plan is in [docs/tickets/player-legend-editing.md](docs/tickets/player-legend-editing.md) under T3, and my memory notes point to it.

### 7. 2026-12-11 13:55

**Robert:**
> okay lets /ship-it first then

**Claude:**
> The re-plan is shipped: commit `4a1cf4c` is on `main` and pushed. It holds the rewritten T3–T6 ticket and the session log, and the `feature/shared-create-path` branch is deleted.
> 
> All 4164 frontend tests passed beforehand. The change was docs only, so the in-app check and the feat-coverage gate didn't apply.
> 
> The next session starts T3 on a fresh branch off `main`.

**Commands run:** 3
