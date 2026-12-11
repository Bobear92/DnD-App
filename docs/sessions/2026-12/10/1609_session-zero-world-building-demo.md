---
session_id: 12bb8671-55c0-4bcb-a67c-5320a61aefab
title: Session zero world-building demo
date: 2026-12-10
started: 16:09
branch: feature/session0-demo-setup
area: 
tags: []
issues: []
summary: 
turns: 11
stepped_in: false
last_uuid: 99fb4ed5-f621-4e97-83d0-f2c87def6cd8
---

# Session 2026-12-10 16:09

<!-- Claude fills the sections below with /log. area is one of: character-system, campaign-tools, encyclopedia, backend, tooling -->

## Summary

_Not written yet — run /log._

## Where Claude struggled / where Robert stepped in

_Not written yet — run /log. Robert: add your own notes here too._

## Decisions

_None recorded._

## Open threads

_None recorded._

## Turn log

<!-- Appended automatically after every response by .claude/hooks/session-log.mjs. Do not edit. -->

### 1. 2026-12-10 16:09

**Robert:**
> okay it looks like we are primed for the demo. We will try and set things up how I imagine locally first then when that looks good we will see what we need to do to make sure production is solid and its set up there. 
> 
> My idea. This is for a session 0 world building demo. So they players will not be making characters yet. It will just be the worldbuilding part. I will be making a campaign with all the history of the world that they already know as they have played in it before. This is to remind them and get them thinking about the types of characters they want to play as the character is from …

**Claude:**
> I've opened a branch, `feature/session0-demo-setup`, so anything we change during this setup stays off `main`.
> 
> **Yes, the plan makes sense, and the app already works the way you need.** One adjustment to how you're picturing it: the history doesn't live in a campaign, it lives in the **world**. NPCs, locations, maps, the calendar and the timeline all belong to the world. A campaign only decides who can see which parts. So your setup is:
> 
> - **World:** all the history you write up.
> - **Session 0 campaign:** you invite the players and share the world content with this campaign.
> - **Later, the real campaign:** create it in the **same world** and invite the same players. They don't need any extra permission to keep seeing the Session 0 material. A player sees whatever was shared with any campaign of the world they are in or were in.
> 
> ## Concerns
> 
> 1. **Everything starts hidden.** Nothing is s …

**Commands run:** 1

### 2. 2026-12-10 16:11

**Robert:**
> Yes i agree i will have all the data set to the session 0 campaign then invite each player to that campaign. The only special thing about that session 0 campaign is i will set it to just world building. So no characters can be made. Does that make sense?

**Claude:**
> Yes, that works, and the app already has that setting. A campaign can be set to **World building** mode in Campaign Settings. That hides:
> 
> - character sheets (the list, creating one, and the sheet itself)
> - encounters
> - the encyclopedia and rule homebrew
> - the rule settings: edition, ability scores, leveling and so on
> - NPC stat blocks
> - "Characters Present" on session notes
> 
> So players get the world content you've shared with them, and the edition question doesn't come up for this campaign.
> 
> Three things to know:
> 
> 1. **The block only applies in the app's screens.** The server would still accept a character if someone sent it a request directly, outside the app. With your own players in a demo that won't matter, but it isn't a hard lock.
> 2. **Turn the mode on before you invite anyone**, so no player ever sees a Characters page.
> 3. **When the real campaign starts,** leave Session 0 in Wor …

**Commands run:** 1

### 3. 2026-12-10 16:14

**Robert:**
> Lets keep talking. 
> 
> The players had characters they have already played in the world that are now legends. I will make them as NPCs. But is there a way for me to be able to lets a player edit a NPC, Location, Timeline event for my world? 
> 
> I dont think i should give them free reign, but maybe i make an NPC and then I can give them permission to edit it. 
> 
> What do you think is this too dangerous?

**Claude:**
> You can't do this yet. Players can only view world content, and editing is the GM's alone. The one exception is that a player can create an NPC from their own character sheet, but that doesn't cover your existing NPCs, locations or timeline events.
> 
> **It isn't too dangerous, as long as the permission is narrow.** The real risk isn't a player sabotaging your world. It's an accidental overwrite, and one leak specific to how sharing works.
> 
> ## Where the danger actually is
> 
> 1. **Hidden sections.** When you hide part of an NPC from a player, the app sends them that part as blank. If we gave them a plain edit form, the blanks would come back on save and **wipe the hidden text**. Players could also try to write into sections they aren't meant to know about. So a player may only edit the sections they can see, and the server must reject anything else, not just hide it on screen.
> 2. **Fields that …

