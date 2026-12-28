---
session_id: dad3c2e6-bfd0-45cf-920c-78768b40166a
title: Feedback MCP design review
date: 2026-12-28
started: 13:57
branch: feature/feedback-mcp-plan
area: 
tags: []
issues: []
summary: 
turns: 9
stepped_in: false
last_uuid: 6293e5d1-a17f-47c5-83a1-430942c74d60
---

# Session 2026-12-28 13:57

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

### 1. 2026-12-28 13:57

**Robert:**
> I created and added a feedback mcp md file into our tickets. This is the next thing we are working on. First before we do any work take a look and let me know what you think. Make sure you understand everything and ask questions where you do not. Let me know if you see any issues we need to discuss.

**Claude:**
> The plan is good and I'd build it. The core choices are right: it starts small, you approve every issue, and nothing touches live data until T6. I checked it against the code, your GitHub settings and the current docs. The four app routes still work as described, but some parts need changing first.
> 
> ## Fix before we start
> 1. **The permission rules miss PowerShell.** They only cover `Bash(...)`, and I also run commands through PowerShell. `gh` is logged in with full access to your public repo, so an issue could be created without the server's checks. We need matching `PowerShell(...)` rules, plus `gh api`, in both.
> 2. **`/sandbox` won't work here.** It isn't supported on native Windows, so that layer is gone. Blocking reads of `.env` isn't airtight either, because `grep` and PowerShell may get around it.
> 3. **The duplicate check has a hole.** The key covers the exact set of reports, so an …

**Commands run:** 8

### 2. 2026-12-28 14:40

**Robert:**
> Lets go through the questions 1 by 1.
> 
> First question: Explain T6 to me and what your concerns ar with it.

**Claude:**
> **T6 is the ticket that connects the feedback helper to your live site.** Until then it only sees made-up reports on your computer.
> 
> ## Why it needs a key
> The feedback routes only open for an admin login. If the helper used yours, your admin password would sit in a file on your computer, and anyone who got it could do everything you can do as admin.
> 
> T6 instead adds a **key**: a long random password for this one program, which only works on the feedback routes. You can cancel it at any time, it expires by itself, and the app stores only a scrambled version of it.
> 
> ## What gets built
> 1. **In the app:** a place to store the key, a way for you to create and cancel it, and a check on the list, read and update routes that accepts either your admin login or the key.
> 2. **In the helper:** it sends the key instead of logging in, and it's allowed to talk to the live site.
> 3. **Going live:** a rel …

### 3. 2026-12-28 14:43

**Robert:**
> [personal line removed] We should just plan out how to do this safely. We can change how we should go about this if need be. The plan i put is not set in stone we can workshop it.

**Claude:**
> That changes my advice: we build it now, and we make T6 smaller and safer instead of delaying it.
> 
> ## A safer T6
> 1. **Leave the admin routes alone.** The helper gets its own small set of routes, and only those accept the key. The code protecting your admin login doesn't change, which removes most of my first concern.
> 2. **No database change.** The scrambled key and its expiry date go in the live site's settings on Render, like your sign-up code. If the key setting is blank, the routes are off. To cancel the key, you clear it and the backend restarts.
> 3. **Send less.** The new routes leave out the copy of the page the player was on. They still send names to the helper, which needs them for its privacy check, but Claude never sees those name fields.
> 4. **Read-only first.** The first live version can only list and read reports. Marking them `seen` comes later, and `done` is never possible. …

### 4. 2026-12-28 14:46

**Robert:**
> [personal line removed]
> 
> Do we need to /grill and then ticket?

**Claude:**
> **No to `/grill`, yes to the tickets.** `/grill` is mainly there to stop us copying an unproven pattern across many files, and this is one new, small program. Going through these questions already does the useful part. Once we finish them, I'll rewrite your `feedback-mcp.md` in the new order, using the `/to-tickets` format, for you to read before any code.
> 
> [personal lines removed]
> 
> ## Next question: which version of the MCP library?
> This is the toolkit the …

### 5. 2026-12-28 14:47

**Robert:**
> yes version 2 sounds good. We want to think of longevity.

