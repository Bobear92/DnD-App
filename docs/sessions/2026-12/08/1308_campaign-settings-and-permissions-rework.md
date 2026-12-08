---
session_id: 4cccc0dd-e3df-4fe1-acaf-4d4e8965a56b
title: Worlds own shared content (T1, T1b)
date: 2026-12-08
started: 13:08
branch: main
area: campaign-tools
tags: [build, docs, worlds, visibility, campaign-tools, campaign-mode, worldbuilding-demo, migration, security, claude-md, tooling, guard-test]
issues: [rework]
summary: Designed + ticketed World vs campaign; built T1 (worlds own NPCs/locations/calendar/timeline) and T1b (world-level pages)
turns: 13
stepped_in: true
last_uuid: 248d0512-cad0-4271-9421-6063d464a5c5
---

# Worlds own shared content (T1, T1b)

## Summary

- Workstream 2 of the January demo plan: GM-owned **Worlds** (e.g. Yaara) holding several **Campaigns**. Designed with
  Robert, `/grill` GO (consolidate visibility into one grants table/resolver), `/to-tickets` →
  `docs/tickets/world-vs-campaign.md`. Shipped the design docs first (3d0a15d).
- **T1:** `backend/gm/worlds/` (model, CRUD `/api/gm/worlds`, `access.py` — the one place world roles are decided);
  `campaigns.world_id`; NPCs, locations (+relationships), calendar (one per world), timeline moved to `world_id`;
  NPC-player relationships per world. Migration `b7c1d2e3f4a5` kept dev data (each campaign → a world with the same id,
  so upload paths still resolve). `/campaigns` page rewritten as "Your Worlds" in Tailwind (legacy CSS deleted).
- **T1b:** world content mounted under `/api/gm/worlds/{id}/…` as well as under a campaign (one router, two prefixes,
  `scope_world_id`); "Build World" opens `/worlds/:worldId/…` using the SAME pages via `useContentScope()`.
- Tests: `test_worlds.py` (37), `contentScope.test.jsx`, `worldPages.test.jsx`, `worldService.test.js`, rewritten
  `CampaignSelection.test.jsx`; fixed a latent CalendarTab async-anchoring flake. Verified in Chromium both times.

## Where Claude struggled / where Robert stepped in

- **Robert stepped in on T1's design:** to avoid a ~90-file URL rewrite, T1 reached world content only through a
  campaign URL — Claude flagged the cost ("a GM needs a campaign to build a world") in the T1 summary, and Robert said
  GMs build the world first. T1b then re-edited the same routes/services/pages (`rework`). Asking "does the GM ever
  build before a campaign exists?" during the grill would have folded T1b into T1.
- A small edit script aborted mid-run on an import assert, so two test fixes silently didn't apply until the rerun.
- First `/campaigns` rewrite reused a slimmer campaign schema in the world list; caught before shipping that
  CampaignContext needs the full CampaignListItem (rules settings).
- Python heredoc ate a `'` escape in a JS test string; `vi.mock` factory referenced a const before init (fixed with
  `vi.hoisted`).
- Earlier: question numbering slipped (the "campaign ends" question was skipped and re-asked).

## Decisions

- Name is **World** (UI + code); GM is always the World owner; no co-GMs.
- `campaign_mode` stays per campaign — it is the "can players make characters" toggle (Robert).
- Homebrew/overrides per campaign; one shared world timeline; per-campaign current date (T4).
- Visibility = grants to a campaign or a player (union; ended campaigns keep theirs); pieces + named sections;
  "Shared with" picker per item.
- Data lives at the World; campaigns hold members, characters, session notes, encounters, rules, homebrew. Deleting a
  campaign never touches world content (Robert confirmed). "End campaign" (T2) is the normal path; hard delete gaps → backlog.
- Same pages serve both scopes (no copies); services take a scope = campaign id or `{kind:'world', id}`.

## Open threads