**Commands run:** 1

### 4. 2026-12-10 16:17

**Robert:**
> I am thinking of doing this for the players old characters in the session 0 campaign which are now NPCs. So they can edit it with better understanding than i can. This also applies to locations and events tied to an npc. 
> 
> A history does seem important. 
> 
> What do you think. The demo is still a month away we have plenty of time.

**Claude:**
> I like it. It fits what Session 0 is for: the players know their old characters better than you do, and having them write them up gets them thinking about the world before they build new characters. A month is enough time to build it properly.
> 
> ## One change to the plan: edit rights on linked items are opt-in, not automatic
> 
> "Locations and events tied to the NPC" is where this could go wrong. A legend's home town or their great battle is often tied to other NPCs too: the capital city, a war three of the legends fought in. If edit rights flowed automatically from the NPC, one player could end up rewriting a place that matters to everyone.
> 
> So I'd do it this way: when you give a player edit rights on their legend, the picker lists **that NPC's linked locations and timeline events with checkboxes**. You tick the ones they should own. It's one step for you, and nothing spreads by accident. …

### 5. 2026-12-10 16:19

**Robert:**
> Lets talk about what a player can do. If i make the blank NPC page and give them permission to edit maybe thats how we can have them make locations and timeline events associated with that npc. So they can only make, and then edit those things, through their npc page. What do you think?

**Claude:**
> That's a good rule, and it solves the creation problem cleanly. **The player's legend NPC becomes their sandbox.** They can create things only from that page, and only things tied to it. No world-level "New Location" or "New Event" button ever appears for a player, so the boundary is easy to enforce and easy to explain.
> 
> Five decisions it raises:
> 
> 1. **Who sees what a player creates?** World content starts hidden, but a player writing their legend's history probably expects the table to read it. Options:
>    - **A.** It copies the NPC's sharing: if the legend is shared with the Session 0 campaign, so is everything made from it. That's simple and matches the intent.
>    - **B.** Only the creator and you see it until you share it. That's safer, but it makes more work for you and slows the players down.
> 
>    I lean A, since you've already decided that legend's audience.
> 
> 2. **Linking to existi …

### 6. 2026-12-10 16:23

**Robert:**
> 1: A i agree it has the same sharing as the NPC. 
> 2: But what if they want to make a new location or timeline event. Like when this npc was born and the city they were born in. 
> 3: The GM will have the ability to pin a location on a map and add it to the hierarchy. The player can just make one off of the NPC page then edit it later if wanted. 
> 4: They have access to dates and eras that are shared with them or by the campaign. So if they dont have any shared they cant make a timeline event. 
> 5: Yes they can only delete what they have created and cannot delete the whole NPC just the GM can do th …

**Claude:**
> For point 2, I meant both, not one or the other: a player can **create** a new location or event from their legend's page, and also **link** one that already exists. Your example covers both:
> 
> - **Born in a city you've already made:** they link it. That city stays yours, and the link doesn't let them edit it.
> - **Born in a village nobody has written yet:** they create it. It's theirs to edit and delete, and it copies the legend's sharing.
> 
> Linking is what stops five legends from producing five copies of the same capital. The create form could also warn when a location with that name already exists that they can see ("Do you mean Waterdeep?").
> 
> The rest is clear. Here's the full rule set:
> 
> **You (GM)**
> - Create the blank legend NPC, share it, and tick "can edit" for its player.
> - Place player-made locations on maps and in the hierarchy. Until you do, they sit unplaced. I'd add an "unplace …

### 7. 2026-12-10 16:25

**Robert:**
> is Brannoc a player character? 
> 
> Well there should be an area already with unplaced locations within the hierarchy. This is for the GM to place them or narratively that they dont know where this location is.

**Claude:**
> **Brannoc isn't real.** I made the name up to stand for another player's legend NPC. The question was: if one player writes "my character's rival was \<another player's legend\>", should that create a real link between the two NPCs (shown on both pages, clickable), or stay as text on the writer's own page? A real link would put something on the other player's page that they didn't write. Text-only means nobody touches anyone else's legend.
> 
> **Unplaced locations already exist, as you described.** The Locations page has two sections for them:
> - **Unsorted** (only you see it): anything with no parent that isn't the top level, isn't marked unknown and isn't pinned on a map. A location a player creates from their legend page lands here automatically, so you place it the way you would any other. Nothing new to build.
> - **Unknown Locations:** for "nobody knows where this is." You move a locatio …

