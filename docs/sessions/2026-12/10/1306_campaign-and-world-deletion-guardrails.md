---
session_id: fe70f1bf-bd63-48e0-adda-0fcb005a3e3b
title: Campaign and world deletion guardrails
date: 2026-12-10
started: 13:06
branch: main
area: campaign-tools
tags: [build, qa, bugfix, worlds, visibility, campaign-settings, migration, data-safety, guard-test, user-rule, security]
issues: []
summary: Delete campaigns/worlds by typing the name; teardown leaves zero orphaned rows or files, guarded by row-count tests
turns: 11
stepped_in: true
last_uuid: a638a992-8745-4ed2-bfed-8b246ff98695
---

# Campaign and world deletion guardrails

<!-- Claude fills the sections below with /log. area is one of: character-system, campaign-tools, encyclopedia, backend, tooling -->

## Summary

- Campaign delete (Settings › Danger zone) and world delete (world card) behind a shared `TypeNameToConfirmDialog`: type the exact name (checked server-side too), dry-run counts shown; a world can be deleted only once it has no campaigns.
- `gm/campaigns/teardown.py` is the single teardown: characters (only that campaign's version), members, grants, location links, homebrew, upload files (after commit). Moved copies get their shared portrait/music re-homed first.
- `shared/ownership.py CampaignOwned`: homebrew `owner_id` on 13 tables is now a real FK → campaigns ON DELETE CASCADE (migration `2d13cfb80752`, which also purges existing unreachable leftovers).
- location_links `'item'` split into exact table names and validated (`locations/links.py`, ORM `before_delete` listener).
- Bugs fixed: campaign delete 500'd with any character; character/session/NPC deletes leaked files.
- `tests/test_teardown.py` (35): schema orphan guard + whole-DB row-count and file diff for campaign and world deletes. Robert QA'd by deleting all test campaigns/worlds.

## Where Claude struggled / where Robert stepped in

- Robert pushed the world-membership question (a player shared into a world before any campaign exists); we talked it through and he chose the general rule (direct grants go once a player is in no campaign of the world) over building world membership — no code rework.
- Proposed typing "DELETE"; Robert's original idea, but type-the-name was adopted on recommendation.
- Several test fixes found by the full suite, not by grep: existing tests calling DELETE without `confirm_name` (test_campaign_invites used a variable URL the grep missed); a security test linked a nonexistent loot table id; preview `player_grants` first counted section rows.
- A circular import (campaigns/service → visibility → npcs service) needed a local import.

## Decisions

- Confirm by typing the exact name, enforced by the server too.
- World delete requires zero campaigns first.
- Campaign delete deletes only its own character versions; moved copies/originals elsewhere survive (why versions exist).
- A player's direct grants in a world go once they belong to no campaign of it — on campaign delete AND player removal (user-rule).
- Keep `characters.campaign_id`, `campaign_members.campaign_id`, `campaigns.world_id` RESTRICT on purpose so a forgotten step fails loudly.
- ORM listener for location links instead of editing 8 services (duplication tripwire).
- World membership without a campaign declined for now (Session 0 = make a campaign); logged in backlog.

## Open threads

- Next release: migration `2d13cfb80752` deletes unreachable leftovers in production (orphaned homebrew, `'item'`/dangling location links, dangling grants, departed players' grants) — prod data is test-only, but mention it in release notes.
- Security-reviewer agent was offered but not run before ship.
- World membership (player in a world with no campaign) — backlog.

_None recorded._

## Turn log

<!-- Appended automatically after every response by .claude/hooks/session-log.mjs. Do not edit. -->

### 1. 2026-12-10 13:06

**Robert:**
> Okay on the other session we are pushing the T1-T7 work to production. 
> 
> I want us here to make a new feature off of main for deleting campaigns and worlds. My idea is to delete a campaign we need to have some guard rails so the user doesnt accidentally do it. Like the having to type "DELETE" to confirm. To delete a world i think we should have to require the user to delete all campaigns in the world first then have the same "DELETE" confirmation to delete the world. 
> 
> What do you think?

**Claude:**
> I like the plan. "Delete the campaigns first" is the right rule for worlds, and the database already partly enforces it: `campaigns.world_id` has no cascade, so a world that still has campaigns can't be deleted anyway. A few things I'd change or add:
> 
> **1. Type the campaign's or world's name instead of "DELETE".** GitHub and Vercel do it this way, and it's a stronger guard. Typing "DELETE" becomes a habit. Typing "Curse of the Ashen Crown" makes you read *which* thing you're about to destroy, which matters for a GM with several campaigns that look alike. The server should check the name too, not just the dialog.
> 
> **2. Deleting a campaign also destroys your players' characters.** That's the biggest consequence, and it isn't the GM's own data. Characters belong to one campaign. Right now their foreign key has no cascade, so a plain delete would just fail with an error. We have to decide wh …

### 2. 2026-12-10 13:09

**Robert:**
> I agree with 1 and 2. For 3 lets figure out a plan to make sure all data from a campaign or world is deleted when a delete happens. I don't want our database to have orphaned data. 
> 
> How do you think we go about that. We can plan here first and do stuff like the grill command before we make a feature and work if we need to wait on the other session to finish.

**Claude:**
> ## Most of this already exists, and it has gaps
> 
> Delete is already built on the backend: `DELETE /api/gm/campaigns/{id}` and `DELETE /api/gm/worlds/{id}`, with tests. The frontend services have `deleteCampaign` and `deleteWorld`, but no page calls them. The world delete already refuses while campaigns remain. So the work is fixing the cleanup gaps and adding the UI, not starting from scratch.
> 
> **What the campaign delete cleans up today:** members, invites, grants of its session notes, and grants made to the campaign. The database then cascades session notes and their 4 linking tables, encounters and combatants.
> 
> **What the campaign delete misses:**
> 
> | Gap | What happens today |
> |---|---|
> | **Characters** | `characters.campaign_id` has no cascade, so deleting **any campaign with a character fails with an error**. The delete has never worked on a real campaign. |
> | Grants on those characte …

**Commands run:** 8

### 3. 2026-12-10 13:14

**Robert:**
> Decisions: 
> 
> 1: Yes delete characters. That is why it is important to have versions of a character when they move from campaigns. So that if one is deleted the older or newer version is still present in the non deleted campaign. 
> 2: Yes permisions are set both individually and by campaigns. So if a campaign is deleted those permissions are gone as well. 
> 3: Yes
> 4: Only delete the version of the character that is in the campaign that is being deleted. 
> 
> So it seems to make sure nothing is orphaned every piece of data in the entire database needs two fields. The world it is in and a list of camp …

**Claude:**
> Your second answer changes my reading of decision 2. You're saying grants set directly to a player's username **survive** a campaign delete. Only the grants made to the campaign go. If that's right:
> 
> - Direct grants are not leftovers. They point at a world that still exists and a user who still exists, and the world delete removes them automatically.
> - While the player is in no campaign of the world, they can't open the world at all (access comes from membership), so those grants just sit unused. If the player is re-invited, they get back exactly what was shared with them.
> - **No new helper is needed**, and player removal stays as it is. That drops one piece from the plan.
> 
> ## Verdict: GO, with consolidation
> 
> The plan holds up. The grill added three things: the shared homebrew building block instead of 13 copy-paste edits, exact location-link types, and the test-first proving step. It al …

**Commands run:** 3

### 4. 2026-12-10 13:17

**Robert:**
> Think about this what if at first a GM just makes the world setting to have their users see, but hasnt made a campaign yet. So permissions in this case are just the direct ones to the username.

**Claude:**
> That scenario settles it: **grants set directly to a username belong to the player's place in the world, not to any campaign.** A campaign delete must never touch them. They go only when the world is deleted, which the database already does. The GO plan stays as I last described it, with no grant-dropping helper.
> 
> Your scenario also exposes something the app **can't do yet**. A player's place in a world currently comes *only* from campaign membership:
> 
> - `world_role` ([access.py:33](backend/gm/worlds/access.py#L33)) treats a user as a player only if they're in a campaign of the world. Otherwise they get "You must be a member of a campaign in this world."
> - The sharing picker (`get_grantees`) lists only players who are in one of the world's campaigns.
> 
> So a GM with a world and no campaign can't pick a player, and that player couldn't open the world even with grants. Supporting this needs …

**Commands run:** 1

### 5. 2026-12-10 13:19

**Robert:**
> Well lets talk about it. Do you see the validity in inviting a user to a world before a campaign is made. If this scenario doesnt make sense then why do all the work and have the functionality?

**Claude:**
> I don't think world membership is worth building, at least not now. The question to ask is: what can a "world member with no campaign" do that a "member of a campaign that hasn't started" can't? Almost nothing.
> 
> **Your scenario is already covered by making the campaign first:**
> - Creating a campaign costs the GM nothing. It can sit empty, be renamed later, and run in `worldbuilding` mode, which hides the rules features. That mode already fits "players browse the world before play starts."
> - Sending a campaign invite is the same work as sending a world invite. And the campaign is where the players will end up anyway, so it isn't throwaway.
> - Session 0 becomes "create the campaign, invite players, share the setting," with nothing new to build.
> 
> **What world membership would cost:**
> - Two ways to belong to a world: two invite flows, two member lists, and the question "which one does a playe …

### 6. 2026-12-10 13:21

**Robert:**
> It seems like the natural order is a GM making a world and starting to fill it. Then once they are ready they make a campaign and invite players. 
> 
> So if they are going then through the process of deleting it maybe when the last campaign is deleted then all permissions for all player users is deleted. 
> 
> What do you think?

**Claude:**
> I agree, and I'd go one step further. Your rule fixes a real problem, but the same problem also shows up before the last campaign.
> 
> **Why your rule is right:** once a world has no campaigns, every grant to a player is unreachable. No player can open the world, and the sharing picker lists only current campaign members, so **the GM can't even see those grants to revoke them**. They're invisible to everyone. Later the GM makes a new campaign and re-invites some of the same players, and the old shares quietly come back on. A player from the previous group would instantly see secrets shared with them months earlier, and the GM would have no idea why. Wiping them gives a clean start, which matches your natural order: build the world, then make a campaign and invite players.
> 
> **The same thing happens earlier.** Say a world has campaigns A and B, and Sam plays only in A. Delete A, or remove Sam …

### 7. 2026-12-10 13:25

**Robert:**
> Yes, use the general rule it seems the best.

**Claude:**
> The plan is now locked. No code has been written and no branch made yet; that waits for the other session to finish the release. I saved the plan and your decisions to memory, so they'll still be there if this session ends first.
> 
> **The plan, as decided:**
> 1. **Test first:** a test that counts every table's rows before and after a campaign delete. It should fail today, because deleting any campaign with a character errors out.
> 2. **`teardown.py`:** deletes the campaign's characters (only the version in that campaign) and their grants, grants made to the campaign, and uploaded files after the database commit. It also drops a player's direct grants in the world once they're in no campaign of it. That runs on campaign delete and on player removal.
> 3. **Homebrew:** one shared building block on the 13 homebrew models makes `owner_id` a real link that deletes homebrew with its campaign. A migr …

**Files edited:** `../../../.claude/projects/c--Users-rober-Documents-Projects-dnd-app/memory/project_delete_campaign_world.md`, `../../../.claude/projects/c--Users-rober-Documents-Projects-dnd-app/memory/MEMORY.md`

### 8. 2026-12-10 13:27

**Robert:**
> Release is done. Begin work when you are ready please.

**Claude:**
> All 4,135 frontend tests pass. The full backend suite is still running in the background. I'll restart the backend server once it finishes, since the restart script kills every Python process, including a running pytest. I'll report back when the suite completes.

**Files edited:** `backend/shared/ownership.py`, `backend/gm/campaigns/campaign_tools/locations/links.py`, `backend/gm/worlds/visibility.py`, `backend/gm/campaigns/teardown.py`, `backend/migrations/versions/2d13cfb80752_campaign_homebrew_owner_fk.py`, `backend/tests/test_teardown.py`, `frontend/src/campaigns/campaignService.test.js`, `frontend/src/shared/components/TypeNameToConfirmDialog.jsx`, `frontend/src/shared/components/TypeNameToConfirmDialog.test.jsx`, `CLAUDE.md` · **Commands run:** 76

### 9. 2026-12-10 13:57

**Robert:**
> <task-notification>
> <task-id>bhfotpsaz</task-id>
> <tool-use-id>toolu_018bnDGELPj9ZFfNyqpR77sV</tool-use-id>
> <output-file>C:\Users\<user>\AppData\Local\Temp\claude\045254e682df5b07\fe70f1bf-bd63-48e0-adda-0fcb005a3e3b\tasks\bhfotpsaz.output</output-file>
> <status>completed</status>
> <summary>Background command "Run the full backend test suite" completed (exit code 0)</summary>
> </task-notification>

**Claude:**
> Campaign and world delete are built and all tests pass: 1,406 backend (1 skipped), including 35 new teardown tests, and 4,135 frontend. The backend has been restarted and the new endpoints respond. Nothing is committed; it's all on `feature/delete-campaign-world`, waiting for your QA and `/ship-it`.
> 
> **What you'll see:**
> - **Campaign Settings › Danger zone** (GM only). The dialog lists what will be deleted, such as "2 characters, 3 session notes, 1 piece of homebrew". The Delete button only enables once you type the campaign's exact name. Afterwards you land on Your Worlds.
> - **Delete World** on each of your world cards. If the world still has campaigns, the dialog just tells you to delete them first. Otherwise it's the same type-the-name step.
> 
> **What makes it orphan-proof:**
> - **One teardown module, `gm/campaigns/teardown.py`.** It handles everything the database can't delete by itself …

**Commands run:** 5

### 10. 2026-12-10 15:52

**Robert:**
> Run the front end and backend. I am going to test deleting all the test campaigns and worlds

**Claude:**
> Both servers are running from the `feature/delete-campaign-world` branch, and both answered after the start script finished:
> - **Frontend:** http://localhost:5173
> - **Backend:** http://localhost:8000
> 
> Your local database already has the migration that deletes old leftovers, so it won't remove anything more while you test.
> 
> Where to find the delete controls:
> - **Campaigns:** Campaign Settings, then the Danger zone at the bottom of the General tab. Type the campaign's exact name to turn on the Delete button.
> - **Worlds:** the Delete World button on each world card. It only proceeds once all of that world's campaigns are gone; until then the dialog tells you to delete them first.
> 
> Let me know what you find.

**Commands run:** 3

### 11. 2026-12-10 15:57

**Robert:**
> Deleting everything worked, ship it

**Claude:**
> Shipped: `main` is now at **`1d07250`** and pushed to GitHub. The feature branch is deleted, and `production` is unchanged.
> 
> Before shipping I re-ran the checks: all 4,135 frontend tests pass, the frontend build succeeds and the feat-coverage gate is OK. The backend suite passed earlier and no backend code changed since. Your delete-everything run in the app was the end-to-end check. The session log is written and included in the commit.
> 
> Two things for next time:
> - **When you next run `/release`,** migration `2d13cfb80752` will permanently delete leftovers in production that nothing can reach any more. That covers orphaned homebrew, old or broken location links, and grants that point at deleted things or at players who are no longer in any campaign of that world. Production data is test-only, so it should be harmless, but it belongs in the release notes.
> - **The security-reviewer agent …

**Files edited:** `docs/sessions/2026-12/10/1306_campaign-and-world-deletion-guardrails.md` · **Commands run:** 7
