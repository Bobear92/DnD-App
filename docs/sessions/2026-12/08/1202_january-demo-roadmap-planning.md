---
session_id: 929a57ad-dc24-43fc-9e37-256ac8ba10cd
title: January demo roadmap and AI-workflow trim
date: 2026-12-08
started: 12:02
branch: feature/commit-attribution
area: tooling
tags: [docs, tooling, consolidation, claude-md, ai-workflow, worldbuilding-demo]
issues: []
summary: Planned the Jan world-building demo; folded 3 duplicate agents into skills, CLAUDE.md 54→44 KB, budget 48 KB
turns: 5
stepped_in: false
last_uuid: 3b77ace1-8576-4468-a26c-25caffb6dca9
---

# January demo roadmap and AI-workflow trim

<!-- Claude fills the sections below with /log. area is one of: character-system, campaign-tools, encyclopedia, backend, tooling -->

## Summary

- Set the plan to January: a world-building demo for Robert's players (session 0 world info). Four workstreams: AI-workflow
  rethink, world setting vs. campaigns, world-building tools ready, player sign-up/access flow. Saved to memory.
- Reviewed the "don't build agents, build skills" article against our setup: already mostly there (hooks, skills, docs
  index). Real finding was CLAUDE.md size and duplicate "expert" agents.
- Removed `backend-module-expert`, `frontend-page-expert`, `test-writer`; their unique gotchas moved into
  `/new-backend-module`, `/new-frontend-page` and the new `docs/testing.md`. Kept `security-reviewer`.
- CLAUDE.md 54.3 → 44.0 KB: testing how-to → `docs/testing.md`, calendar internals → `docs/systems/calendar.md`,
  dev commands / git workflow condensed. Budget test lowered 60 → 48 KB; hardcoded "60 KB" removed from 5 skills/docs.
- Post-turn step 3 is now "Agents & skills audit"; learnings row added.

## Where Claude struggled / where Robert stepped in

- No corrections from Robert.
- Claude promised a 20–25 KB CLAUDE.md before checking what was in it; it landed at 44 KB because the rest is standing
  rules (and the character-sheet rules are pinned there by the budget test). Measure section sizes before quoting a target.
- Found pre-existing drift while merging: the frontend agent said pages must NOT wrap `<MainLayout>` (most do), and
  `/new-backend-module` said to ask Robert to restart the server (CLAUDE.md forbids). Both fixed; evidence for the fold.

## Decisions

- Don't restructure the whole AI workflow before the demo; only cheap, docs/settings-only changes now.
- Know-how lives once (skill or doc); a separate agent only for fresh eyes / different permissions.
- Keep all hooks — they are the enforcement the article itself recommends.
- Skills/docs point at the budget test instead of repeating the KB number, so it can't drift.
- Character-side skills (`subclass-features` ~30 KB, `feat-effects`) left alone until character work resumes.

## Open threads

- **Next session: #2 world setting vs. campaigns.** Open questions for Robert: will one world host multiple campaigns?
  Is session 0 content already being entered in production? Who sees world lore vs. campaign-specific content?
- Then #3 (tools ready — what does session 0 info contain beyond Locations/NPCs/Timeline/Calendar/Sessions? backlog:
  world items, create-campaign modal lacks `campaign_mode`) and #4 (sign-up → invite → access dry run on prod; emails
  console-only until Postmark; spoiler check with `security-reviewer`; mobile?). Demo date not yet given.
