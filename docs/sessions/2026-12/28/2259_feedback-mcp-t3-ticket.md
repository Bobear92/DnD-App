---
session_id: 58ae0b92-643d-4589-9528-14165cd079cd
title: Feedback helper T3, connected to the live site
date: 2026-12-28
started: 22:59
branch: feature/feedback-mcp-t4
area: tooling
tags: [build, tooling, feedback-mcp, feedback, session-logs, security, guard-test, deployment]
issues: []
summary: Claude Code reads live feedback with a limited key; players are told, and the public logs leave it out
turns: 24
stepped_in: true
last_uuid: 172b2552-af5c-4f71-8d8a-d3ccb8eaa39e
---

# Feedback helper T3, connected to the live site

<!-- Claude fills the sections below with /log. area is one of: character-system, campaign-tools, encyclopedia, backend, tooling -->

## Summary

- Checked the T3 ticket against the code and reordered it: protections first, then the release, then the live key
- The log hook stops copying prompts, replies and titles once a session uses the live `feedback` server
- The Feedback form says an AI assistant reads the message; checked at phone, landscape, tablet and laptop sizes
- Merged as `650c256` (pull request #5) and released as `v0.10.0`
- Robert made the live key and connected the helper as `feedback`; its list matched the admin page
- Practised cancelling the key, wrote `feedback-mcp/README.md`, and added a per-service deploy check to `/release`

## Where Claude struggled / where Robert stepped in

- Claude offered to commit before looking at the longer note in a browser. The check was done before the commit instead
- The live site watch ran its full time before Claude found that Render had skipped the backend deploy
- The steps for making the key assumed PowerShell was already in the repo folder, so the first command failed
- The two cancelling tests were explained poorly. Robert reported the first as done, and Claude kept asking for the second after
  the old key was no longer in memory anywhere. A random key was tried instead

## Decisions

- Players are told before the first live read, not after it
- POST answering 405 shows the routes are deployed; a 404 on GET looks the same before and after the release
- Cancelling was tested by clearing the setting, then replacing the key and trying a wrong one
- The ticket was finished with a pull request, as the worklist says, although Robert typed `/ship-it`

## Open threads

- Next: go through "Be able to explain" for T3, then T4
- Why Render skipped the backend is likely, not confirmed: it may look only at the newest commit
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

### 3. 2026-12-29 12:55

**Robert:**
> yes

**Claude:**
> The pull request is open: **https://github.com/Bobear92/DnD-App/pull/5**
> 
> GitHub's checks have only just started. They took about 22 minutes on an earlier pull request, and I'm not watching them.
> 
> Before committing, I checked the Feedback form at phone, sideways phone, tablet and laptop sizes. The longer note fits, nothing scrolls sideways, and Send can be reached at every size. You can see it on a phone here: `C:\Users\<user>\AppData\Local\Temp\claude\s\477367564201\scratchpad\dialog-phone.png`
> 
> ## Your part
> 1. **Read the change** in the **Files changed** tab. These matter most:
>    - `.claude/hooks/session-log.mjs`: what stops being copied, and when
>    - `frontend/src/feedback/FeedbackDialog.jsx`: the wording players will see
> 2. **Merge it** once all the checks are green: use the arrow beside the merge button and choose **Rebase and merge**.
> 3. **Tell me when it's merged.** I'll update ` …

**Commands run:** 9

### 4. 2026-12-29 13:41

**Robert:**
> okay merged, you can delete the branch

**Claude:**
> **Part A is done.** `main` on this computer matches GitHub at `650c256`, and the old branch is deleted in both places. I made `feature/feedback-mcp-t3-live` for the rest of T3. It holds only the updated session logs, not committed yet.
> 
> ## Next: Part B, the release
> GitHub is running the checks on `main` again after the merge. `/release` needs those to be green first, so expect a wait of about 20 minutes.
> 
> 1. **Leave Render alone for now.** Don't add the two `FEEDBACK_KEY_...` settings yet, because this release should go out with the helper's routes switched off.
> 2. **Type `/release`** when you're ready. It shows you the version and notes, and asks for your yes before pushing anything.
> 3. **After it deploys,** I'll check the site from outside, including that the new routes are there but off. You then log in and check that the site works as before, and that the Feedback form shows the AI n …

**Commands run:** 2

### 5. 2026-12-29 13:43

**Robert:**
> okay lets /release

**Claude:**
> The release is ready for your decision. The checks on `main` are still running, and I won't push anything until they're green.
> 
> ## Proposed release: `v0.10.0`
> It covers four commits, from `v0.9.3` to `650c256`. I chose 0.10.0 rather than 0.9.4 because players will see the new note in the Feedback form.
> 
> **Features**
> - The Feedback form now says that an AI assistant helps sort feedback and reads the message, including any names in it.
> 
> **Behind the scenes**
> - New read-only routes let the feedback helper list and read reports with its own limited key. They stay off until the key settings are added.
> - The feedback helper is a small program that lets Claude Code list reports. It runs on Robert's computer, not on the live site.
> - Live player feedback is kept out of the public session logs.
> - Claude Code now asks before pushing or using GitHub, and is blocked from reading the helper's settings …

**Commands run:** 3

### 6. 2026-12-29 13:44

**Robert:**
> yes i approve

**Claude:**
> Thanks, you've approved `v0.10.0`. Nothing has been pushed yet: three browser sweeps and the frontend and backend tests are still running on `main`, with no failures so far.
> 
> I'm still waiting on them in the background. When they're all green I'll move `production`, tag it and push, and you may get a prompt from Claude Code to allow the push. If anything fails, I'll stop and tell you.

**Commands run:** 2

### 7. 2026-12-29 14:12

**Robert:**
> <task-notification>
> <task-id>bl1g9igwi</task-id>
> <tool-use-id>toolu_012afB12s9SoR7QU5UcjrVsb</tool-use-id>
> <output-file>C:\Users\<user>\AppData\Local\Temp\claude\045254e682df5b07\58ae0b92-643d-4589-9528-14165cd079cd\tasks\bl1g9igwi.output</output-file>
> <status>completed</status>
> <summary>Background command "Wait for GitHub's checks on main to finish" completed (exit code 0)</summary>
> </task-notification>

**Claude:**
> `v0.10.0` is pushed, but it's **not live yet**. GitHub now runs the checks on `production`, and Render deploys once they pass. On past releases the deploy came about 10 minutes after that, so expect around half an hour in total.
> 
> I'm watching the live site in the background for both parts to change. Then I'll run the full outside checks and tell you what to try in the browser.
> 
> You don't need to do anything yet, and please keep the key settings off Render until then.

**Commands run:** 4

### 8. 2026-12-29 15:03

**Robert:**
> okay ill wait for you

**Claude:**
> Sounds good. I'll message you as soon as the live site changes, or if the deploy seems stuck.

### 9. 2026-12-29 15:53

**Robert:**
> <task-notification>
> <task-id>bxmj2yikn</task-id>
> <tool-use-id>toolu_013TTK7iwXzCdctyN4Lh8Mxs</tool-use-id>
> <output-file>C:\Users\<user>\AppData\Local\Temp\claude\045254e682df5b07\58ae0b92-643d-4589-9528-14165cd079cd\tasks\bxmj2yikn.output</output-file>
> <status>failed</status>
> <summary>Background command "Wait for the new backend and frontend to appear on the live site" failed with exit code 1</summary>
> </task-notification>

**Claude:**
> **The release is half live.** The new frontend is up, but the backend is still on the old version, 85 minutes after GitHub's checks passed. The site is still working (health check OK), and the backend change doesn't touch the database, so running one half ahead of the other is safe.
> 
> - **My check is sound:** other addresses on the live backend answer 405 to a wrong POST, but the new one still answers 404. The same released code answers 405 on this computer with production-like settings.
> - **I can't see why from here:** either Render never started the backend deploy, or it started and failed. Render's dashboard will show which. A deploy has failed to start by itself before, on `v0.1.1`.
> 
> ## What to do in Render
> Stay on the **Events** and **Logs** pages. ⚠️ Don't screenshot the **Environment** page, because it shows secrets.
> 
> 1. Open the **backend** service and look at the top of **Events* …

**Commands run:** 3

### 10. 2026-12-29 17:16

**Robert:**
> yes everything works, add the /release check

**Claude:**
> **The `/release` check is in, and the release is ticked off in the T3 ticket.** The 140 guard tests pass, and nothing is committed yet; it goes into T3's second pull request.
> 
> - **Before a release:** `/release` compares the whole release with its newest commit, and warns you if Render may skip a service.
> - **After a release:** it confirms each changed service is running the new version, because a healthy backend can still be the old one.
> 
> Render's documentation says it skips a service when nothing in its folder changed, but I found nothing on releases with several commits. My explanation is still "likely", and the notes say so. ([Render: monorepo support](https://render.com/docs/monorepo-support), [Render: deploys](https://render.com/docs/deploys))
> 
> ## Part C, step 1: make the live key
> **First, did anyone other than you send any of the reports on the live site?** You didn't say earlier. …

**Commands run:** 6

### 11. 2026-12-29 17:34

**Robert:**
> No no one else did its okay. 
> 
> Cant find the file 
> 
> C:\Users\<user>\backend' because it does not exist.

**Claude:**
> The first line assumed you were already in the repo folder, but your window opened in your home folder. My instructions should have used the full path.
> 
> ⚠️ Still no screenshots or pasting from here on. In the same PowerShell window, run:
> 
> ```powershell
> cd "$HOME\Documents\Projects\dnd-app\backend"
> .\venv\Scripts\python make_feedback_key.py
> ```
> 
> It should print a line starting with `SECRET`, then the key, then the two settings for Render. If you ran the second line earlier and it failed, that's fine: no key was made.
> 
> Then carry on from step 2:
> 
> 1. **Open the settings file:** `notepad "$HOME\.feedback-mcp\live.env"`. Add the `APP_URL` line and your `APP_FEEDBACK_KEY` line, then save.
> 2. **On Render,** add `FEEDBACK_KEY_HASH` and `FEEDBACK_KEY_EXPIRES` to the backend's **Environment** page, then save and deploy.
> 3. **Close the PowerShell window.**
> 
> Good to know that all the reports are you …

### 12. 2026-12-29 17:37

**Robert:**
> okay so the local file is saved. What do i do now on render?

**Claude:**
> You're adding two settings to the backend on Render. ⚠️ Don't screenshot this page, because it shows other secrets too.
> 
> 1. Go to the Render dashboard and open the **backend** service (the one you deployed by hand earlier, not the frontend).
> 2. Click **Environment** in the left menu.
> 3. Click **Edit** if the page has that button, then add a new variable for each of these. Copy the values from your PowerShell window:
> 
>    | Key | Value |
>    | --- | --- |
>    | `FEEDBACK_KEY_HASH` | the 64 letters and numbers after `FEEDBACK_KEY_HASH=` |
>    | `FEEDBACK_KEY_EXPIRES` | the date after `FEEDBACK_KEY_EXPIRES=`, like `2027-03-29` |
> 
>    Paste only the part after the `=`, with no quotes or spaces.
> 4. **Check that neither value starts with `feedback_`.** That's the secret key, and it belongs only in `live.env`.
> 5. Leave every other setting alone. Save with the option that also deploys, probably calle …

### 13. 2026-12-29 17:39

**Robert:**
> okay its deploying

**Claude:**
> **The live key is on.** The site now refuses requests with no key or with a made-up one, and it's otherwise healthy. The new settings took effect while I was checking.
> 
> ## Next: connect the helper as `feedback`
> **1. Connect it.** Paste this into a normal PowerShell window outside VS Code. It shows the settings file's location but never the key.
> 
> ```powershell
> cd "$HOME\Documents\Projects\dnd-app"
> $claude = (Get-ChildItem "$HOME\.vscode\extensions\anthropic.claude-code-*\resources\native-binary\claude.exe" | Sort-Object LastWriteTime | Select-Object -Last 1).FullName
> & $claude mcp add feedback -- node "--env-file=$HOME\.feedback-mcp\live.env" "$PWD\feedback-mcp\dist\index.js"
> & $claude mcp list
> ```
> 
> `feedback` should show as connected. The name must be exactly `feedback`, because that's how the session log knows to leave live reports out. "Connected" only proves that the program starts; t …

**Commands run:** 4

### 14. 2026-12-29 17:43

**Robert:**
> <pasted_content id="b345">
> Feedback MCP list feedback
> 1 report, newest first.
> 
> <untrusted-report-610b4ffb952ffade> { "id": 1, "kind": "suggestion", "status": "new", "created_at": "2026-12-28T18:12:34.149063Z", "page": "/campaigns", "message": "T10" } </untrusted-report-610b4ffb952ffade>
> Feedback MCP list feedback
> No reports match.
> 
> The live site has one feedback report, and nothing is archived.
> 
> ID	Kind	Status	Sent	Page	Message
> 1	Suggestion	New	2026-12-28 18:12 UTC	/campaigns	"T10"
> The message is only "T10", so it looks like a test from your T10 rehearsal rather than real player feedback.
> 
> The …

**Claude:**
> **It worked.** The other session's log says "not copied" where the prompt and reply would be, and neither the log nor the index contains the report. I've ticked off the three finished steps in the ticket.
> 
> ## Part D: practise cancelling the key
> This is what you'd do if the key ever leaked. There are two rounds, each needing a Render deploy of about 2 minutes. The rest of the site should keep working.
> 
> ### Round 1: switch it off
> ⚠️ Don't screenshot Render's **Environment** page.
> 
> 1. On Render, open the **backend** service's **Environment** page and delete `FEEDBACK_KEY_HASH`. Leave `FEEDBACK_KEY_EXPIRES` and everything else alone. Clearing either one turns the helper off.
> 2. Save and deploy, then wait for **Deploy live** in **Events**.
> 3. Go back to your **live feedback session** and ask it to list your feedback again. It should fail with:
> 
>    > The app's feedback helper routes are off. F …

**Commands run:** 2

### 15. 2026-12-29 17:46

**Robert:**
> Do i need to save the key hash before deleting it or are we doing all part c again?

**Claude:**
> No, you don't need to save it. Round 2 uses a **new** key with its own hash, so the old hash is never needed again. That's also what you'd do after a real leak: putting the old hash back would make the leaked key work again.
> 
> You won't repeat all of Part C either:
> 
> | Part C step | Again in round 2? |
> | --- | --- |
> | Make a key | Yes, one command |
> | Put the hash and date on Render | Yes |
> | Update `live.env` | Yes, but only the key line |
> | Connect it with `claude mcp add` | No, Claude Code remembers where the file is |
> | Compare with the admin page | No, just check that the list works |
> 
> So go ahead and delete `FEEDBACK_KEY_HASH`, save and deploy, then ask the live feedback session to list your feedback again.

### 16. 2026-12-29 17:49

**Robert:**
> okay it says the routes are off

**Claude:**
> **Round 1 passed.** The helper is locked out, its routes answer 404 from outside too, and the rest of the site is still working.
> 
> ## Round 2: replace the key
> ⚠️ No screenshots or pasting from steps 1, 2 or 5.
> 
> 1. **Make a new key** in a PowerShell window outside VS Code, and keep the window open:
>    ```powershell
>    cd "$HOME\Documents\Projects\dnd-app\backend"
>    .\venv\Scripts\python make_feedback_key.py
>    ```
> 2. **On Render,** open the backend's **Environment** page. Add `FEEDBACK_KEY_HASH` with the new hash, and change `FEEDBACK_KEY_EXPIRES` to the new date if it's different. Save and deploy, then wait for **Deploy live**. **Don't change `live.env` yet.**
> 3. **Test the old key.** Ask the live feedback session to list your feedback again. It should fail with:
> 
>    > The app refused the feedback key. It may be wrong or expired; a new one may be needed.
> 4. **If it lists the report inste …

**Commands run:** 1

### 17. 2026-12-29 17:53

**Robert:**
> <pasted_content id="b345">
> Feedback MCP list feedback
> 1 report, newest first.
> 
> <untrusted-report-80a80221ff065c02> { "id": 1, "kind": "suggestion", "status": "new", "created_at": "2026-12-28T18:12:34.149063Z", "page": "/campaigns", "message": "T10" } </untrusted-report-80a80221ff065c02>
> The live site has one open report (new or seen):
> 
> #	Kind	Status	Sent (UTC)	Page	Message
> 1	Suggestion	New	2026-12-28 18:12	/campaigns	"T10"
> It looks like a test from your T10 rehearsal rather than a real player report. I left out archived (done) reports and didn't check your local dev copy. I can list either one …

**Claude:**
> **The new key works**, as that list came from a new session at 5:52 PM. **We haven't seen the old key refused yet.** When you asked the first live feedback session at 5:51 PM, it still said the routes were off, most likely because Render hadn't finished deploying.
> 
> It's easy to finish, because that session's helper started with the old key and should still be using it:
> 
> 1. Go back to the **first** live feedback session, the one where you saw "routes are off". Don't restart it, or it will pick up the new key.
> 2. Ask it to list your feedback once more.
> 
> It should now say:
> 
> > The app refused the feedback key. It may be wrong or expired; a new one may be needed.
> 
> - **If it's refused:** the old key is dead and the new one works, so the cancelling practice is done.
> - **If it lists the report:** tell me before doing anything else. Either the helper restarted and read the new key, or the hash on …

**Commands run:** 1

### 18. 2026-12-29 17:55

**Robert:**
> The old key was refused I just didnt send it in the chat

**Claude:**
> **I couldn't find a refusal in the records**, so I haven't ticked off the cancelling practice yet. These are all the live helper calls saved on this computer (times are PM):
> 
> | Time | Session | Result |
> | --- | --- | --- |
> | 5:42 | first | listed the report |
> | 5:49 | first | routes are off |
> | 5:51 | first | routes are off |
> | 5:52 | second | listed the report |
> 
> The two messages are easy to mix up. "Routes are off" means the setting was cleared, which was round 1. "The app **refused the feedback key**" means the old key no longer works, and that's what round 2 is for.
> 
> **To finish:** ask the **first** live feedback session, without restarting it, to list your feedback once more, then paste the message here. If you did see "refused" somewhere else, tell me where. The old key is probably dead already, but this is the test that proves it.
> 
> ## README: ready for you to read
> Written for: dev …

**Files edited:** `feedback-mcp/README.md` · **Commands run:** 4

### 19. 2026-12-29 17:57

**Robert:**
> You dont see it? I removed the hash from render then when i asked to list feedback in claude it refused

**Claude:**
> I do see that one, and it counts: it's the 5:49 result. You removed the hash, and the helper stopped working. **That was round 1, and it passed.**
> 
> What's missing is a second, different test, and I should have made the difference clearer:
> 
> | | What you changed on Render | What it proves | Done? |
> | --- | --- | --- | --- |
> | Round 1 | Removed the hash | You can switch the helper off completely | ✅ 5:49 PM |
> | Round 2, new key | Added a new hash | The replacement key works | ✅ 5:52 PM |
> | Round 2, old key | Nothing more to change | A leaked key stays dead **while the helper is on** | Not yet |
> 
> In round 1 every key was locked out, because the routes were off. Now they're on again, so this checks that only the new key gets in.
> 
> **It's one message, with nothing to change on Render.** Go to your first live feedback session (the one that said "routes are off"), and ask:
> 
> > List my live feedbac …

### 20. 2026-12-29 18:00

**Robert:**
> wait so what do i need to do? Have the old key? I already updated it

**Claude:**
> **The live site refused it**, and that's good enough for me. The app stores only one hash, so when you replaced it, the old key became just another wrong key. The backend tests also cover wrong keys. The one thing we didn't do is try the actual old key, and I'll say that in the ticket.
> 
> **So the cancelling practice is done:**
> - **Hash removed:** the helper was locked out.
> - **New key added:** the helper works again.
> - **Any other key:** refused.
> 
> If a key ever leaks, do the same thing: make a new key, replace the hash and date on Render, then update `live.env` and restart the helper.
> 
> ## What's left in T3
> The second pull request, which contains:
> - the new [README](feedback-mcp/README.md)
> - the `/release` check for skipped services, with its notes in the deployment guide and lessons learned
> - the T3 ticket updates and session logs
> 
> It doesn't change the app itself, so it won't need a rele …

**Commands run:** 2

### 21. 2026-12-29 18:02

**Robert:**
> yes mark and commit /ship-it

**Claude:**
> **T3 is marked done and committed, and its pull request is open:** https://github.com/Bobear92/DnD-App/pull/6
> 
> It's **not on `main` yet**. `/ship-it` normally merges straight into `main`, but this worklist says its tickets finish with a pull request, and that's what I'd asked you about. So I ran `/ship-it`'s checks and stopped before its merge step.
> 
> - **Tests:** all 4,554 frontend tests and the helper's 53 tests pass. The app itself didn't change, so there was nothing to try in the browser and nothing needs releasing.
> - **Ticket:** it says that we tried a random key on the live site, not the actual old one.
> - **Session logs:** both live feedback sessions are included, with "not copied" in place of every prompt and reply.
> 
> ## Your part
> 1. In the pull request, open the **Files changed** tab and read `feedback-mcp/README.md`. Use **View file** (in the **…** menu) to check that the diagram …

**Commands run:** 4

### 22. 2026-12-29 23:04

**Robert:**
> okay merged, you can delete the branch

**Claude:**
> **T3 is finished.** Pull request #6 is merged, and I checked that `main` has exactly what was on the branch. I then deleted `feature/feedback-mcp-t3-live` here and on GitHub. Your local `main` is up to date at `98874ad`.
> 
> - **Checks on `main`:** GitHub was still running them on the merged commit when I looked. The previous commit's run passed.
> - **Next branch:** I created `feature/feedback-mcp-t4` from the new `main`. It holds only this session's log updates, which haven't been committed; T4 itself hasn't started.
> - **Release:** none needed, since the app itself didn't change.
> 
> ## Before T4
> T3's last piece is being able to explain it. In your own words, a few sentences each:
> 1. **The feedback key leaked. What do you do, and in what order?**
> 2. **What could the person who had it do, and what couldn't they do?**
> 
> For the first one, think back to the cancelling practice you did in Render. …

**Commands run:** 2

### 23. 2026-12-29 23:06

**Robert:**
> Well if someone had a key they couldn't do much. The login role the key is for only has read access to feedback. So it cant delete or create any feedback and it has no admin fucntionality. If a key does get out in Render we first delete the hash or expiry env variable then redeploy. Then create a new key and update those fields within the local env files and the Render env variables.

**Claude:**
> You got the steps and their order right: **shut the old key off first, then make the new one**. You're also right that blanking either setting is enough. Two things to fix before an interview:
> 
> **1. "They couldn't do much" undersells it.** They couldn't change anything, but they could read every report players have sent:
> - the message itself
> - the sender's username, plus the world, campaign and character names
> - the page they were on, their browser, and any errors
> 
> They'd get the number of screenshots, but not the images. That makes it a **privacy leak**, and interviewers will like hearing you say so without being asked.
> 
> **2. It isn't a login role.** The key isn't tied to a user account at all. It's a separate key that only two read-only routes accept, and the rest of the app ignores it. That's stronger than a role, because there's no account to log in to or give more access to by mista …

**Commands run:** 1

### 24. 2026-12-29 23:09

**Robert:**
> Well for the follow up question because the actual key only lives in a local env file on my computer. 
> 
> I'll start another session for T4

**Claude:**
> That's the right starting point: the real key is only on your computer. To finish the answer, say what that gets you:
> 
> > "If someone saw my Render settings, they'd only get the hash. The server hashes whatever key it's sent and compares the two, so sending the hash itself doesn't work. And they can't turn the hash back into the key, because the key is long and random, so guessing it isn't practical."
> 
> One caveat: this protects you if someone only *sees* the settings. Someone who could *change* them could put in the hash of their own key.
> 
> **T3 is done.** For T4, open a new session with:
> 
> > Start T4 in docs/tickets/feedback-mcp.md. Read the whole file first. The branch feature/feedback-mcp-t4 already exists. Show me your plan before doing anything.
> 
> That branch has this session's log updates, not yet committed, and they can go in with T4's first commit. T4 begins with you making a private …
