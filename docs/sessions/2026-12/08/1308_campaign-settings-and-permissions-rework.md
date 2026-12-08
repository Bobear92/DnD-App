---
session_id: 4cccc0dd-e3df-4fe1-acaf-4d4e8965a56b
title: World vs campaign design and tickets
date: 2026-12-08
started: 13:08
branch: feature/commit-attribution
area: campaign-tools
tags: [docs, worlds, visibility, campaign-tools, campaign-mode, worldbuilding-demo, security, claude-md, tooling]
issues: []
summary: Designed Worlds holding many campaigns with layered campaign/player visibility grants; grilled; 7-ticket worklist
turns: 4
stepped_in: false
last_uuid: c673caa0-1a68-4156-a919-e8e3893e45d1
---

# World vs campaign design and tickets

## Summary

- Workstream 2 of the January demo plan: Robert's design for a GM-owned **World** (e.g. Yaara) holding several
  **Campaigns** (player groups + table rules), with layered visibility.
- Talked through it, ran `/grill` (GO with a consolidation), then `/to-tickets` →
  `docs/tickets/world-vs-campaign.md` (7 tickets, T1 restructure, T2 NPC grants as the proving slice).
- `docs/backlog.md`: pointer to the ticket, multiple timelines per World (future), World items belong to the World.
- Shipped alongside the earlier uncommitted commit-attribution change (CLAUDE.md + ship-it.md name the running model
  instead of a hardcoded "Opus 4.8").
- No product code changed.

## Where Claude struggled / where Robert stepped in

- No corrections. Robert answered the design questions; Claude's question numbering slipped (the "campaign ends" question
  got skipped when answers shifted by one) and had to be re-asked.
- Grill found the real risk: visibility is hand-rolled in 7 backend services (62 refs) and 11 frontend pages (218 refs);
  swapping the boolean per tool would have been an 18-file fan-out. Consolidated into one grants table + resolver +
  `<RevealControl>` before any code.
- Found late (during `/to-tickets`, not the grill): the existing `campaign_mode: 'worldbuilding'` overlaps with World.
  Logged as an open question rather than decided.

## Decisions

- Name is **World** (UI + code) — avoids clashing with the existing Campaign Settings page / `frontend/src/settings/`.
- GM is always the World owner; no co-GMs.
- Homebrew/overrides stay per campaign (a 5e and a 5.5e campaign can share a World).
- One shared world timeline; each campaign has its own current date.
- Visibility = grants to a campaign or a player; a player sees the union of their own grants and every campaign they've
  ever been in (ended campaigns keep their grants). Revoking a campaign grant never removes a player grant.
- Partial reveal = pieces + named sections; `gm_notes` never revealable.
- Reveal UX: a "Shared with" picker on each item (no bulk / session-driven reveal).
- Data may be wiped — no live data to preserve, so T1 rebuilds the schema in place.

## Open threads

- Start T1 on a new `feature/world-campaigns` branch.
- T1 open question for Robert: drop `campaign_mode: 'worldbuilding'` (a World with no campaigns is world-building) or
  keep it for lore-only groups.
- T6: decide block vs. warn when a character moves into a campaign with an incompatible edition/homebrew.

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
