---
session_id: 58ae0b92-643d-4589-9528-14165cd079cd
title: Feedback helper T3, before the live site
date: 2026-12-28
started: 22:59
branch: feature/feedback-mcp-t3
area: tooling
tags: [build, tooling, feedback-mcp, feedback, session-logs, security, guard-test]
issues: []
summary: Live player feedback stays out of the public session logs, and the Feedback form says an AI reads messages
turns: 2
stepped_in: false
last_uuid: c98f25be-c5cd-4cb6-b186-9d4a6e908ed9
---

# Feedback helper T3, before the live site

<!-- Claude fills the sections below with /log. area is one of: character-system, campaign-tools, encyclopedia, backend, tooling -->

## Summary

- Checked the T3 ticket against the code and reordered it: protections first, then the release, then the live key
- The log hook stops copying prompts, replies and titles once a session uses the live `feedback` server
- The Feedback form says an AI assistant reads the message; checked at phone, landscape, tablet and laptop sizes

## Where Claude struggled / where Robert stepped in

- Claude offered to commit before looking at the longer note in a browser. The check was done before the commit instead

## Decisions

- Players are told before the first live read, not after it
- POST answering 405 shows the routes are deployed; a 404 on GET looks the same before and after the release
- Cancelling is tested twice: the setting cleared, then the old key refused after a new one is set

## Open threads

- Next: merge, `/release` with the key settings blank, then the live key, the cancelling practice and the README
- The live server must be connected as exactly `feedback`, or its sessions are logged as usual
- A subagent's reading of live reports is not detected

## Turn log

<!-- Appended automatically after every response by .claude/hooks/session-log.mjs. Do not edit. -->

### 1. 2026-12-28 22:59

**Robert:**
> Start T3 in docs/tickets/feedback-mcp.md. Read the whole file first. The branch feature/feedback-mcp-t3 already exists. Show me your plan before doing anything.

**Claude:**
> I haven't changed anything yet. The ticket matches the code, but I'd change four things before connecting to the live site.
> 
> ## What I'd change
> 1. **Player feedback could end up on public GitHub.** The session-log hook copies up to 900 characters of each reply into `docs/sessions/`, which gets committed. Last night's log already holds the summary of the five sample reports, and live ones would be copied the same way. The existing filter catches things like emails, not players' names or messages.
> 2. **Players should be told first.** The ticket does this after the first live read. The Feedback form already says what gets sent, so I'd add the AI notice there and include it in the same release.
> 3. **A 404 doesn't prove the release worked.** The live site already answers 404 because the routes aren't there yet. A POST to the list address should change from 404 to 405 once they are; my local c …

**Commands run:** 8

### 2. 2026-12-29 00:58

**Robert:**
> yes this looks good. Lets start part A

**Claude:**
> Part A is built, with nothing committed. All 4,554 frontend tests pass. I also switched the session-log fix off briefly, and its new tests failed as they should.
> 
> ## What changed
> - **Session logs ([session-log.mjs](.claude/hooks/session-log.mjs)):** once a session uses the live `feedback` server, the log leaves out your prompts and my replies from that turn on. It says "not copied" instead, and the file is named "Live feedback session". Turns before that are kept, and `feedback-local` sessions log as usual.
> - **`/log` ([log.md](.claude/commands/log.md)):** for those sessions, it must not quote or summarize reports, or name any player, world, campaign or character.
> - **Feedback form ([FeedbackDialog.jsx](frontend/src/feedback/FeedbackDialog.jsx)):** the note above Send now ends with "An AI assistant helps sort feedback. It reads your message, including any names in it."
> - **Tests:** three …

**Commands run:** 4
