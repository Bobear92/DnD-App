---
session_id: 5191772e-aa63-40b7-9ce0-0ec9bbfcdc06
title: Players edit their legend NPCs, with history
date: 2026-12-10
started: 17:19
branch: main
area: campaign-tools
tags: [build, qa, campaign-tools, worlds, visibility, player-editing, rich-text, security, migration, worldbuilding-demo]
issues: []
summary: T1 player legends — can_edit grants, require_editable, revisions + History/restore; NPC backstory rich-text tab
turns: 7
stepped_in: true
last_uuid: c70a7bde-c541-47c6-a699-4b6db682afc3
---

# Players edit their legend NPCs, with history

<!-- Claude fills the sections below with /log. area is one of: character-system, campaign-tools, encyclopedia, backend, tooling -->

## Summary

- Built ticket T1 of `docs/tickets/player-legend-editing.md` (branch `feature/player-legend-editing`):
  - `content_grants.can_edit` (player piece grants only; 400 on campaign / section-only / non-editable type) and the
    `content_revisions` table (migration `c7e1a9d3f5b2`).
  - The registry (`visibility.py`) derives what a can-edit player may change (`player_piece_fields` + visible sections −
    `player_never_edits`). One guard, `require_editable`, drops values equal to the player's redacted view, so hidden
    sections are never blanked. It also checks that references (last known location) point only at visible content.
  - `gm/worlds/revisions.py`: record on NPC create/update (sheet-created NPCs too), baseline for pre-history rows,
    a redacted read for players, a GM-only restore (skips files, clears gone references). New routes on
    `/api/gm/worlds/{id}/revisions/...`.
  - Frontend: a "Can edit" chip in RevealControl, a player Edit button in NPCDetail limited to `editable_fields`, and a
    shared `RevisionHistory` panel on a History tab.
- Robert QA'd it in the app: all good.
- Follow-up from QA: the NPC backstory got its own Backstory tab with the session-notes rich text editor.
  `RichTextEditor` moved to `shared/components`, and `lib/richText.toRichHtml` opens old plain-text backstories as
  paragraphs.
- Tests: backend 1434 passed; frontend 4161 passed; feat gate OK; build OK; live curl of the grants/revisions
  endpoints.

## Where Claude struggled / where Robert stepped in

- QA instructions step 1.4 told Robert to check "the Campaign row" before the NPC was shared with any campaign —
  confusing; Robert asked what it meant. Write QA steps from the state the user will actually have on screen.
- Robert unticked Appearance for testuser but testuser could still see and edit it, because the Yaara campaign
  grant also shares it (union semantics). It's correct, but the QA steps should have predicted it.
- First full-backend run used `-n 0` (no xdist installed) and silently ran nothing; rerun cost ~17 min.
- Backstory tab: first test run crashed — `showBackstoryTab` was declared before `shows()` (TDZ); and the
  `noUnsanitizedHtml` guard hard-codes the editor's path, so moving the file broke it until updated.

## Decisions

- History is recorded on every save (GM too), including NPC create; a no-op save records nothing.
- Content from before history began gets a "Before history was kept" version on its first save, so the GM can always go back.
- A restore is itself a new version; uploaded files are never restored; a reference to a deleted row is cleared.
- History outlives deleted content for the GM (restore → 404); registered in `teardown.POLYMORPHIC_TABLES`.
- The History tab shows to the GM and to can-edit players. The API lets any player who can see the piece read it (per the ticket).
- Backstory = its own tab with `RichTextEditor`; images deferred (needs an NPC upload route + player permission).

## Open threads

- Robert to decide: limit history READ to can-edit players? Old versions can hold text the GM later removed (e.g.
  moved to gm_notes); the API currently serves it, redacted only by today's sections, to anyone who can see the piece.
- Tickets T2–T6 of `docs/tickets/player-legend-editing.md` (portrait upload next). Location / timeline_event entries in
  the registry are ready, but their services don't record revisions or accept player edits yet (T3/T4).
- Images in the NPC backstory editor — in `docs/backlog.md`.

## Turn log

<!-- Appended automatically after every response by .claude/hooks/session-log.mjs. Do not edit. -->

### 1. 2026-12-10 17:19

**Robert:**
> Lets start T1.

**Claude:**
> T1 is built and the frontend suite passes. The full backend suite is still running in the background. Once it finishes I'll restart the backend, which applies the new migration, and then give you the full summary.

**Files edited:** `backend/migrations/versions/c7e1a9d3f5b2_player_edit_grants_and_revisions.py`, `backend/gm/worlds/revisions.py`, `backend/tests/test_content_revisions.py`, `frontend/src/shared/components/RevisionHistory.jsx`, `.claude/agents/security-reviewer.md` · **Commands run:** 52

### 2. 2026-12-10 17:46

**Robert:**
> <task-notification>
> <task-id>bhrt1nk9e</task-id>
> <tool-use-id>toolu_01F52s1r1fG6Dni6wsWpgRw6</tool-use-id>
> <output-file>C:\Users\<user>\AppData\Local\Temp\claude\045254e682df5b07\5191772e-aa63-40b7-9ce0-0ec9bbfcdc06\tasks\bhrt1nk9e.output</output-file>
> <status>completed</status>
> <summary>Background command "Run full backend test suite" completed (exit code 0)</summary>
> </task-notification>