- After the demo: test the big character skills with vs. without (article's suggestion) and trim.
- CLAUDE.md still says `Co-Authored-By: Claude Opus 4.8`; the harness now attributes Opus 5.5 — Robert's call.

## Turn log

<!-- Appended automatically after every response by .claude/hooks/session-log.mjs. Do not edit. -->

### 1. 2026-12-08 12:02

**Robert:**
> In january i will have the first big demo of the app for my players. It will just be the world building aspect of it and i will have the session 0 world info for their upcoming campaign on display. After that and when we know if the campaign will be 5 or 5.5 we will then focus on bulding out the player character sheets. 
> 
> So from now until January we will work towards that goal. 
> 
> Big things we will do: 
> 
> 1: Talk about the new AI idea of getting away from agents and skills and setting up our AI workflow through project organization. (Newer idea a lot are adopting and we will see if it makes se …

**Claude:**
> The plan makes sense to me, and January is a good deadline: real players, and only the world-building side has to work. I've saved the plan to memory so later sessions start from it. My main concern is the order. **I'd decide #2 (world vs. campaign) before polishing #3 and #4**, and keep #1 from eating time we need for the demo.
> 
> ## 1. The AI workflow rethink
> - **Question:** Can you share where you read about it, or describe it? It may be newer than what I know. Projects are already organized partly this way: rules in `CLAUDE.md`, system docs in `docs/systems/`, read-before-touching tables, and `docs/tickets/`. So we might be closer to it than it sounds. The project also only has 4 agents; most of the machinery is skills.
> - **Concern:** Some of what we have is enforcement, not organization: the branch guard, the Stop hook that runs tests, and the coverage ratchet. Those caught real mista …

**Files edited:** `../../../.claude/projects/c--Users-rober-Documents-Projects-dnd-app/memory/project_worldbuilding_demo.md`, `../../../.claude/projects/c--Users-rober-Documents-Projects-dnd-app/memory/MEMORY.md` · **Commands run:** 1

### 2. 2026-12-08 12:43

**Robert:**
> For number 1. 
> 
> Take a look at this article. Does it make sense for us? Is going through all the hassle of changing not actually worth it? What do you think? 
> 
> <pasted_content id="972c">
> Play Games
> Notifications
> Robertwoolbright
> Home
> Library
> Profile
> Stories
> Stats
> Following
> 
> Find writers and publications to follow.
> See suggestions
> Welcome Offer
> Access to everything. Now 30% off.
> Upgrade now
> 
> Udaykiran Estari
> Udaykiran Estari
> 
> Software & AI engineer. I explain Claude Code, AI agents, and production AI in a simple, useful, and fun way. Start with my pinned library.
> 
> Follow writer
> 
> 1
> ·
> 
> Top highli …

**Claude:**
> The article mostly supports what we already do, so a big change isn't worth the hassle. A few small cleanups are, and none of them is risky.
> 
> One correction to how we framed it: the article isn't saying to move away from agents *and* skills. It says don't build a separate agent for every job; keep one general agent and put the know-how in skills. Its second point is that the instructions you give a newer model can start holding it back, so trim them now and then.
> 
> ## How we measure up
> 
> | The article's advice | Us today | Verdict |
> |---|---|---|
> | One agent plus many skills, not a fleet of agents | 4 agents, 14 skills | Already there |
> | Load knowledge only when it's needed | The docs table in CLAUDE.md does this: "read `docs/systems/X` before touching X" | Already there |
> | Use a hook when a step must always happen | Branch guard, Stop hook test gate, session log | Already there. Keep al …

**Commands run:** 1

### 3. 2026-12-08 12:46

**Robert:**
> Sure sound good. Go for it.

**Claude:**
> The cleanup is done on the branch `feature/ai-workflow-trim`. All 4,028 frontend tests pass. Nothing is committed; run `/ship-it` when you're happy with it.
> 
> **CLAUDE.md went from 54.3 KB to 44.0 KB.** That's about 2,500 fewer tokens loaded every turn. I said I'd aim for 20–25 KB, and I stopped short of that on purpose. Everything left is a rule that applies every turn, and the 5 KB of character-sheet rules is pinned in CLAUDE.md by the size test. What moved out:
> - The testing how-to (fixtures, required coverage, mocking patterns) went to a new [docs/testing.md](docs/testing.md). The testing rules themselves stay in CLAUDE.md, such as "never run two pytest sessions at once" and the async-test flake rule.
> - The calendar internals (era math and a database quirk) went to [docs/systems/calendar.md](docs/systems/calendar.md).
> - The server-restart and git-workflow sections are condensed, with …

**Files edited:** `.claude/commands/new-frontend-page.md`, `.claude/commands/new-backend-module.md`, `docs/testing.md`, `docs/systems/calendar.md`, `CLAUDE.md` · **Commands run:** 18

### 4. 2026-12-08 12:54

**Robert:**
> Lets ship then move to #2 in a new session. 
> 
> /ship-it

**Claude:**
> Shipped: `main` is now at **9a107f3** and pushed, and the feature branch is deleted.
> 
> - **Checks:** all 4,028 frontend tests passed. The backend coverage check and the in-app check were skipped because this change was docs, skills and one test, with nothing that runs in the app.
> - **Session log:** written and included in the commit. It's in [docs/sessions/2026-12/08/](docs/sessions/2026-12/08/), and the questions for #2 are under Open threads.
> - **Production:** not touched. This change never shows up on the live site, so there's nothing to `/release`.
> 
> One thing for you to decide: CLAUDE.md tells me to sign commits "Claude Opus 4.8", but I'm now Opus 5.5. I followed CLAUDE.md for this commit. Tell me if you want the line updated.
> 
> For #2 next session, these are the answers I'll need first:
> - Will one world host more than one campaign?
> - Is session 0 content already going into production? …

**Commands run:** 4

### 5. 2026-12-08 13:01

**Robert:**
> Sign the commits with whatever agent you are on

**Claude:**
> From now on, commits will be signed with whichever model I'm running on, which is currently Claude Opus 5.5.
> 
> I made the rule say "the model you are running on" instead of naming a model, so it won't go stale again when the model changes. Two files changed:
> - `CLAUDE.md` (line 98)
> - the `/ship-it` commit template in `.claude/commands/ship-it.md`
> 
> This is on a new branch, `feature/commit-attribution`, and isn't committed yet. Only docs changed and CLAUDE.md is 44.1 KB, still under the 48 KB limit. Run `/ship-it` when you want it on `main`, or start the next session on it and it'll ship with the #2 work.

**Commands run:** 2