**Claude:**
> **Version 2 it is.** I'll put that and the reason in the ticket.
> 
> ## Next question: where should the test data live?
> Steps 2, 4 and 5 need made-up reports and a throwaway admin account in a local copy of the app. There are two places they could go:
> 
> - **Your everyday local database.** There's nothing new to set up, but Yaara is in there. The app also can't delete accounts, so the throwaway admin would stay until we removed it directly in the database.
> - **The separate test database.** This is the one the screen-size checks use. It runs as its own copy of the app on a different port, and its contents are made up, so we can wipe and rebuild it whenever we like.
> 
> I recommend the **separate test database**. Yaara is never at risk, and a script can create the same reports and admin account each time. That also means anyone looking at the project can rerun your demo from scratch.
> 
> The downside …

### 6. 2026-12-28 14:49

**Robert:**
> yep a seperate test database is fine. And who knows we might find more use for it with testing in the future

**Claude:**
> **Separate test database it is.** I'll write the setup script so other tests can use it later too.
> 
> ## Next question: how should finished work reach `main`?
> Your plan ends each fix with a **pull request**: a page on GitHub showing the changes, which you review and then merge. Your project uses `/ship-it` instead, which runs the tests, updates the docs and pushes straight to `main`.
> 
> - **Keep `/ship-it`:** nothing changes in how you work. Putting `Closes #42` in the commit message closes the issue when it reaches `main`, just as a pull request would.
> - **Switch to pull requests:** you get a page per change with the test results on it, and the checks run *before* the code reaches `main`. It's also how most teams work. The cost is an extra step and a wait each time, and your last full run took about 26 minutes.
> 
> I recommend **pull requests for the feedback helper only**, and `/ship-it` for …

### 7. 2026-12-28 14:50

**Robert:**
> pull requests for the helper are fine

**Claude:**
> **Pull requests for the helper, `/ship-it` for everything else.**
> 
> ## Last question: should I ask you before every push?
> A push sends code from your computer to GitHub, where it's public. Right now I can push without a prompt, because your settings pre-approve it. Your plan changes that, so Claude Code would stop and ask you each time. The same goes for commands that touch GitHub issues and pull requests.
> 
> **Why it's worth it:** the helper reads text written by other people. If a report ever tricked me into trying to post something publicly, this prompt is where you'd catch it. It doesn't rely on me noticing the trick.
> 
> **What it costs:**
> - `/ship-it` would pause once, and `/release` a few times.
> - Each helper pull request would pause about three times: push, open, merge.
> - If you walk away, the work waits for you at that prompt.
> - Harmless commands, like listing issues, would ask too. I …

### 8. 2026-12-28 14:51

**Robert:**
> yep this sound fine

**Claude:**
> I've rewritten [feedback-mcp.md](docs/tickets/feedback-mcp.md) with everything we decided. It's on a new branch, `feature/feedback-mcp-plan`, and nothing is committed or built yet.
> 
> | Ticket | Result |
> | --- | --- |
> | T0 | GitHub and Claude Code safety settings |
> | T1 | The limited key and read-only routes in the app |
> | T2 | Claude lists made-up reports on your computer |
> | T3 | **Claude reads real feedback from your live site** (the first good point to demo) |
> | T4 | Finding and creating issues, in the practice repo and then the real one |
> | T5 | Breaking it on purpose |
> | T6 | Evals and the finished README |
> 
> ## What I changed beyond our discussion
> Please check these four:
> 1. **The key now comes first, so there are seven tickets instead of six.** In the old order we'd have written an admin login for the helper, then deleted it a ticket later. Now the helper never holds an admin passwo …

**Files edited:** `docs/tickets/feedback-mcp.md` · **Commands run:** 4

### 9. 2026-12-28 14:57

**Robert:**
> okay we will start T0 in a new session if that is okay

**Claude:**
> Yes, a new session works well. The ticket file has everything it needs, so you won't have to explain any of this again.
> 
> To start, paste this:
> 
> > Start T0 in docs/tickets/feedback-mcp.md. Read the whole file first, then walk me through the GitHub settings one at a time.
> 
> **Where things stand:** the plan is saved but not committed, because you haven't asked me to. It's on the branch `feature/feedback-mcp-plan`. Stay on that branch for T0, and the plan and the safety settings can go up together as your first pull request.
> 
> If you use another session in this folder before then, it will be on this branch too, so have it switch to its own branch before it changes anything.