**Commands run:** 1

### 8. 2026-12-10 16:27

**Robert:**
> Lets do B. 
> 
> And for other players legends lets have them link that thing to their npc. They can then reach out to the GM and the GM can give both players the ability to edit it if needed.

**Claude:**
> Both settled. Linking works the same way for everything a player didn't create: they can link another player's legend, an existing location or an existing event to their own NPC, and the link gives them no edit rights. If two players should share a page, they ask you and you tick "can edit" for both.
> 
> Here's the full design:
> 
> **You (GM)**
> - Create the blank legend NPC, share it, and tick "can edit" for its player.
> - You're the only one who deletes a legend, places locations, and restores old versions from the history.
> 
> **The player, only from their legend's page**
> - Edits the legend's text, limited to the sections shared with them. No GM notes, sharing or deleting.
> - Creates locations and timeline events tied to the legend. These copy the legend's sharing, and only their creator can edit or delete them.
> - Links existing locations, events and other legends, which grants no edit rights.
> - …

**Files edited:** `../../../.claude/projects/c--Users-rober-Documents-Projects-dnd-app/memory/project_player_legend_editing.md`, `../../../.claude/projects/c--Users-rober-Documents-Projects-dnd-app/memory/MEMORY.md`

### 9. 2026-12-10 16:28

**Robert:**
> /grill

**Claude:**
> **Verdict: GO**, as long as it's built as one shared mechanism, not separate copies per content type.
> 
> I checked how sharing, NPC editing and links work today. There's no history anywhere yet, and only the GM can edit an NPC (`update_npc` refuses everyone else). Your three answers are saved to the memory note: a created item copies the legend's sharing once, a player's delete is permanent with the last text kept in the history, and a player can upload the legend's portrait.
> 
> ## 1. Pattern and duplication: the main risk
> 
> The same feature lands on three content types: NPCs, locations and timeline events. Built separately, that's three edit checks, three history tables and three edit forms, which is exactly the rework pattern the project's rules warn about. Building it once instead:
> 
> - **"Can edit" is one column on the existing sharing table** (`content_grants.can_edit`). It's only allowed …

**Files edited:** `../../../.claude/projects/c--Users-rober-Documents-Projects-dnd-app/memory/project_player_legend_editing.md` · **Commands run:** 5

### 10. 2026-12-10 16:43

**Robert:**
> /to-tickets

**Claude:**
> I've written the task list for the legend-editing feature to [docs/tickets/player-legend-editing.md](docs/tickets/player-legend-editing.md) and added a pointer line to [docs/backlog.md](docs/backlog.md). Both are only on the `feature/session0-demo-setup` branch and not committed. Nothing is built yet; these are docs only.
> 
> The file records every decision we made, the one-mechanism design the grill required, and six tasks in order:
> 
> | | Task | Needs |
> |---|---|---|
> | **T1** | **First slice:** you tick "Can edit" for a player, they edit their legend (only the sections they can see), every save is recorded, and you restore from the history | — |
> | T2 | The player uploads the legend's portrait | T1 |
> | T3 | Create or link a location from the legend's page | T1 |
> | T4 | Create or link a timeline event from the legend's page (should reuse T3's pattern; if it doesn't, we stop and re-grill) | T3 …

**Files edited:** `docs/tickets/player-legend-editing.md`, `docs/backlog.md` · **Commands run:** 2

### 11. 2026-12-10 17:19

**Robert:**
> Lets do it in another session.

**Claude:**
> Sounds good. Nothing is committed: the task list, the backlog line and this session's log are all uncommitted on `feature/session0-demo-setup`, and the design is also saved in memory.
> 
> The next session will branch off `main`, and the task list isn't on `main` yet. You have two options:
> 
> - **Run `/ship-it` now:** the docs land on `main`, and the next session starts clean from them.
> - **Leave it on this branch:** the next session continues here, picking up at T1 in [docs/tickets/player-legend-editing.md](docs/tickets/player-legend-editing.md).
> 
> I'd ship it, since it's docs only and quick.
