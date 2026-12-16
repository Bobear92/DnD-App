---
session_id: d500e719-dff4-431b-9308-99465dd08d25
title: Bug and suggestion submission button
date: 2026-12-15
started: 14:02
branch: feature/feedback-button
area: 
tags: []
issues: []
summary: 
turns: 6
stepped_in: false
last_uuid: 1e472af7-dbae-49f3-9ef3-2fd071957fd9
---

# Session 2026-12-15 14:02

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

### 1. 2026-12-15 14:02

**Robert:**
> One last thing i want to do before getting into the weeds for setting up my demo. 
> I wasnt to add a bug or suggestion button for users to submit items that are then sent to me so we can have more info for development and code updates. I guess it cant just go to the GM because anyone can be a GM. I guess it will need to be sent to an email? What do you think?

**Claude:**
> Your instinct is right that it can't go to the GM. You're the one fixing the bugs, not whoever happens to run the campaign. I wouldn't make email the main destination, though. **Store each report in the database and read them on an admin-only page. Add an email alert later as a bonus.**
> 
> ## Why not email first
> - **Email doesn't work yet.** Postmark needs a domain you own, and until then the app only logs emails to the console. A button built on email would lose every report sent before January, which is exactly when your demo players will be finding bugs.
> - **Email is a poor place to work from.** Reports get mixed in with everything else, you can't mark one "fixed", and I can't read them. If they're in the database, I can pull the open ones at the start of a session and turn them into backlog items or tickets.
> - **You already have the right role.** `is_admin` is the "this is Robert" flag …

### 2. 2026-12-15 14:04

**Robert:**
> This could work as we will make my personal account the only admin account. So we can see on that a account the list of reports. It should contain who it is sent from, the world and user account it is in, the campaign it is in, time and date it was submitted, what they put as text for the report, and any screen shots they added. What do you think any more info?

**Claude:**
> Your list covers the main things. These are worth adding, mostly captured automatically so players never have to type them:
> 
> ## Captured automatically (no extra work for the player)
> - **Page they were on.** This is probably the most useful addition: "it broke" plus `/campaigns/4/characters/12` tells me exactly where to look.
> - **Character**, if they were on a character sheet. A lot of your bugs will be sheet bugs.
> - **Their role in that campaign (GM or player).** GMs and players see different screens and permissions, so it changes where I look.
> - **App version.** Production runs a release tag, which may be behind `main`. Without the version I can't tell whether a bug is already fixed.
> - **Recent errors from the browser.** If the app quietly logged an error or an API call failed (which call, what status) in the last minute or so, that comes along with the report. It often gives the real c …

### 3. 2026-12-15 14:06

**Robert:**
> Yes keep the report and have the world be soft deleted until we decide the bug is finished. Then the world is hard deleted.

**Claude:**
> I'm on a new branch, `feature/feedback-button`, and checked how deletion works before planning. One thing changes the picture, so I'd like your call before building.
> 
> ## The problem with soft-deleting only the world
> A world can't be deleted while it still has campaigns. The GM has to delete each campaign first, and deleting a campaign **permanently** removes its characters, session notes, encounters and homebrew right away.
> 
> So by the time a world could be soft-deleted, most of the evidence is already gone. Only the NPCs, locations, maps and timeline would be left. A bug on a character sheet, which will probably be your most common kind, would have lost its character anyway.
> 
> To really keep the evidence, **campaigns would need to be soft-deleted too**. That's a much bigger and riskier change:
> - **Worlds** have one place that decides who can reach them (`access.py`), so hiding a soft-dele …

**Commands run:** 3

### 4. 2026-12-15 14:08

**Robert:**
> okay your suggesstions are a good idea we will go with that. Anything else before we grill and ticket?

**Claude:**
> Mostly yes. Here are the remaining decisions, each with my recommendation, so `/grill` can test real choices instead of finding these for the first time.
> 
> ## Decisions to settle
> 1. **Private notes in snapshots.** A character snapshot would include the player's `personal_notes` and the GM's `gm_notes`, and you'd be able to read other people's private notes. I'd remove both from the snapshot; they're almost never what a bug is about.
> 2. **Tell players what gets sent.** The dialog should say: "Your report includes the page you're on, a copy of what's on screen, and recent errors." It's honest, and it stops people re-typing what's already captured.
> 3. **What "Done" means.** I'd make Done archive the report: hidden by default, but kept for history. A separate Delete button removes the report for good, screenshots included.
> 4. **Where the admin page lives.** Admin pages don't exist yet, so thi …

### 5. 2026-12-15 14:11

**Robert:**
> 1: Sounds good lets remove them. 
> 2: Sounds good I agree. 
> 3: Yep sounds good. 
> 4: Yes because the admin account will only be mine lets have a button on the top level (world selecting level) that takes us to an admin page. 
> 5: Sound good. 
> 6: Yep thats a good idea. 
> 7: Yep sounds good. When we set up Postmark we will make a new email for this project. 
> 
> If the above looks good to you we can grill.

**Claude:**
> The grill came back GO, and the plan is written up as five tickets in [docs/tickets/feedback-button.md](docs/tickets/feedback-button.md). I haven't written any code yet. Everything is on the new branch `feature/feedback-button`.
> 
> **What the grill changed in the plan:**
> - **The feedback button gets added once, app-wide.** Most pages don't share a common layout, so adding it page by page would mean editing about 20 of them.
> - **The server builds the snapshot, not the browser.** The browser only says which character or page it was. The server then loads it with the sender's own permissions, so a player can't attach a character they aren't allowed to see. Private notes are stripped in that same step.
> - **The existing deletion test needs an exception.** It checks that deleting a world or campaign leaves nothing behind, but reports are meant to stay. The feedback table gets marked as kept on p …

**Files edited:** `docs/tickets/feedback-button.md`, `docs/backlog.md`, `../../../.claude/projects/c--Users-rober-Documents-Projects-dnd-app/memory/project_feedback_button.md` · **Commands run:** 7

### 6. 2026-12-15 14:14

**Robert:**
> If we are ready we will do T1 in another session

**Claude:**
> Sounds good, we're ready. In the next session, start on the `feature/feedback-button` branch and pick up at **T1** in [docs/tickets/feedback-button.md](docs/tickets/feedback-button.md). The decisions, grill findings and done criteria are all in that file, so the next session won't need this conversation.
> 
> Nothing is committed yet. The branch has the ticket file, the backlog line and this session's log. I've also saved a memory note about the plan, so a later session will know it exists.
> 
> Run `/log` before the session closes if you want this one's summary filled in.