- **Next: T2** (grants on NPCs + campaign `status` ended) in a new session; `<RevealControl>` must take the page `scope`.
- T6: block vs. warn when a character moves into a campaign with an incompatible edition/homebrew.
- `settings/pages/TimelineTab.jsx` is dead code (only its test imports it) — asked Robert whether to delete.
- Campaign/world hard delete: characters FK 500s, homebrew orphaned (docs/backlog.md).

## Turn log

<!-- Appended automatically after every response by .claude/hooks/session-log.mjs. Do not edit. -->

### 1. 2026-12-08 13:08

**Robert:**
> okay lets work on topic 2. World building vs individual campaigns. 
> 
> I have been thinking about this for a while and it will require alot of rework so I am sorry.
> 
> As of now we have a user who can be a player or create a campaign. I think that should be a little different. I think they should instead of create a campaign be able to create a campaign setting. With in the campaign setting the user can create multiple campaigns. 
> 
> For example I plan on making a campaign setting called Yaara for example. This setting is an entire planet. Within this setting I may have multiple campaigns with diffe …

**Claude:**
> Yes, it makes sense. You're splitting what one "campaign" does today into two things: the **world** (Setting) and the **table** (Campaign). That's a common split for anyone running more than one group in the same world, and it fits the January demo goal. Don't apologise for the rework. Doing it now, while there's one real world and little player data, is much cheaper than doing it after.
> 
> ## How I read it
> 
> | **Setting** (Yaara, the planet) | **Campaign** (one group of players) |
> |---|---|
> | Owned by its creator, the GM | Belongs to one Setting |
> | Locations, maps, NPCs, calendar, world timeline, lore | Players, characters, session notes, encounters |
> | Homebrew and compendium overrides? (question 3) | Table rules: 5e or 5.5e, stat rolling, starting rules, XP or milestone |
> 
> **Visibility becomes layers instead of one on/off switch.** Each piece of world content can be shown to any mix of: …

### 2. 2026-12-08 13:18

**Robert:**
> Dont worry about the live site. It was just for testing so we can wipe all the data. 
> 
> 1: Lets just have two levels for a campaign. Every one in the campaign and then just the player. Lets have the player level be the more important. Say a player can see a map because of their backstory and then the whole campaign can see it. Lets have the player permission more important. So if the campaign permission was revoked the player can still see it because that supersedes. 
> 2: Always GM. Their world setting and their campaigns in it. 
> 3: Lets have it go in campaign for now. What if one is 5e and the …

**Claude:**
> Yes, it all makes sense. Here's what each answer means for the design. Points 1 and 3 have consequences worth knowing before the grill.
> 
> **1. Campaign and player permissions add together.** A player can see something if it was shown to their whole campaign *or* to them personally. Because the two are kept separately, taking something back from the campaign never touches a player's own permission. Your backstory map stays visible, with no priority rule needed. Personal permissions are tied to the player's account in the Setting, not to a campaign, which is also how they keep access when they move to a new campaign.
> 
> **2. The GM is always the Setting owner.** One owner, one GM role, and no co-GM complexity.
> 
> **3. Homebrew stays in the campaign. This affects point 5.** A character moving from a 5e campaign to a 5.5e one, or one built with a homebrew race the new campaign doesn't have, needs …

### 3. 2026-12-08 13:21

**Robert:**
> For when a campaign ends that campaigns permissions are still around. So players who have moved on to a new campaign have the permissions from both campaigns. The campaign permission should not be a single value but a list of the campaigns they are in. 
> 
> /grill

**Claude:**
> **GO, with the visibility logic built once and shared, not copied into each tool.**
> 
> **Decisions so far**
> 
> - **Name:** "World", in both the interface and the code. The existing "Campaign Settings" page keeps its name.
> - **Owner:** the World owns:
>   - locations, with their maps, pins and relationships
>   - NPCs
>   - the calendar and timeline
> - **Campaign:** owns:
>   - members and invites
>   - characters
>   - session notes
>   - encounters
>   - homebrew and rule overrides
>   - edition and other rules
>   - its own **current date on the shared calendar**
> - **Characters** can move between campaigns. A move checks edition and homebrew compatibility.
> - **Who sees what:** the GM grants something to whole campaigns or to individual players. A player sees the union of:
>   - their own grants
>   - the grants of every campaign they've been in, including ended ones
> 
>   Revoking a campaign's grant never touches a p …

