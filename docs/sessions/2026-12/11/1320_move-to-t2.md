---
session_id: d6545797-d1c8-407b-9690-b075f076aeda
title: Players upload their legend portrait
date: 2026-12-11
started: 13:20
branch: feature/legend-portrait
area: campaign-tools
tags: [build, campaign-tools, player-editing, visibility, security, worldbuilding-demo, guard-test]
issues: [mechanism-extended]
summary: Player legends T2 — a can_edit player who sees Appearance uploads/removes the NPC portrait (require_upload)
turns: 2
stepped_in: false
last_uuid: 61dd4fc1-7d01-4b90-b257-cac8dc9bb921
---

# Players upload their legend portrait

## Summary

- Player legends T2 (`docs/tickets/player-legend-editing.md`), shipped from `feature/legend-portrait`.
- `visibility.require_upload(view, id, field)` is the one upload guard. `image_path` came out of `player_never_edits`, so it sits in `editable_fields` when Appearance is shared. `require_editable` now refuses any `file_fields` key on a normal save.
- NPC image upload and delete go through the guard and record a revision. The new file is saved before the old one is deleted. Theme music stays GM-only.
- NPCDetail: the portrait controls follow `canChangePortrait` (= not view-only and `image_path` editable). A player's save drops keys the form doesn't hold.
- Tests: `TestLeakNpcPortrait` (5), `TestPlayerPortrait` (4), 3 NPCDetail tests. Results: 4164/4164 frontend; the four related backend files 206 passed; build OK. Robert checked it in the app.

## Where Claude struggled / where Robert stepped in

- `mechanism-extended`: the visibility registry gained a file-field rule (`require_upload`; `file_fields` refused in `require_editable`).
- A security test assumed a PUT of `image_path` gives 403. `NPCUpdate` has no such field, so it is silently dropped (200). The test now asserts nothing is written. Check the schema before asserting a status.
- A PowerShell `Get-Content -Raw | Set-Content` edit re-encoded NPCDetail.test.jsx as cp1252 mojibake (em-dashes), which broke an unrelated test. Reversed in Python. Never round-trip a UTF-8 file through PowerShell 5.1 Get/Set-Content; use Python or the Edit tool.
- branchGuards.test.js timed out once under full-suite load; it passed alone and on the next full run.
- Robert stepped in only to QA it (and asked for the dev account emails).

## Decisions

- One generic `require_upload` instead of an NPC-only check: a future player upload is one call.
- File fields are writable by a player only through their upload route, never through the update payload.

## Open threads

- T3 is next: create or link a location from the legend's page (`locations.created_by_user_id` migration, grant copy, `location_npcs` link).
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
