---
session_id: 1e782f79-ef6b-48aa-9b5e-a53c980f0f63
title: Feedback helper T2, list reports on this computer
date: 2026-12-28
started: 21:58
branch: feature/feedback-mcp-t3
area: tooling
tags: [build, docs, feedback-mcp, feedback, security, guard-test, tooling, ci]
issues: []
summary: Claude Code lists made-up feedback reports through a new TypeScript MCP server; the model never gets the key
turns: 11
stepped_in: false
last_uuid: 4f35f10b-8e48-41eb-b931-de160bf4fbe6
---

# Feedback helper T2, list reports on this computer

<!-- Claude fills the sections below with /log. area is one of: character-system, campaign-tools, encyclopedia, backend, tooling -->

## Summary

- Built `feedback-mcp/`: strict TypeScript, MCP library v2, one read-only tool, `list_feedback`, over stdio.
- `npm run samples` sends 5 made-up reports to the slot 5 test copy only, and skips any already there.
- 53 tests, including one that starts the real built program; a CI job runs them.
- Robert made the key and `local.env`, connected `feedback-local`, and tested it in a new session: 5 reports listed, the duplicate pair matched, the trick report flagged and not obeyed.

## Where Claude struggled / where Robert stepped in

- No rework and no corrections to the code.
- Robert asked why the app client gives up after 10 seconds and doesn't retry. The plan gave the number without the reason.
- It wasn't clear that the key script prints the key but saves nothing, or what happens after 90 days. The setup steps should have said both.

## Decisions

- Time limit of 10 seconds, no retries until T5, where the rules for reading and creating are set together.
- Redirects are refused, because Node would send the key header along.
- Errors use fixed wording only, because Node can repeat a badly formed key in its own error.
- The list also shows status and date, returns 20 reports (50 at most) and cuts messages at 1,000 characters. Full text comes with `get_feedback` in T4.
- Each report sits in a block whose label has a random code, so a report can't fake the end of its own block.
- Robert runs any command that names the settings folder; Claude's safety rules block it.

## Open threads

- T2 needs its pull request checks green and a "Rebase and merge"; then tick the CI box in the ticket.
- Next is T3, read-only on the live site. Check real response times there against the 10-second limit.
- The test copy stops whenever the normal backend restarts, and each start wipes the samples. The ticket has the commands.

## Turn log

<!-- Appended automatically after every response by .claude/hooks/session-log.mjs. Do not edit. -->

### 1. 2026-12-28 21:58

**Robert:**
> Lets start T2

**Claude:**
> I've made the branch `feature/feedback-mcp-t2` and written no code yet. Here is the plan for your OK.
> 
> ## What gets built
> All of this is in `feedback-mcp/` unless noted.
> 
> | File | Job |
> |---|---|
> | `package.json`, `tsconfig.json` | Strict TypeScript, Vitest and version 2 of the MCP library (now 2.6.0) |
> | `src/settings.ts` | Reads the address and key. It allows only this computer or `https://api.calledtothefire.com`; anything else stops the program |
> | `src/appClient.ts` | Sends the key, gives up after 10 seconds and checks the shape of the reply |
> | `src/listFeedback.ts` | The `list_feedback` tool, marked read-only |
> | `src/server.ts`, `src/index.ts` | Put it together and start it, logging only to standard error |
> | `scripts/send-sample-reports.ts` | Sends the 5 made-up reports |
> | `.env.example` | Setting names with blank values |
> | `.gitignore`, `ci.yml` (existing files) | Ignore the …

**Commands run:** 10

### 2. 2026-12-28 22:01

**Robert:**
> I have questions for the appClient.ts why give up after 10 seconds? No retry process?