### 4. 2026-12-08 13:30

**Robert:**
> /to-tickets

**Claude:**
> I've written the plan as a ticket file, [docs/tickets/world-vs-campaign.md](docs/tickets/world-vs-campaign.md), so it carries across sessions. No code has changed yet.
> 
> It starts with every decision from the grill, marked "settled", so a later session won't reopen them. Next is a list of what gets built once and shared by every tool, rather than written seven times. Then come the seven tickets, each with its scope, the tests that guard it, and what "done" looks like:
> 
> 1. **T1: World → Campaign restructure.** Worlds, campaigns inside them, a fresh migration, new World pages. The old on/off visibility is kept for now and means "every campaign", so the app stays usable.
> 2. **T2: permissions on NPCs, end to end.** This proves the model: whole-campaign and player permissions, sections, revoking a campaign's permission while a player's own survives, ended campaigns, the relationship leak, and …

**Files edited:** `docs/tickets/world-vs-campaign.md`, `docs/backlog.md` · **Commands run:** 3

### 5. 2026-12-08 13:33

**Robert:**
> okay lets /ship-it on our current branch then create the new branch for world campaigns

**Claude:**
> I shipped everything to `main` (now at `3d0a15d`, pushed) and created a fresh `feature/world-campaigns` branch from it, which is checked out and clean.
> 
> - **What shipped:**
>   - the World vs campaign ticket file;
>   - the backlog updates;
>   - the earlier change that makes commit messages credit whichever model is actually running;
>   - both session logs, plus two new tags for finding them later (`worlds`, `visibility`).
> - **Checks:** the frontend tests pass. Nothing changed that runs in the app, so there was nothing to check there and no backend restart.
> - **Cleanup:** `feature/commit-attribution` is deleted locally and on GitHub.
> 
> T1 (the World → Campaign restructure) is next. Before I start it, I need your answer on the existing world-building campaign mode: drop it, since a World with no campaigns *is* world-building, or keep it for a lore-only player group?

**Files edited:** `docs/sessions/TAGS.md`, `docs/sessions/2026-12/08/1308_campaign-settings-and-permissions-rework.md` · **Commands run:** 4

### 6. 2026-12-08 13:37

**Robert:**
> what is your question? Ask me again.

**Claude:**
> The world-building mode stays. Each campaign keeps its own switch for whether its players can make characters: lore-only campaigns don't, full campaigns do. Lore-only also hides encounters, which players can't see anyway, so in practice the switch is just about characters. It stays a campaign setting rather than moving up to the World.
> 
> I've written this into T1 in [docs/tickets/world-vs-campaign.md](docs/tickets/world-vs-campaign.md), so it isn't an open question anymore. That edit is on `feature/world-campaigns` and isn't committed yet.
> 
> Nothing else is blocking T1 (the World → Campaign restructure). Should I start it now?

**Files edited:** `docs/tickets/world-vs-campaign.md`

### 7. 2026-12-08 13:40

**Robert:**
> Sure lets start T1

**Claude:**
> The final full backend run is still going (about 11 minutes); I'll report its result when it finishes. Everything else is done and checked.

