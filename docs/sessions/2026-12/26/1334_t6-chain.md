---
session_id: b12b599d-d922-4d87-90e5-2340a52e68bb
title: Production-ready T6 — sign-up code
date: 2026-12-26
started: 13:34
branch: main
area: backend
tags: [build, auth, security, deployment, e2e-sweep, worldbuilding-demo]
issues: []
summary: SIGNUP_CODE - no account without the code; wrong codes limited per IP; form asks only when needed
turns: 6
stepped_in: false
last_uuid: 31887a4e-0e3f-4352-8e29-7433014b3cf1
---

# Production-ready T6 — sign-up code

<!-- Claude fills the sections below with /log. area is one of: character-system, campaign-tools, encyclopedia, backend, tooling -->

## Summary

- `SIGNUP_CODE` (blank = open): `GET /api/auth/signup` says whether a code is needed; `POST /register` checks it first (403), 10 wrong per IP in 15 min → 429.
- Register form in `Login.jsx` shows the field only when needed, or after a 403 if the first question got no answer.
- pytest and the e2e stack pinned to open sign-up; `E2E_SIGNUP_CODE` runs the stack with a code.
- Checked in Chromium, WebKit and Firefox at five sizes: wrong code refused, right code signs in.

## Where Claude struggled / where Robert stepped in

- Robert asked whether the session was stuck: the full pytest run was chained into one silent command (39 min, slowed by other checks). Should have run the new test file first and said how long the full suite takes.
- The first full `npm test` ran beside pytest and had 5 failures (load timeouts in branchGuards and Login); clean when re-run.
- The first browser check hit the dev server cold with three engines at once; two timed out. Warm it up first.
- Full-page WebKit screenshots on this PC are cropped by the 125% display scale; not a layout bug.

## Decisions

- The code is checked before the email/username, so nobody without it can learn which accounts exist.
- The limit is per IP alone (a guesser can change the email); a blank code is not counted as a guess.
- The code is case-sensitive; surrounding spaces are ignored.

## Open threads

- `start.sh` uses `--forwarded-allow-ips='*'`, so uvicorn trusts the first X-Forwarded-For entry: per-IP limits (login too) may be dodged with a fake header. Check what Render does with a client-sent header before players join.
- T7 sets a long random `SIGNUP_CODE` in production.

## Turn log

<!-- Appended automatically after every response by .claude/hooks/session-log.mjs. Do not edit. -->

### 1. 2026-12-26 13:34

**Robert:**
> Lets start T6 here as we have the chain going on in another session

**Claude:**
> T6 is the sign-up code in the production-ready list. The other session is on T1–T3, which are dashboard steps, so the two don't overlap in code.

**Commands run:** 11

### 2. 2026-12-26 13:43

**Robert:**
> Everything okay? You have been here for like 10 mins.

**Claude:**
> The docs are updated. I'm holding the browser check until both test runs finish, because extra load on the machine can make tests fail by timing out. I'll pick it up as soon as they're done.

**Commands run:** 4

### 3. 2026-12-26 13:47

**Robert:**
> <task-notification>
> <task-id>bcem3ihlf</task-id>
> <tool-use-id>toolu_01MdPNLWhX3kRVZ1pti1UF5H</tool-use-id>
> <output-file>C:\Users\<user>\AppData\Local\Temp\claude\045254e682df5b07\b12b599d-d922-4d87-90e5-2340a52e68bb\tasks\bcem3ihlf.output</output-file>
> <status>failed</status>
> <summary>Background command "Set-Location C:\Users\<user>\Documents\Projects\dnd-app\frontend; npm test 2&gt;&amp;1 | Select-Object -Last 40; npx eslint src/auth | Select-Object -Last 15" failed with exit code 1</summary>
> </task-notification>

**Claude:**
> That's only a screenshot problem: WebKit crops full-page captures on this PC's 125% display scaling, and even a bare test page gets cut to 288px. The form itself fits in all three engines.
> 
> Two things are left: the backend results, then a clean full frontend run. I'll start the frontend run once the backend finishes, so they don't slow each other down again.