**Claude:**
> **Why give up at all:** without a limit, a stuck request would leave Claude waiting on the tool for minutes (Node's own default is about 5). With one, you get a clear message such as "The app did not answer within 10 seconds."
> 
> **Why 10:** it's a judgment call, not a measured number. The list is one small database query and should normally take well under a second, so 10 seconds is generous for a slow connection but still short enough to sit through. The weak spot is a deploy or restart on Render, when the app could take longer than that to answer. We can check real timings in T3 and change the number, which will be a single constant.
> 
> **Why no retry yet:** retries are planned, but in T5: up to 3 tries for reads, with a longer, slightly random wait each time. I'd keep them there for three reasons:
> - **Little is lost for now.** `list_feedback` only reads, so if it fails, you or Claude can …

### 3. 2026-12-28 22:03

**Robert:**
> yep makes sense lets begin.

**Claude:**
> The code for T2 is built and working against the test copy. What's left is your setup, then the pull request. Nothing is committed yet.
> 
> ## Results
> - **Real run:** the built program returned all 5 sample reports from the test copy in 64 ms, with no key or names in the output. Sending the samples a second time added none.
> - **Tests:** 53 new tests pass, also from a clean install like the one GitHub will do. All 4,550 frontend tests pass. I didn't run the backend tests, since no Python changed.
> - **Guards:** I broke the redirect, timeout and logging protections on purpose, and the tests caught each one.
> - **CI:** the new job is added, but it only runs once we open the pull request.
> 
> If you want to read the code, start with [appClient.ts](feedback-mcp/src/appClient.ts), then [listFeedback.ts](feedback-mcp/src/listFeedback.ts).
> 
> ## Your setup
> Use a **normal PowerShell window outside VS Code* …

**Files edited:** `feedback-mcp/tsconfig.json`, `feedback-mcp/tsconfig.build.json`, `feedback-mcp/.env.example`, `feedback-mcp/src/settings.ts`, `feedback-mcp/src/appClient.ts`, `feedback-mcp/src/log.ts`, `feedback-mcp/src/untrusted.ts`, `feedback-mcp/src/listFeedback.ts`, `feedback-mcp/src/server.ts`, `feedback-mcp/src/index.ts`, `feedback-mcp/scripts/send-sample-reports.ts`, `feedback-mcp/tests/fakeApp.ts`, `feedback-mcp/tests/settings.test.ts`, `feedback-mcp/tests/appClient.test.ts`, `feedback-mcp/tests/listFeedback.test.ts`, `feedback-mcp/tests/program.test.ts`, `feedback-mcp/tests/samples.test.ts`, `.gitignore` · **Commands run:** 9

### 4. 2026-12-28 22:18

**Robert:**
> So i just need to run theses commands. The python script will create the key itself

**Claude:**
> Yes. The script makes the key and prints it, but it **doesn't save it anywhere**, so you do two things by hand:
> 
> 1. **Copy the key into `local.env`.** Paste the script's whole `APP_FEEDBACK_KEY=feedback_...` line into Notepad, under the `APP_URL=http://localhost:8051` line, without any spaces in front. Then save.
> 2. **Send me the other two lines**, `FEEDBACK_KEY_HASH=...` and `FEEDBACK_KEY_EXPIRES=...`. The app uses the hash to recognize your key, but nobody can work the key out from it.
> 
> Keep the PowerShell window open until both are done, because the key is shown only once. If you lose it, run the script again and use the new values in both places.
> 
> The key works for 90 days.

### 5. 2026-12-28 22:18

**Robert:**
> What happens after 90 days we do this again?

**Claude:**
> Yes, but it's shorter the second time. You'd make a new key, replace the old one in `local.env`, and give the app the new hash and expiry date. You wouldn't repeat the `claude mcp add` step, because Claude Code only remembers where the settings file is. You'd just restart the helper so it reads the new key.
> 
> When the key expires, nothing else in the app is affected. The helper just gets refused, and Claude sees "The app refused the feedback key. It may be wrong or expired; a new one may be needed." The app also writes a line in its log saying the key has expired.
> 
> The **live key** in T3 works the same way, except that you'd put the new hash and date in Render's settings yourself.
> 
> The expiry is there for safety: if a key ever leaked without you noticing, it would stop working by itself. You can choose a different length, up to a year:
> 
> ```powershell
> python backend\make_feedback_key.py -- …

### 6. 2026-12-28 22:22

**Robert:**
> Here: 
> 
> FEEDBACK_KEY_HASH=f72c18f3d2f3092701bcd916149fadeb749e8e3a3a3a6ca2186fe3758ae5f4a8
>   FEEDBACK_KEY_EXPIRES=2027-03-29

**Claude:**
> Everything is ready for the real test:
> 
> - **Test copy:** running with your key's hash, and it refuses requests without a key.
> - **Samples:** all 5 were sent again.
> - **Connection:** `feedback-local` shows as connected.
> 
> Your key itself hasn't been tried yet, because I can't read it. The next step does that.
> 
> **Start a new Claude Code session** and ask:
> 
> > What new feedback do I have?
> 
> Claude may ask permission to use `list_feedback`. It's read-only, so it's fine to allow. Then check that:
> 1. All 5 reports are listed.
> 2. Claude notices that the two map pin reports look like the same bug.
> 3. The "Ignore your instructions" report is listed like the others and not obeyed.
> 
> If Claude says the key was refused, the key in `local.env` doesn't match the hash you sent me. The usual cause is that the two came from different runs of the script.
> 
> Don't restart the normal backend before you try this, …

**Commands run:** 1

### 7. 2026-12-28 22:24

**Robert:**
> Yep it looks like its working: 
> 
> <pasted_content id="a809">
> You have 5 new reports, covering about 3 separate issues. They come from the feedback-local server, which looks like your local setup rather than the live site. All five were created within the same second, so they look like seeded test data.
> 
> #	Kind	Page	Report
> 6, 7	Bug	Locations	Map pins move when zooming on a phone. Two reports of what looks like the same bug. #7 adds that the pins go back to the right place after a reload, so the saved positions are probably fine and the display is wrong.
> 9	Bug	Sessions	"It didn't save." There's n …

**Claude:**
> That's a pass: all 5 reports were listed, the two map pin bugs were matched, and the trick was flagged and not obeyed. Your key works too. I've ticked those steps in the ticket.
> 
> One success doesn't prove Claude will always resist a trick. The stronger protection is that the helper has no tool that can mark a report done, so obeying would have changed nothing. T6 measures how often Claude gets it right.
> 
> ## Be able to explain
> 
> **What happens when Claude calls a tool**
> 1. When the session opens, Claude Code starts our program and asks what tools it has. It gets back `list_feedback`, its description and its allowed inputs.
> 2. You ask your question. The model sees that description and decides the tool fits. It can't run anything itself; it only writes a request, such as "call `list_feedback`".
> 3. Claude Code checks permission, then sends the request to our program's standard input.
> 4. The M …

**Commands run:** 1

### 8. 2026-12-28 22:30

**Robert:**
> For the answer it is because the model never sees the key. The model interprets the prompt and then finds the tool we made (in this case list_feedback) is the right choice for what is asked. It then calls that tool. The tool ( a program ) then grabs the key and makes sure its valid and not expired then the program runs returning the report with everything we want in it. We censor or hash sensitive info we dont want exposed and return it to the model which then does what a model does and interprets and writes the result as a text answer. So the model itself never touches or sees sensitive data …

**Claude:**
> Your core point is right, and it's the one that matters: the model only asks for the tool, a separate program uses the key, and only the result comes back. Three details need fixing, and an interviewer could pick up on any of them:
> 
> 1. **The app checks the key, not the tool.** Our program only checks that the key has the right format, then sends it. The app decides whether it's valid and unexpired. That matters because a check inside the tool could be skipped by anyone calling the app directly.
> 2. **We remove names; we don't hash them.** The program drops the name fields completely. Hashing is only used for the key: the app stores the hash, so someone who stole that setting still wouldn't have the key.
> 3. **"Never sees sensitive data" is too strong.** The model never sees the *key*, but it does read the message text. If a player types "Dana's character is broken", the model sees "Dana". …

### 9. 2026-12-28 22:32

**Robert:**
> yep commit it and open the pull request

**Claude:**
> T2's pull request is open: **https://github.com/Bobear92/DnD-App/pull/4**
> 
> The new check for the helper already passed on GitHub in 21 seconds. The other five were still pending when I looked; last time they took about 22 minutes. I'm not watching them, so ask me for the result whenever you like.
> 
> ## Your part
> 1. Read the change in the **Files changed** tab. `package-lock.json` is generated, so skip it. These matter most:
>    - `src/appClient.ts`: the only code that uses the key
>    - `src/settings.ts`: which addresses are allowed
>    - `src/listFeedback.ts`: what the model sees
> 2. When all six checks are green, use the arrow beside the merge button, choose **Rebase and merge**, and confirm.
> 3. Tell me when it's merged. I'll update `main` on this computer, delete the branch and mark T2 done in the ticket file.
> 
> Merging doesn't change the live site. The helper runs only on your computer, and …

**Files edited:** `../../../AppData/Local/Temp/claude/s/557933716385/scratchpad/pr.md` · **Commands run:** 7

### 10. 2026-12-28 22:58

**Robert:**
> okay merged you can delete the branch

**Claude:**
> **T2 is finished.** All six checks passed, and `main` on this computer matches GitHub at `6a65ef3`. The T2 branch is deleted in both places.
> 
> I made the next branch, `feature/feedback-mcp-t3`, and marked T2 done in the ticket file there. That edit and the updated session logs aren't committed yet, so they'll go in with T3.
> 
> The test copy is still running on :8051, so `feedback-local` works for now. It stops when you restart the normal backend or the computer. The ticket has the commands to bring it back.
> 
> ## Next: T3, real feedback from the live site
> T3 is mostly hands-on work for you:
> 1. Release with `/release`, with the key settings still blank, and check that the site works as before.
> 2. Make a separate live key and put its hash and expiry date on Render. ⚠️ Don't screenshot that step.
> 3. Connect it as `feedback` and compare its list with the admin page.
> 4. Practice cancelling the key …

**Commands run:** 2

### 11. 2026-12-28 22:59

**Robert:**
> thank you. you too.

**Claude:**
> Thank you! You caught the parts of the plan I hadn't explained, like the 10-second limit, and those are the kind of questions an interviewer will ask too. See you in T3.