**Files edited:** `backend/gm/worlds/models.py`, `backend/gm/worlds/access.py`, `backend/gm/worlds/schemas.py`, `backend/gm/worlds/service.py`, `backend/gm/worlds/routes.py`, `backend/gm/worlds/__init__.py`, `backend/gm/__init__.py`, `backend/main.py`, `../../../AppData/Local/Temp/claude/045254e682df5b07/4cccc0dd-e3df-4fe1-acaf-4d4e8965a56b/scratchpad/rekey.py`, `backend/migrations/versions/b7c1d2e3f4a5_worlds_own_shared_content.py`, `backend/tests/conftest.py`, `backend/tests/test_worlds.py`, `frontend/src/campaigns/worldService.js`, `frontend/src/campaigns/pages/CampaignSelection.jsx`, `frontend/src/campaigns/pages/CampaignSelection.test.jsx`, `frontend/src/campaigns/worldService.test.js`, `../../../AppData/Local/Temp/claude/045254e682df5b07/4cccc0dd-e3df-4fe1-acaf-4d4e8965a56b/scratchpad/verify_worlds.mjs`, `docs/systems/worlds-and-visibility.md`, `.claude/agents/security-reviewer.md` · **Commands run:** 79

### 8. 2026-12-08 14:19

**Robert:**
> <task-notification>
> <task-id>b2odwreoo</task-id>
> <tool-use-id>toolu_01Ffp92CgVqugMBEXJoZhHZz</tool-use-id>
> <output-file>C:\Users\<user>\AppData\Local\Temp\claude\045254e682df5b07\4cccc0dd-e3df-4fe1-acaf-4d4e8965a56b\tasks\b2odwreoo.output</output-file>
> <status>completed</status>
> <summary>Background command "Run full backend suite in background" completed (exit code 0)</summary>
> </task-notification>

**Claude:**
> T1 is done: a GM's World now holds several campaigns, and those campaigns share one set of NPCs, locations, calendar and timeline. All tests pass (1,224 backend, 4,035 frontend). It's on `feature/world-campaigns`, not committed, until you run `/ship-it`.
> 
> **What you'll see:**
> - `/campaigns` is now a "Your Worlds" page. Each World shows its campaigns, with "Create New World" and, on your own Worlds, "Add Campaign".
> - Your existing data was kept. Each old campaign became its own World, so Yaara still has its NPCs, locations and pictures.
> - I checked it as `gm@dnd.com` in a real browser: the page loads with no errors, entering Yaara works, and its NPCs show up.
> 
> **One design choice to know about:** you still reach NPCs, locations, the calendar and the timeline through a campaign's pages. The server works out which World that campaign belongs to. Moving everything to new World addresses woul …

### 9. 2026-12-08 14:21

**Robert:**
> Yes thats a good point. Usually a user will start to build out the world first before a campaign exists. So a GM should be able to add things to the world even if he isnt adding it to a campaign.

**Claude:**
> You're right. The fix is a World view the GM can open straight from "Your Worlds", with no campaign needed.
> 
> **What it would look like**
> - Each of your Worlds gets a **"Build World"** button. It opens `/worlds/:worldId/...`: the same NPCs, Locations, Timeline and Calendar pages you have now, with a sidebar showing only those four world tools.
> - Anything you add there is in the World, so every campaign you create later sees it from day one.
> - Players keep coming in through their campaign. Whether they get a World view too is part of the visibility work (T2).
> 
> **This trips the duplication rule, so here's how I'd avoid it.** The four world tools are built around a campaign id in four backend route files and about 10 frontend pages and services. Copying them into "world" versions would mean maintaining two of everything. Instead:
> - **Backend:** each tool's routes are registered a second time …

**Commands run:** 1

### 10. 2026-12-08 14:44

**Robert:**
> yes go for T1b

**Claude:**
> The frontend suite passes (4,048 tests). The full backend suite is still running in the background (about 12 minutes); I'll report when it finishes.

**Files edited:** `frontend/src/shared/contentScope.jsx`, `frontend/src/campaigns/worldService.js`, `frontend/src/shared/contentScope.test.jsx`, `frontend/src/shared/worldPages.test.jsx`, `frontend/src/settings/pages/CalendarTab.test.jsx`, `frontend/src/campaigns/worldService.test.js` · **Commands run:** 44