**Claude:**
> T1 is built and all tests pass, but you haven't checked it in the app yet. The GM can now tick **Can edit** for one player on a legend NPC. That player gets an **Edit** button that opens only the sections shared with them. Every save, by the GM or a player, is kept in a **History** tab where the GM can restore an older version.
> 
> **Tests:** the backend suite passes (1434 passed, 1 skipped), and so do all 4151 frontend tests. The backend has been restarted with the new migration applied, and `/health` responds.
> 
> I started a new branch, `feature/player-legend-editing`, for this. The uncommitted session-0 docs came along with it. Nothing is committed.
> 
> **How it behaves:**
> - **Turning it on:** the "Can edit" chip only appears on a player's row in the Sharing tab, and only when the NPC itself is shared with them. The server refuses it for a campaign or a section-only share. Unsharing the NPC f …

**Commands run:** 3

### 3. 2026-12-11 12:01

**Robert:**
> <task-notification>
> <task-id>blsi2n3qo</task-id>
> <tool-use-id>toolu_01RFWKjUVokxK7grnYmbWoWy</tool-use-id>
> <status>stopped</status>
> <summary>Background shell command didn't finish before the previous session ended</summary>
> <note>No completion record was found for it in the previous session. It may have been stopped (via the UI, Monitor timeout, or agent teardown — these leave no transcript marker), or it may have been running when the previous Claude Code process exited. Check the output file for partial results before assuming it completed.</note>
> </task-notification>

**Claude:**
> _(no text reply)_

### 4. 2026-12-11 12:01

**Robert:**
> okay start the front end and backend, give me the QA instructions, and give me the users emails

**Claude:**
> Both servers are up on the `feature/player-legend-editing` branch, and the database has the new migration applied.
> 
> - **Frontend:** http://localhost:5173
> - **Backend:** http://localhost:8000 (`/health` responds)
> 
> ## Users in the dev database
> 
> | Username | Email | Role in campaign "Yaara" |
> |---|---|---|
> | gm_user | gm@dnd.com | **GM** |
> | testuser | test@test.com | player |
> | testuser4 | test4@test.com | player |
> | testuser3 | testuser3@dnd.com | not in the campaign |
> | zz_ammo_player | zz-ammo-player@dnd.com | not in the campaign |
> | admin | admin@dnd.com | site admin, not in the campaign |
> 
> The GM's password is `password123`. I don't have the others on record; the test accounts usually use `password123` too.
> 
> ## QA instructions
> 
> Use two browsers, or one normal window and one private window. Log in as **gm_user** in one and **testuser** in the other.
> 
> **1. GM gives edit rights**
> 1. As g …

**Commands run:** 2

### 5. 2026-12-11 12:06

**Robert:**
> 1 and number 4 the campaign row. What are you talking about?

**Claude:**
> Sorry, step 1.4 assumed something that isn't on your screen yet.
> 
> The Sharing tab shows one row for each person or campaign the NPC is shared with. You've only shared it with **testuser**, so there's just that one row. A "Campaign" row only exists once you also share the NPC with the campaign itself.
> 
> What step 1.4 checks is that **you can't give a whole campaign edit rights**, only a single player. To test it:
> 
> 1. In **Share with…**, choose **Campaign: Yaara**. A second row appears for the campaign.
> 2. That campaign row should have the section chips but **no "Can edit" chip**. Only testuser's row has one.
> 
> This step is optional, and it changes something. Sharing with the campaign lets every player in Yaara, including testuser4, see the NPC. If you don't want that yet, remove the campaign row afterwards with the X, or skip the step. If you skip it, also skip the testuser4 check in step 4 …

### 6. 2026-12-11 12:14

**Robert:**
> Everything looks good. 
> 
> On a seperate note backstory is bigger than one section and should be its own tab and use the same editor that session notes use so the user has more ability to format it.

**Claude:**
> The NPC backstory now has its own **Backstory** tab, using the same editor as session notes. All 4161 frontend tests pass. I didn't change any backend code, and the running frontend has already reloaded, so you can refresh and look.
> 
> **What changed:**
> - **Where it lives:** the backstory left the Narrative card; Summary and Description stay there. It now has a Backstory tab next to Info.
> - **The editor:** bold, italic, underline, bulleted and numbered lists, quotes and links. The GM and a can-edit player get the editor. Everyone else sees the formatted text, read-only.
> - **When the tab shows:** for a player who can't edit, the tab only appears when the backstory is shared with them and isn't empty.
> - **Older backstories:** existing plain-text backstories, like the ones you just typed, open as paragraphs with their line breaks kept. Simply opening one doesn't count as an edit, so Save won' …

**Commands run:** 21

### 7. 2026-12-11 12:38

**Robert:**
> everything looks good. /ship-it

**Claude:**
> Shipped: player legend editing (ticket T1) and the Backstory tab are on `main` and pushed, at commit **`162a80d`**. The feature branch is deleted. Production is untouched; it only moves when you run `/release`.
> 
> **Checks before shipping:**
> - **Tests:** all 4161 frontend tests pass. The backend suite passed (1434 passed, 1 skipped) after T1, and no backend code changed afterwards.
> - **Gates:** the feat-coverage check is OK, and the production frontend build succeeds.
> - **Running app:** besides your QA, I called the live NPC, grants and history endpoints. They return the new edit-rights fields and Test NPC's 7 saved versions.
> - **Docs:** updated, and the session log is written. I added two session-log tags, `player-editing` and `rich-text`.
> 
> **Still open:**
> - **Your decision:** should only players who can edit an NPC be able to read its history? Right now the server serves it to any player …

**Commands run:** 8