**Commands run:** 7

### 4. 2026-12-26 14:14

**Robert:**
> <task-notification>
> <task-id>bp23zjits</task-id>
> <tool-use-id>toolu_01CrCnHyijMYa3hV7k3viQFF</tool-use-id>
> <output-file>C:\Users\<user>\AppData\Local\Temp\claude\045254e682df5b07\b12b599d-d922-4d87-90e5-2340a52e68bb\tasks\bp23zjits.output</output-file>
> <status>completed</status>
> <summary>Background command "cd /c/Users/<user>/Documents/Projects/dnd-app; cat &gt; "$TEMP/t6.py" &lt;&lt;'EOF'
> import re,io
> def sub(path, *pairs):
>     s=open(path,encoding='utf-8',newline='').read(); crlf='\r\n' in s; s=s.replace('\r\n','\n')
>     for a,b in pairs:
>         assert s.count(a)==1,(path,a,s.count(a)); s=s.r …

**Claude:**
> T6 is built and tested: with a sign-up code set on the server, nobody can create an account without it. It's on `feature/signup-code`, not committed.
> 
> **How it works**
> - **Setting it:** the code goes in `SIGNUP_CODE` on the backend. Left blank, anyone can sign up, so your local setup is unchanged.
> - **Register page:** the "Sign-up code" field only appears when the server needs a code. Capital letters matter; stray spaces around the code don't.
> - **Privacy:** the code is checked before the email, so someone without it can't find out who has an account.
> - **Guessing:** 10 wrong codes from one connection in 15 minutes blocks further tries for a while, even with the right code.
> - **Existing accounts:** changing the code never affects them.
> 
> **What I checked**
> - **Tests:** all 4,519 frontend tests pass, and so does the backend suite (1,814 passed, 1 skipped).
> - **In the browser:** in Chrome, …

**Commands run:** 2

### 5. 2026-12-26 14:34

**Robert:**
> /ship-it

**Claude:**
> Everything is ready to commit, but `/ship-it` needs your OK on the phone screen before I push. Nothing is committed or pushed yet.
> 
> **Gates**
> - **Frontend:** all 4,519 tests pass, and the build succeeds.
> - **Backend:** 1,814 tests passed and 1 skipped, and that code hasn't changed since. The feat check also passes.
> - **Responsive:** 5 login views swept, 0 overflow. The register form also fits at all five sizes in the Chrome, Safari and Firefox engines.
> - **Docs and session log:** done.
> 
> **Phone screenshots (360px)**
> - **Register, with the new field:** `C:\Users\<user>\AppData\Local\Temp\claude\s\866653611016\scratchpad\chromium-phone.png`
> - **Login, no visible change:** `C:\Users\<user>\Documents\Projects\dnd-app\frontend\e2e\screenshots\slot-0\phone\anon\` (the sweep's folder)
> 
> The new "Sign-up code" box sits under Password, with the hint "Your Game Master gives you this. Capital letters …

**Commands run:** 3

### 6. 2026-12-26 15:39

**Robert:**
> yes we will QA phone stuff later after the site is user ready. Itll be fine for now.

**Claude:**
> **T6 is shipped.** It's on `main` as `38add38` and pushed, and the feature branch is deleted. T5's GitHub run passed. T6's hadn't shown up yet when I looked; the last one took about 30 minutes, and I'm not watching this one.
> 
> The live site hasn't changed. Sign-up stays open there until T7 releases this and sets `SIGNUP_CODE`.
> 
> **For the T1–T3 session:**
> - **It can edit files now.** T6 is done with the folder, so that session can make its list of doc updates, starting from a new branch.
> - **Keep its log private.** The log (`1333_production-ready-tickets-t1-t3-walkthrough.md`) is still uncommitted on your PC. You can paste this there:
> 
> > T6 is on main, so you can branch and edit files now. Don't commit your session log as it is: the repo is public and the log covers my Gmail name and my password and two-factor setup. Trim those parts first, or leave it out.
> 
> **Before players join:** check …

**Commands run:** 2