### 11. 2026-12-08 15:09

**Robert:**
> <task-notification>
> <task-id>b6ioev8xk</task-id>
> <tool-use-id>toolu_01Lhh5YgtfdTw8E5g3iV5och</tool-use-id>
> <output-file>C:\Users\<user>\AppData\Local\Temp\claude\045254e682df5b07\4cccc0dd-e3df-4fe1-acaf-4d4e8965a56b\tasks\b6ioev8xk.output</output-file>
> <status>completed</status>
> <summary>Background command "Tweak CLAUDE.md index row; run full backend suite" completed (exit code 0)</summary>
> </task-notification>

**Claude:**
> T1b is done: a GM can now build a World with no campaign at all. Each of your Worlds on "Your Worlds" has a **Build World** button that opens that World's own NPCs, Locations, Timeline and Calendar pages. Anything you add there is in the World, so every campaign you create later sees it from day one.
> 
> All tests pass (1,231 backend, 4,048 frontend). It's on `feature/world-campaigns`, not committed, until you run `/ship-it`.
> 
> **What you'll see in the World view:**
> - These are the same pages you use inside a campaign, so there's nothing new to learn.
> - The sidebar shows only NPCs, Locations, Timeline and Calendar, and links back to "Your Worlds".
> - Session links and the Player Relationships tab are hidden there, because those belong to a campaign.
> 
> I checked it in a real browser as `gm@dnd.com`: Build World on Yaara opened its locations, and its NPCs (opening Prince Thep), timeline and cale …

### 12. 2026-12-08 15:18

**Robert:**
> okay looks good. 
> 
> I want to validate something though. All data sits at the world level. The base level. The various campaign and player levels are just the logic for permissions on what they can view. So deleting a campaign (dont think we have built out deleting a campaign or world yet) doesnt delete any of the world data (maps, npc, timeline info, ect.) 
> Is my understanding correct?

**Claude:**
> Mostly yes. Deleting a campaign never touches the World's content, but not *all* data lives at the World level. Some belongs to the campaign. One correction first: the per-campaign and per-player permissions don't exist yet. They're T2. Today each item just has the old "visible to players" switch, which applies across the whole World.
> 
> **World content, which survives a campaign being deleted:**
> - locations, with their maps, pins, links and relationships
> - NPCs, and their relationships with players
> - the calendar and the timeline. Timeline events added from a character's sheet also go into the World's timeline.
> 
> These rows point at the World, not a campaign, so deleting a campaign can't reach them. There's a test for exactly this: `test_world_survives_its_campaign_being_deleted` creates an NPC, deletes the campaign, and finds the NPC still there in a new campaign.
> 
> **Campaign data, which …

**Commands run:** 1

### 13. 2026-12-08 15:19

**Robert:**
> okay yes this makes sense session notes, member and campaign setting sit there. Cool this looks right. 
> 
> Lets /ship-it  then in a new session i will continue with T2.

**Claude:**
> Shipped: T1 and T1b are on `main` at `788bc91` and pushed to GitHub. The `feature/world-campaigns` branch is deleted, and nothing is left uncommitted.
> 
> **Checks before shipping:**
> - Tests pass: 4,048 frontend and 1,231 backend.
> - The feat-coverage check is unchanged (52 of 114 feats complete).
> - Database changes build cleanly from an empty database, undo, and reapply.
> - I clicked through "Your Worlds" and the World view in a real browser.
> 
> The ticket shows T1 and T1b done (2 of 8). The campaign-delete problems we found are in [docs/backlog.md](docs/backlog.md): deleting a campaign that still has characters errors, and it leaves that campaign's homebrew behind.
> 
> **For the T2 session:** start a new branch from `main` and open [docs/tickets/world-vs-campaign.md](docs/tickets/world-vs-campaign.md) at T2. That covers sharing NPCs with campaigns and players, plus the "ended" campaign status. T …

**Files edited:** `docs/backlog.md` · **Commands run:** 5
