# Responsive design — ticket worklist

**Goal:** every page and dialog works fully, for a GM and for a player, on a phone (375px), a tablet (768px), a laptop
(1280px) and a big monitor (1920px), and a new UI change cannot quietly break any of them.

**Why (Robert, 2026-12-21):** the app has only ever been QA'd on his desktop monitor. Players will use every type of
device, and any player can also be a GM, so "readable on a phone, edit on a desktop" is not good enough: everything has
to work everywhere.

**Source list:** the routes in `frontend/src/App.jsx` (48 paths), plus the dialogs and wizards a route visit never opens
(character creation, level-up, rest, the sharing pickers, the delete-confirm dialog). T1's route-coverage test keeps
this list honest.

**Status:** 12/13 done (T14 ✅ 2026-12-23; T13: tap targets + Pixel pass done 2026-12-23, device validation automated — closing out); (T11 folded into T4; wave 3 = T5–T9 + T12 shipped 2026-12-22; T10 built 2026-12-22, its
real-phone check rides with T13). **Start here:** ship the close-out branch, then the Locations-on-a-phone `/grill` (Findings). No route overflows at any width, and CI now fails any PR that makes one.

## Running in parallel (2026-12-22)
| Wave | Tickets | At once |
|---|---|---|
| 1 | T1 | 1, everything depends on it |
| 2 | T2 → T3 in one session, T4 in another | 2 |
| 3 | T5, T7, T8, T9, T12; T6 once T7 is well along | 5, then 6 |
| 4 | T10 (after T9, both edit `LocationDetail.jsx`) | 1 |
| 5 | T13, then T14 | 1 |

Rules for parallel sessions:
- **One git worktree per session** (`git worktree add ../dnd-app-<ticket> -b feature/responsive-<ticket> main`), each
  with its own `npm ci`. Sessions in one folder share one branch.
- **One `E2E_SLOT` per worktree** (0, 1, 2…), so sweeps never share ports or a database (see T1).
- **Only one session runs backend `pytest` or `restart-backend.sh` at a time.** Both are machine-wide: pytest drops the
  test schema, and the restart script kills every Python process. Most of these tickets are frontend-only.
- **Files expected to conflict**, all fixed by a rebase: the guard baseline (regenerate it), `e2e/routes.js`,
  `seed_e2e.py`, `docs/frontend-map.md`, this file's status lines, `docs/sessions/INDEX.md`. Ship one ticket at a
  time; the next rebases onto `main` before its `/ship-it`.
- **Never `git stash` in a worktree** (added after wave 3): `refs/stash` is shared by every worktree of the repo, and two
  agents stashing for a before-sweep each popped the other's work. For a before-state, commit WIP or `git diff > file`.
- **A worktree needs `backend/.env` copied and `backend/venv` linked** (both gitignored; `e2e-up.sh` needs them):
  `cmd //c "mklink /J <wt>\backend\venv dnd-app\backend\venv"`. Remove the link with `cmd //c "rmdir <wt>\backend\venv"`
  BEFORE `git worktree remove --force`, so the removal cannot delete through it into the main venv.
- **Under load, `branchGuards.test.js` and `Login.test.jsx` time out** (5 s, git-spawning / heavy render) when several
  sweeps run at once. Re-run the two files alone; the suite was green each time.

## Agreed (grill GO, 2026-12-21)
- **One component, phone-first.** Tailwind's default classes are the phone layout and `md:` / `lg:` / `xl:` add width.
  Never a second "mobile version" of a component: that is the duplication tripwire, and the thing that keeps phone,
  tablet and desktop in sync is that only one version exists.
- **The objective gate is the Playwright sweep:** no page may scroll sideways at any of the four widths. The static
  Vitest guard is a heuristic ratchet beside it, not a replacement.
- **Fix through shared pieces, not by hand-editing every file:**
  - a responsive `FieldGrid` beside the shared `Field` (the fixed `grid grid-cols-3 gap-3` is in 23 files, 20 of them
    the hand-written class sheets that are due to move to `/class-config`). Robert chose this over fixing only
    ClassSheet or migrating the sheets first.
  - a shared page shell for the 12 Encyclopedia mechanics pages (all 12 use `max-w-3xl mx-auto p-6 space-y-6`)
  - one fix to the character-sheet tab bar (`repeat(n, 1fr)` in `CharacterDetail.jsx`) for every class
- **The sweep runs locally first** (as `/responsive-check` and in `/ship-it`'s verify step) **against its own
  `dnd_app_e2e` database**, so it never touches the dev data. CI comes last (T14). Robert left this choice to Claude.
- **Robert's Yaara world and campaign in the dev DB are hand-built demo data** that will later be moved to production
  (a separate backlog item, after the demo). No ticket here touches the dev DB: the sweep uses `dnd_app_e2e` and pytest
  uses `dnd_app_test`. A T0 backup ticket was planned and then dropped on that basis (Robert, 2026-12-21). T1's
  setup script must make that guarantee hard (see T1).

## Baseline (measured 2026-12-21)
- Viewport meta tag is correct.
- About 168 component files: 83 `sm:` classes, 3 `md:`, 9 `lg:`, 2 `xl:`. 124 files have no breakpoint classes at all.
- 99 `grid-cols-2` and 70 `grid-cols-3` with no breakpoint.
- `Sidebar.jsx` collapses but never becomes a drawer. `MainLayout.jsx` uses `h-screen`, which iPhone Safari's address
  bar covers (`h-dvh` fixes it).
- 6 controls appear only on mouse hover (`opacity-0 … group-hover`): SpellList, CharacterList, CampaignItemsTab,
  CampaignSpellsTab, LocationDetail, SessionList. A touchscreen has no hover.
- The location map pans, zooms and places pins with mouse events only (`LocationDetail.jsx`).
- Playwright is already in `frontend/package.json`, but nothing uses it.

---

## T1 — The viewport sweep + before-screenshots  ✅ done 2026-12-22 (reviewed with Robert)
- deps: none
- scope:
  - `backend/seed_e2e.py` (new): builds a fixed world in `dnd_app_e2e`:
    - a GM and a player account
    - a world with one campaign
    - the densest characters: a level-20 data-driven Fighter (Psi Warrior), a high-level Wizard and a hand-written
      sheet (Barbarian)
    - an NPC with a portrait, a location with a map and pins, an organization, timeline events across an era break,
      and a session note with an image
  - `scripts/e2e-up.sh` (new): runs alembic and the system seeds against `dnd_app_e2e`, starts the backend on :8001
    and Vite on :5174 with `VITE_API_URL` pointed at :8001 (CORS origin added); kill-first, like the restart scripts.
    **Slots, so sessions can run sweeps in parallel (added 2026-12-22):** an `E2E_SLOT` number (default 0) picks the
    ports (backend `8001 + 10×slot`, Vite `5174 + 10×slot`) and the database (`dnd_app_e2e`, `dnd_app_e2e_1`, …), and
    the kill-first step stops **only that slot's ports**, never all `python*` like `restart-backend.sh` does. The
    sweep, `/responsive-check` and the screenshot folder (`e2e/screenshots/slot-N/`) all honour the slot.
    **It refuses to run unless the target database's name ends in `_e2e` or `_e2e_<n>`.** It must never fall back to the dev
    `DATABASE_URL` in `backend/.env`, because the dev DB holds Robert's Yaara demo data. `seed_e2e.py` makes the same
    check itself.
  - `frontend/e2e/sweep.mjs` (new): the Playwright library visits every route as the GM and as the player at 375,
    768, 1280 and 1920, and opens a small list of dialogs (character creation, level-up, rest, a sharing picker,
    delete confirm).
    - **Fails on:** horizontal overflow (`scrollWidth > innerWidth`).
    - **Warns on:** tap targets under 40px.
    - Saves screenshots to `frontend/e2e/screenshots/` (gitignored).
  - `frontend/e2e/routes.js`: the route table, with sample ids taken from the e2e seed.
  - `.claude/commands/responsive-check.md` (new): starts the e2e stack, runs the sweep (all routes, or the ones
    passed), and Claude reads the phone and tablet screenshots.
- guard: `src/test/responsiveRoutes.test.js`: every `path=` in `App.jsx` appears in `e2e/routes.js` or on an explicit
  skip list with a reason, so a new page cannot be left out of the sweep. Plus a check on the database-name refusal: a
  dev or test database name is rejected, and `_e2e` / `_e2e_2` are accepted.
- done: one command produces the full screenshot set, plus a report of every route that overflows today. Review the
  phone screenshots with Robert, and note anything that surprises either of us under "Findings" at the bottom of this
  file **before T2 starts**.

## T2 — The app shell  ✅ done 2026-12-22 (Robert checked it on his phone)
- deps: T1
- scope: `shared/components/layout/{MainLayout,Sidebar,Header}.jsx` and their tests
- what:
  - **Below `md`:** the sidebar becomes a slide-out drawer (shadcn `Sheet`), opened from a menu button in the header
    and closed when a link is tapped.
  - **From `md` up:** the sidebar keeps today's collapsible behaviour.
  - `h-screen` becomes `h-dvh`.
  - Header controls are at least 40px to tap.
  - The page content area gets the big-monitor reading width only where a page asks for it (see T8). There is no
    global max width, because maps and the character sheet want the room.
- guard: Sidebar/MainLayout tests for the drawer (opens, closes when a link is tapped, the same links as the desktop
  sidebar) + the sweep.
- done: the sweep shows no shell-caused overflow on any route at 375px. Robert opens the app on his own phone over Wi-Fi
  and moves around with the drawer. **How (added in T2):** `E2E_SLOT=0 bash scripts/e2e-up.sh --lan` serves the e2e
  stack on this PC's LAN address (both servers on every interface, the app calling the API by that address, CORS
  allowing it); the phone opens `http://<PC's IP>:5174` and logs in with the e2e accounts. E2e data only, never Yaara.
  The Wi-Fi must be a Private network in Windows (Node and Python are allowed there). T13 reuses it.

## T3 — Vertical slice: the character sheet  ✅ done 2026-12-22 (Robert checked it on his phone)
- deps: T2
- scope:
  - `characters/pages/CharacterDetail.jsx`: the tab bar becomes a horizontally scrollable row, or a picker, on a phone
    instead of `repeat(n, 1fr)`.
  - `characters/components/sheets/Field.jsx`: adds `FieldGrid` (1 column on phone → 2 → 3).
  - The sheets: the exact string `grid grid-cols-3 gap-3` becomes `<FieldGrid>` in one mechanical replacement, then a
    test run.
  - ClassSheet: uses FieldGrid too.
  - The Stats tab's sub-tabs (Identity, Abilities & Skills, HP & Movement).
- why this is the slice: it is the densest page, and the one players will have open at the table. If it works at
  375px, the approach works everywhere else.
- guard: `Field.test.jsx` covers FieldGrid's classes; existing sheet tests stay green; sweep on the character routes
  for all three e2e characters.
- done: at 375px, a player can open every tab of the sheet, read every number and use every control on the Stats tab
  with nothing cut off and no sideways scroll; checked with Robert from the screenshots and on his phone. **No ticket
  from T5 onward starts until T2 and T3 are green.**

## T4 — Static guard, standing rule, `/ship-it` wiring, hover-only fix  ✅ done 2026-12-22
- deps: T1 (can run alongside T2/T3: it touches none of their files; regenerate the baseline when rebasing onto them)
- scope:
  - **Absorbs the old T11** (2026-12-22): the 6 hover-only controls get the shared touch fallback here, so no later
    ticket has to touch them. That way the parallel tickets don't share those 6 files.
  - `src/test/responsiveGuard.test.js` (new) + `src/test/responsiveGuard.baseline.json` flag, in non-test `.jsx`:
    - `grid-cols-N` (N ≥ 3) with no breakpoint on the same element
    - fixed `w-[NNNpx]` / `min-w-[NNNpx]` above 320px
    - `opacity-0` + `group-hover:` without a touch fallback
  - A ratchet: existing hits sit in the baseline, a new hit fails, and the baseline may only shrink. **The baseline is
    one line per file, sorted**, with a `npm run responsive:baseline` command to regenerate it. Every later ticket
    shrinks it, so in parallel work a conflict there is two lines or a re-run, never a hand merge. An escape comment
    (`{/* responsive-ok: <reason> */}`) for real exceptions, such as a 3-column row of small badges. Positive and
    negative self-tests, like `noLevelAnnotations.test.js`.
  - CLAUDE.md: one standing rule under Frontend UI Standards (phone-first, one component, four widths, the sweep is
    the gate) + a docs-index row for `docs/systems/responsive.md` (new: widths, the shared pieces, how to run the
    sweep, the escape comment).
  - `.claude/commands/ship-it.md`: Step 3c runs `/responsive-check` on the routes the branch touched and shows Robert
    the phone screenshots before commit.
- guard: the guard test itself; `claudeMdBudget.test.js` stays green.
- done: adding a bare `grid-cols-3` to any component fails `npm test`, and `/ship-it` on a UI branch shows phone
  screenshots.

## T5 — Small pages: auth, campaign selection, dashboard, settings, members  ✅ done 2026-12-22
- deps: T4
- scope: `auth/`, `campaigns/`, `dashboard/` and their old `.css` files (migrate to Tailwind and delete, per CLAUDE.md),
  campaign settings, members, invites, `/admin/feedback`
- guard: sweep on these routes; shrink the static baseline for every file touched
- done: no overflow at any width; a new user can register, accept an invite and pick a campaign on a phone

## T6 — Character creation, level-up, rest, dialogs  ✅ done 2026-12-22
- deps: T4; start once T7 is well underway or done (creation reuses the sheet components T7 changes)
- scope: the character creation wizard, `LevelUpWizard.jsx`, the rest dialog, `TypeNameToConfirmDialog`,
  `VisibilityButton`/`RevealControl` pickers, `SearchSelect`; every `DialogContent` (15 × `max-w-lg`, 6 × `max-w-2xl`,
  …) checked to fit and scroll inside a phone screen
- guard: the sweep's dialog list; shrink the baseline
- done: a player creates a character and levels it up from start to finish on a phone; the GM runs a rest on a phone

## T7 — The rest of the character sheet  ✅ done 2026-12-22
- deps: T3, T4
- scope: Action Economy (cards, combos, riders, Use controls), Items (hands, ammunition, wallet), Spells (level strip,
  source toggle), Features (sub-tabs, Feats), Narrative (portrait, music, rich text); and the Characters list page
  (`/characters`, `/worlds/:worldId/characters`), which no other ticket covered
- guard: sweep for all three e2e characters, every tab; shrink the baseline
- done: every tab works at 375px. In particular, every Use control and stepper is tappable, and every
  click-to-see-the-math breakdown (`BreakdownValue`) opens and closes on touch.

## T8 — Encyclopedia  ✅ done 2026-12-22
- deps: T4
- scope:
  - a shared page shell for the 12 mechanics pages (reading width on big monitors, padding on phones)
  - class and subclass pages; spell and item detail and edit
  - maneuvers; the campaign homebrew tabs
- guard: sweep; shrink the baseline
- done: no overflow anywhere, and on a 1920px monitor text lines stop at a readable width

## T9 — World content: NPCs, locations (without the map), organizations, timeline, calendar  ✅ done 2026-12-22
- deps: T4
- scope:
  - NPC, location and organization list and detail pages
  - `LinkedContentBlock`, `MembershipBlock`, `LinkedOrganizations`
  - TimelinePage (long events, era breaks)
  - campaign-time / calendar
  - both the `/campaigns/…` and `/worlds/…` addresses
- guard: sweep as the GM and as the player (what a player sees differs, so both matter); shrink the baseline
- done: the GM can create and link world content on a phone; a player can browse everything shared with them

## T10 — The location map on touch  ✅ built 2026-12-22 (Robert's phone check goes with T13)
- deps: T9
- scope: `locations/pages/LocationDetail.jsx` map viewer: mouse events → pointer events; pinch to zoom; drag to pan;
  tap to place and select pins; pin popups that fit a phone; Explore mode
  - **Robert's phone check (2026-12-22): the Maps tab is the one page that looks rough on a phone.** The map is squeezed
    to the right: the tab's row puts a fixed `w-48 shrink-0` thumbnail strip beside the viewer, leaving it ~100px.
    Below `md` the strip should go above the map (a horizontal row of thumbnails) and the viewer take the full width;
    the viewer's `h-[calc(100vh-300px)]` also wants `dvh`.
- guard: LocationDetail tests firing pointer events (pan, pin placement) + the sweep
- done: on Robert's phone and on a tablet, the GM can pan, zoom and place a pin, and a player can explore the map
- **Built (2026-12-22):** below `md` the strip is a thumbnail row above a full-width map (`75dvh`; Explore
  `100dvh-90px`); `md`+ keeps the column. The viewport is `touch-none`: one finger pans, two pinch-zoom around their
  midpoint, a pinch never drops a pin; the wheel now zooms toward the cursor too. Edge pins' popups open inward; popup
  buttons grow on `pointer-coarse`; the map's name takes its own row on a phone. **Robert, on the screenshots: "on a phone that would be tiny"** — a wide map at 100% was a thin strip, so a phone now opens it filling the box's height (centred; Reset refits). Verified in Chromium with emulated
  touch (CDP): a 4× finger spread → 400%, a drag pans, the page itself never zooms, a tap on empty map opens Add Pin.
  Sweep of `locations`: no overflow at any width (the old "Explore Map" overflow is gone). Pointer events were already
  in place for the mouse drag (T9/demo prep), so "mouse → pointer events" needed no change.

## T11 — (folded into T4, 2026-12-22)  ✅ done with T4
The 6 hover-only controls: SpellList, CharacterList, CampaignItemsTab, CampaignSpellsTab, LocationDetail and
SessionList. One shared pattern: the control is always visible on touch devices (Tailwind v4's `pointer-coarse:`
variant), and hover-reveal stays for a mouse. Done when the guard's hover rule has zero baseline hits and every one of
those controls can be reached by tapping.

## T12 — Sessions, encounters, music player  ✅ done 2026-12-22
- deps: T4
- scope: session list and detail, `RichTextEditor` (the toolbar wraps or scrolls on a phone), encounters
  (initiative list), `MusicPlayer`
- guard: sweep; shrink the baseline
- done: the GM writes a session note and runs initiative from a tablet; a player reads notes on a phone

## T13 — Real-device pass (Robert)  🟨 automated part done 2026-12-22
- deps: T5–T10, T12
- **Rescoped (Robert, 2026-12-22): "I only have a Pixel and my computer … there must be something more automated."**
  The devices Robert lacks are covered by engines instead: the sweep runs in WebKit (Safari's engine: iPhone at
  phone width, iPad at tablet) and Firefox as well as Chromium (`--engine`, see docs/systems/responsive.md), and it
  now FAILS on a phone text box under 16px (the iPhone focus-zoom bug a Chromium sweep can't see). Real devices left:
  Robert's Pixel (Android Chrome) and his monitor.
- **Done 2026-12-22:** all three engines, 688 views each: no overflow, no text box under 16px. The WebKit run found
  530 text boxes at 14px on 47 phone views (an iPhone would zoom in on every one): fixed by one unlayered rule in
  `index.css`, guarded by `iosInputZoom.test.js` + the sweep.
- **Tap targets (Robert's call 2026-12-23: fix the shared components first):** touch-only `pointer-coarse:min-h-10`
  on Button (+`min-w-10`), Input, SelectTrigger, TabsTrigger (TabsList `min-h-12`), the sidebar links + toggle, and `p-3`
  on the 16px icon buttons. Warnings 6,682 → 1,281 (−81%), 0 overflow; phone/tablet shots checked. The remaining ~60
  hand-written controls stay warnings (`touchTargets.test.jsx`; docs/systems/responsive.md).
- **Pixel pass (Robert, 2026-12-23):** "everything is looking good for now and the demo." No findings.
- **Device validation automated (Robert, 2026-12-23: "make sure this is not how we are planning to validate for future
  development"):** the sweep's `WIDTHS` became device classes as data (`touch` / `mobile` flags): phone 375 → **360**
  (the narrowest common Android; the Pixel and iPhones are wider), new **phone-landscape** 844×390. CI runs the sweep
  as a **chromium / webkit / firefox matrix**. The landscape view found a real bug at once: the iPhone 16px text-box
  rule was width-only, so a phone sideways (844 > md) got 14px boxes → now `(max-width: md), (pointer: coarse)`, and
  the 16px check runs on every touch view. All three engines × 5 devices: 0 overflow, 0 small text boxes (860 views
  each). What emulation can't see is a short real-phone look before a big-UI `/release` only
  (docs/systems/responsive.md › Devices).
- scope: Robert on an iPhone with Safari, an Android phone with Chrome, an iPad or tablet, and a big monitor, running
  through the demo flow as a GM and as a player. Findings go under "Findings" below and become fixes in this ticket.
- guard: each fix lands with its test and a sweep re-run
- done: Robert signs off; the static baseline is as small as it can sensibly get (anything left carries a
  `responsive-ok` reason)

## T14 — The sweep in CI  ✅ done 2026-12-23
- deps: T13
- **Built + proven 2026-12-23 on draft PR #1:** the `responsive` job in `ci.yml` + `ciSweepJob.test.js`
  (docs/systems/responsive.md › In CI). Green run: 688 views in 193 s, no overflow, ~7 min for the job. A throwaway
  600px box on Login turned it red (`phone anon login (cut off at the right edge)`), and the static guard ratchet failed
  on `w-[600px]` too; reverted. First run needed: the job pinned to `ubuntu-24.04` (Playwright 1.60 can't install
  Chromium on 26.04, which `ubuntu-latest` became), and a CI-only flake fixed in `FeedbackAdminPage.test.jsx`.
- scope: `.github/workflows/ci.yml` gets a job that brings up Postgres, runs `seed_e2e.py`, starts both servers, runs
  `sweep.mjs` (overflow is a hard fail) and uploads the screenshots as an artifact
- guard: the CI job itself
- done: a PR that adds a page that scrolls sideways on a phone goes red in CI

---

## Findings
(Filled in from T1's screenshot review and T13's device pass.)

### After T10 (Robert, 2026-12-22): the Locations page on a phone is "better, but still rough"
"We may need a whole new design specifically for the phone for locations. We can finish out the tickets and decide what to
do later." Deferred until after T13/T14. What reads rough on a phone today is the map inside the location card, inside
the page: tab chips, a thumbnail row, a toolbar and the pin chips all stack above and below a box that is only part of
the screen. A phone-specific design would cut against "one component, phone-first", so it needs a `/grill` first.
Options to weigh then: a map-first phone layout (the map is the page; tabs and details move to a bottom sheet), or a
true full-screen Explore overlay.

### T1 first sweep (2026-12-22, slot 0, before any fix)
620 views (51 routes × the roles that can open them × 4 widths, every tab of the character, NPC, organization and
encyclopedia pages, 4 dialogs), 265 s. **189 views overflow: 150 phone, 39 tablet, 0 laptop, 0 monitor.** Every dialog
opened. 8,044 tap targets under 40px across 310 touch-width views (report.json lists them).
- **Phone: everything but the login pages, /campaigns and /admin/feedback fails, and always for the same reason: the
  shell.** The desktop sidebar keeps ~220px, so the content is squeezed into ~150px and the header's user menu is cut off
  at the right edge. Pages don't scroll sideways, they get CUT OFF (a clipping ancestor), which is why the sweep fails
  on cut-off content too, not only `scrollWidth`. → T2.
- **Tablet: only the character sheet** (all three characters, both addresses): the header row "Player View · GM Edit ·
  Visibility" and the tab bar (`repeat(n, 1fr)`) run past the edge. → T3.
- The timeline on a phone is the starkest screenshot: events crushed into a one-letter-wide column.
- Found on the way, fixed in T1: six of the seven compendium seeds crashed when run on their own (NoReferencedTableError
  'campaigns', since 2026-12-10), hidden from the tests by conftest's `import main` (docs/deployment.md has the note).
  `docs/api.md` listed the session image/event routes under old paths.
- **Robert's review (2026-12-22): "it's looking rough"** — timeline and the wizard's Appearance tab on a phone. Both are
  the shell, not the page: the sidebar leaves the content ~80px, so the timeline ruler stretches to many screens tall and
  the Appearance form becomes one word per line. The per-page problems are hidden underneath it, so **the real
  page-by-page review is the re-sweep after T2**, not this one.
- Capture artifact, not a bug: the floating "Feedback" button shows mid-page in full-page shots (it is `fixed` to the
  viewport, and the capture unclips the page around it).

### T2 re-sweep (2026-12-22, slot 0, phone + tablet, after the drawer)
**Phone: 150 → 78 failing views; tablet unchanged at 39. No remaining failure is caused by the shell**: every culprit
is a page's own header button row or tab bar. Drawer checked in a real 375px touch browser for GM and player: opens
from the menu button, the same links as the desktop sidebar, a tap navigates and closes it, nothing overflows.
What is left, by ticket:
- **T3**, the character sheet (phone and tablet): the "Player View · GM Edit · Visibility · Move" row (586px wide) and
  the tab bar ("Action Economy" / "Spells" run past the edge). All 39 tablet failures.
- **T9**: the NPC list/detail and Locations headers ("Player View · New NPC/Location", "Explore Map"), and the NPC
  detail tab list (Info · Backstory · Links · Player Relationships · Sharing · History, 512px). The timeline's
  alternating two-column layout squeezes events to ~130px on a phone; it no longer overflows, but reads poorly.
- **T8**: the Encyclopedia tab strip ("Feats" past the edge) and the spell/item edit page's Save button row.
- **T5**: `/campaigns` ("Build World · Add Campaign · Delete World") and Campaign Settings (the ASI/feat choice row,
  which also shows under the delete-confirm dialog).
- **T6**: the rest dialog's "3 selected" label; and shadcn `Dialog`'s close button is 16px (8 views). The drawer's
  `Sheet` close button was raised to 40px here; `dialog.jsx` was left to T6.

### T3 (2026-12-22, slot 0, after the sheet fixes)
**Character sheet routes: 0 overflowing views at all four widths** (was all 39 tablet failures + the phone ones), all
three characters, every tab, and every Stats sub-tab checked at 375 and 768 with a touch browser.
- Header: the GM buttons wrap under the name. Tab bar: wraps into rows (every tab visible, triggers grow to fill) below
  `lg`, the equal-width grid from `lg`. A full-width scrolling strip was rejected because the sweep (rightly) counts
  a page-wide sideways scroller as overflow, and wrapping keeps every tab one tap away.
- `FieldGrid` in all 22 hand-written sheets + CombatBlock (one codemod, 45 grids). Artificer and CombatBlock had their
  own module-level `Field` copies; both now import the shared one. LevelUpWizard's 3-column roll options left to T6.
- Found on the way: the **Defenses** row (HP & Movement) overlapped its source label on a phone ("Barbarian / Rage /
  while raging" over "Resistance"); it now wraps.
- Still failing, owned by T7: the Characters list page's "Player View · Create Character" row at 375px.

### T4 (2026-12-22, static guard)
**The guard's first baseline is 8 hits in 6 files, all `grid`; zero `width`, zero `hover`.** The 70 bare
`grid-cols-3` measured on 2026-12-21 were mostly the sheets' Field rows (FieldGrid in T3) or already carried a
breakpoint; the guard and a raw grep agree on the 8 left. No fixed width above 320px exists anywhere.
- Left for their tickets: LevelUpWizard roll options (T6), CharacterCreate ×2 (T6), CharacterDetail ×2 (T7),
  CharacterList's 6-column stat row (T7), SessionDetail (T12), TimelinePage (T9).
- The 6 hover-only controls (old T11) use the shared `HOVER_REVEAL` (`shared/hoverReveal.js`): hover and keyboard
  focus reveal them for a mouse, `pointer-coarse:` shows them always on touch. The built CSS has the rule inside
  `@media (pointer:coarse)`.
- Probe: a temporary component with a bare `grid grid-cols-3` failed `npm test` with its file and line; removed, green.
- **Sweep bug found and fixed (`e2e/sweep.mjs`):** a full-page screenshot of a page taller than the screen switches
  Chromium's touch emulation OFF for the rest of the context, so `(pointer: coarse)` stopped matching after the first
  long page: every later phone/tablet view in T1–T3's sweeps was measured and shot as if with a mouse. Found because
  the session card's delete button was missing from the shot while a probe showed it on screen. The sweep now turns
  touch emulation back on after every shot (CDP `Emulation.setTouchEmulationEnabled`). Overflow results did not move
  (same 18 phone views on the touched routes), but touch-only styles are now real in the shots.
- `/ship-it` sweep of the touched routes (characters, sessions, encyclopedia, locations; 396 views): 18 phone
  overflows, all already listed above and owned by T6 (rest dialog), T7 (Characters header), T8 (encyclopedia tabs,
  Save row, class table at 329/325px), T9 (Locations header, Explore Map); 0 at tablet, laptop, monitor.
- For T7: on a tablet the character cards' names truncate ("Kest…") beside the now-visible Visibility + delete
  controls (2-column grid). The `truncate` is on main; the controls were there, just invisible.

### T5 (2026-12-22, slot 1)
**Before: 3 phone views overflowed** on the T5 routes (`/campaigns` GM: "Build World · Add Campaign · Delete World",
470px; Campaign Settings GM and the delete-confirm dialog over it: the ASI/feat select, 393px); 0 at tablet, laptop,
monitor. **After: 0 at all four widths** (56 views: login, forgot/reset password, `/campaigns`, dashboard, members,
settings, `/admin/feedback`, the delete-confirm dialog).
- Campaign Settings' `SettingRow` squeezed every label and description into a ~40px column beside its 240px select on a
  phone (one word per line). It now stacks label over control below `sm`, side by side from `sm`.
- `Login.css`, the last old `.css` file in `auth/` / `campaigns/` / `dashboard/`, is migrated to Tailwind and deleted. It
  also carried a **global `html, body { overflow-x: hidden }`** (loaded app-wide, because App imports Login eagerly),
  which hid sideways overflow on every page on a real phone. It's gone, so an overflowing page now scrolls on a device
  instead of being silently clipped. The sweep never relied on it.
- Invitations on `/campaigns`: the campaign name was truncated to "Sweep Ca…" beside Accept/Decline at 375px. It now
  gets its own line and the buttons wrap under it.
- **New-user flow on a 375px touch phone, checked end to end** against the slot-1 stack (a throwaway Playwright
  script): register → the GM invites → Accept → Enter Campaign → dashboard, `scrollWidth` 375 at every step.
- `/admin/feedback` has no reports in the e2e seed, so the sweep only shows its empty state. A report posted through
  the API on slot 1 rendered fine at 375 (badges and status buttons wrap). Seeding one in `seed_e2e.py` is backend work,
  left out of this ticket.
- `e2e/sweep.mjs --only` gained an exact match (`=/campaigns`). Every route contains `/campaigns`, so the world list
  could not be swept on its own before. In Git Bash it needs `MSYS_NO_PATHCONV=1`.
- No static-guard hits in these files (baseline unchanged, 8 hits in 6 files). Tap targets under 40px remain warnings
  (shadcn `size="sm"` buttons are 32px). That is app-wide and not a T5 decision.

### T8 (2026-12-22, slot 2)
**Encyclopedia routes: 8 overflowing phone views → 0 at all four widths** (sweep `--only encyclopedia`: 128 views
before, 176 after, because the top tab bar is now a `role=tablist` and the sweep visits all 6 tabs, which it never did
before; T1's note that encyclopedia tabs were swept was wrong). Guard baseline unchanged at 8 hits in 6 files: no
encyclopedia file had a guard hit.
- **Shared page shell** `encyclopedia/components/MechanicsPage.jsx` (`MechanicsPage`, `Section`, `EditionToggle`,
  `ReferencePageHeader`). All 10 mechanics pages use it (one codemod: their identical local `Section` copies, headers
  and 3 hand-rolled edition toggles are gone, ~420 lines). Header and body share one centred `max-w-3xl` column with
  the padding inside it, so the title lines up with the text and lines stop at ~100 characters on a 1920 monitor.
  The class, subclass and maneuvers pages and the Encyclopedia page reuse the header / `EditionToggle`. (The ticket's
  "12 pages" counted SpellEditPage and ItemEditPage, which share the class string but are forms, not mechanics pages.)
- Tab strip ("Feats" past the edge): wraps into a second row on a phone (same choice as T3's sheet tab bar).
- Spell / item edit pages: Delete + Save drop under the back button, right-aligned, when the row is too narrow; the
  spell's Casting fields are one column on a phone (Components was cut off).
- Classes and Skills tabs: the 224/256px list sidebar left the detail ~150px on a phone (the sweep could not see it:
  nothing overflowed, it was just squeezed). Below `lg` the list is a 2-column (3 from `sm`) grid above the detail and
  picking one scrolls the detail into view; from `lg` the side-by-side panes. `lg`, not `md`: beside the app sidebar a
  tablet has ~540px, too little for two panes.
- Spells tab search was squashed to ~100px beside the two filters: it takes its own row on a phone. The campaign
  homebrew tabs' search wraps above the New button.
- **Class progression table (329/325px for Fighter):** compact cells and wrapping headers below `lg`, `lg:px-2` above.
  Every class now fits at 1280 and 1920 (Wizard / Warlock overflowed their box at 1280 before, too). **On a phone 10 of
  13 classes, and on a tablet 6, are still wider than the screen** (Sorcerer 654px, Bard 611, Wizard 553 in 341): the
  table scrolls inside its own `overflow-x-auto` box, the page does not. The sweep would count that as overflow (any
  scroller over half the screen), but its fixture class is Fighter, which fits. **Robert chose the in-box scroll**
  (option A): the sweep now skips a scroller inside a box marked `data-scroll-x="<reason>"` (the document scrolling
  sideways still fails), ClassOverview's table box carries it, and `routes.js` `variants` visit the class page for
  Sorcerer too. Checked both ways: with the marker the 24 class/subclass views pass; with it removed the 4 Sorcerer
  phone/tablet views fail (654px in 341 / 494).
- Found, not fixed (not responsive): a **player** can open `/encyclopedia/spells/:id` and `/items/:category/:id` and
  sees the GM edit form with Delete / Save (the backend presumably refuses the write). Tap targets under 40px: the
  edition toggles, tab buttons and list rows (warnings only, as on every other page).
- Process: `git stash` is shared by all worktrees of a repo. Two agents stashing at once swapped their work; never
  use `git stash` in parallel worktrees (`git diff > file` / a WIP commit instead).

### T12 (2026-12-22, slot 3)
**Sessions and encounters routes: 0 overflowing views at all four widths, before and after** (28 views: session list +
detail for GM and player, encounters + an opened encounter for the GM, the sharing-picker dialog). Nothing scrolled
sideways; the problems were squeezing, visible only in the screenshots. Guard baseline 8 → 7 hits (SessionDetail left).
- **Encounters:** the encounter list was a fixed 256px column, leaving the initiative order ~100px on a phone (names
  cut to "Gr…", "Barbarian · Level · 12" one word per line), and ~290px on a tablet, where the app sidebar is open from
  `md`. Phone-first now: the list is a short strip (max-h-48) above the encounter, a side rail from `lg`.
- **The sweep never saw an opened encounter:** a plain visit shows "Select an encounter". `e2e/routes.js` routes can now
  carry `views: [{name, steps}]` (states reached by clicks, the same step shapes as DIALOGS, plus `{css}`); the
  encounters route opens its first encounter. The e2e seed already has one ("Ambush at the Ford", 3 characters), so
  no seed change was needed.
- **Session detail:** the header put "Player View" beside the title, so on a phone the title wrapped to "Across the /
  River" and the in-world date to "Day 14, / Harvest"; it now wraps under the title. Music URL/label stack on a phone
  (the URL box was ~120px), the 3-column end-date row is 2 columns on a phone (the guard hit).
- **RichTextEditor:** the toolbar already wrapped (2 rows at 375px, never the page). Its buttons were 28px; on a
  touchscreen (`pointer-coarse:`) they are ~36px now. Read-only content and the editor `break-words`, so a pasted
  long link cannot push the page sideways. A player reads notes on a phone with no squeezing.
- **MusicPlayer:** audio / video / YouTube / Spotify were already `w-full`; the link fallback could run past the edge
  on a long URL and is now `max-w-full` (truncates). The seed has no session music, so the player is not in any shot.
- Not fixed, warnings only: 252 tap targets under 40px on these routes (the link cards' + / × buttons, size="sm"
  buttons), the same app-wide pattern as every page; a decision for T13 rather than a per-page fix.
- Process note for parallel sessions: **never `git stash` in a worktree**: `refs/stash` is shared by all worktrees, and
  a T12 `stash pop` took T8's entry (and T8's took T12's). Restored with `git stash store` and an apply by hash. Use
  a commit or `git diff > patch` instead.

### T6 (2026-12-22, slot 3)
**Before (characters, settings, sessions + the 4 dialogs, phone + tablet, 122 views): 0 overflow.** The rest dialog's
"3 selected" overflow from T2 was already gone (the characters header was fixed in T7). The real defects were ones a
route visit never reaches, found by a throwaway touch-emulated Playwright script that created a Fighter through every
step and then levelled the Barbarian 12 → 13, at 375 and 768:
- **Creation step indicator scrolled the page sideways from step 2 on** (6 labelled steps ≈ 710px; the sweep only ever
  saw step 1, which has no indicator). Below `lg` only the current step keeps its label (the others `sr-only
  lg:not-sr-only`), shorter connectors, `flex-wrap` as fallback. The sweep now opens the Identity step too
  (`views` on the create route), so this can't come back unseen.
- **The floating Feedback button sat on top of the wizard's Next button** at the bottom of a phone page: a tap hit
  Feedback instead (Playwright reported the interception). Fixed once for every page: `<main>` in `MainLayout` has
  `pb-16`, so the last row scrolls clear of it.
- **`dialog.jsx` (all ~40 dialogs at once):** a margin at a phone's sides (`w-[calc(100%-1rem)]`, rounded corners; it
  was edge to edge), `max-h-[calc(100dvh-2rem)] overflow-y-auto` (never taller than the screen; call sites that set
  their own `max-h`/`overflow` keep them, twMerge), close button 40px (`right-2 top-2 h-10 w-10`, focus ring only on
  keyboard focus). No call site needed its own edit. `SearchSelect`'s list is in the flow inside a dialog
  (`in-[[role=dialog]]:static`) so the dialog's own scrolling can't clip it (no SearchSelect is inside a dialog today;
  the sharing picker's "Share with…" is a Radix Select in a portal, checked open at 375).
- Creation page padding `p-4 sm:p-6`; racial ASI pickers 3 → 6 columns from `sm`; final-scores box 1 → 2 → 3 (`lg`; at
  768 the sidebar leaves ~460px and 3 columns wrapped mid-line). Level-up HP cards stack on a phone, 3 across from `sm`.
- Guard baseline 3 hits in 3 files → 1 in 1 (LevelUpWizard and CharacterCreate gone; TimelinePage left for T9).
- **Full sweep after (632 views, 158 per width): phone 26, tablet 0, laptop 0, monitor 0.** All 26 phone failures are
  known and on main, none in T6 scope: T8 encyclopedia (tab strip, class table, spell/item edit Save row: 8 views) and
  T9 NPC/Locations headers + NPC detail tab list (18 views). Every dialog opened; the create Identity view passes.
- Not seen (not in the e2e data or not reached): the level-up ASI/feat step and FeatPicker (the Barbarian's 13 has no
  ASI), subclass and new-spells steps, Variant Human/Half-Elf choices on the Identity step. All use `DialogContent` or
  the classes fixed above. Tap targets under 40px remain warnings (T13 / `button.jsx`).

### T7 (2026-12-22, slot 3)
**Character routes: 0 overflowing views at all four widths, before and after** (216 views with the rest/level-up
dialogs). The before-sweep had 1: the Characters list header at 375px (GM). T2/T3 had already removed the rest, so
T7's real defects were ones the sweep cannot measure. A throwaway deep sweep (every top tab × every button sub-tab —
Action Economy buckets, Features, Stats, Narrative, Items categories, spell levels — with every collapsed group
expanded, phone + tablet, player + GM, 315 states) also found 0 overflow; the screenshots found:
- **Action Economy cards with a two-cost Use control** (Psi Warrior Telekinetic Movement, Psi-Powered Leap, Bulwark of
  Force) squeezed the rules text to ONE WORD PER LINE on a phone, with the control overlapping the title. Fixed in the
  shared row layout: `USE_ROW` / `USE_ROW_BODY` (exported beside `RestResourceControl`) wrap the row so the control
  drops under the text, right-aligned, when the text would get under 10rem. Used by the AE card, the attached-feature
  block (Psionic Strike) and the Features tab's rest-tracker rows (same squeeze, milder).
- Use / End / − and the hand-written sheets' `RestUseSteppers` were 24px: now 36px on touch (`pointer-coarse:h-9`),
  measured 47×36 in a touch browser; `button.jsx` untouched (T13).
- **BreakdownValue on touch:** checked in a touch-emulated (iPhone 13) Playwright browser: passive score, save, skill,
  initiative and an AE to-hit number each open on a tap and close on the next. Hit area grown on touch only (≈20px →
  30×28, negative margin keeps rows level). Found on the way: an open save or passive breakdown sat inside a tile a
  third of the phone wide, "+6" poking out of its border. Saves are now 2 to a row below `sm`; the open passive
  breakdown drops below the row, full width (the passive row stays 3 short tiles, a `responsive-ok` escape).
- Characters list: header stacks below `lg`; the card's checkbox + Visibility/delete moved out of the corners into a
  bar above the name, which wraps instead of truncating (tablet "Kest…" gone, WorldCharacters shares the card). The
  6-column stat row is a `responsive-ok` escape (fits a 300px card).
- Guard baseline: 8 hits in 6 files → 5 in 4 (CharacterDetail ×2 and CharacterList gone).
- Not covered by the e2e data, so not seen: the Spells source toggle (no character has feat/racial spells), ammunition
  controls (no ammo weapon), Arcane Shot. The deep sweep's click-into states (expanded AE groups) are not in
  `routes.js`; worth a `views` entry once T12's option lands.
- Seen, not layout (left alone): the Fighter's Items tab says "Attacks: No weapons equipped" and "Unarmored" while the
  Hands card holds a Longsword and a Shield — probably the e2e seed setting hands without `equipped`; worth a look.
- For T6: the sheet components' props are unchanged (`RestResourceControl`, `BreakdownValue`, `CharacterCard`); the
  creation wizard gets the 36px Use/stepper buttons and BreakdownValue touch padding for free.

### T9 (2026-12-22, slot 1)
**World-content routes (NPCs, organizations, locations, timeline, campaign-time; both addresses, GM and player, every
NPC/organization tab): 18 → 8 overflowing views, all 8 at phone width and all the location map viewer (T10).** 0 at
tablet, laptop, monitor. Guard baseline 8 hits in 6 files → 7 in 5 (TimelinePage left it).
- **Timeline on a phone: one side of the line.** Below `sm` every card sits right of a line down the left edge
  (`layoutTimeline(…, { oneSide })` fed by the new `shared/useMediaQuery.js`, and `ROW_GRID` drops its left column at the
  same 640px). Cards are ~280px instead of ~130px. Long events still hold a lane (what happens meanwhile moves one lane
  right); two long events of one date take a row each. Date pills start at the line. Alternating from `sm` up (tablet:
  ~220px cards, reads fine). Layout data following a breakpoint is the one place a class could not do it; the hook
  answers "wide" in jsdom so no existing test moved.
- Headers wrap (plain `flex flex-wrap`, no shared component): NPC and Location lists, NPC detail (back link above the
  name on a phone, as on the organization page). NPC detail tabs wrap like the organization/location ones; the portrait
  stacks above the core fields on a phone (they were squeezed to "Half-E").
- `LinkedContentBlock` / `MembershipBlock` headers wrap their buttons under the title; membership and linked-organization
  rows wrap their controls under the name (a `basis-40` on the name, or `flex-1 min-w-0` never wraps).
- Calendar (campaign-time): General fields stack on a phone; a month row wraps its season select + Notes + delete under
  the name (was a 25px name box); the "Season" column heading only from `lg`. The event form's date fields are a 2:1
  grid (`grid-cols-[2fr_1fr]`) rather than `grid-cols-3` + `col-span-2`, which was the guard hit.
- LocationDetail: only the header row wraps (two class edits) so T10 rebases cleanly. **Left for T10:** "Explore Map"
  past the edge on every location page at 375px (the map toolbar beside the `w-48` thumbnail strip).
- Not swept: a child location's own page (the fixture's location is the top-level one, shown embedded in the list), the
  create/link forms opened (click-into states, T12's `views`), and a player with `can_edit` (Edit/Delete in the headers).
- Seed oddity (backend, not fixed): the e2e calendar has 24 months, 1–12 twice (the calendar POST makes 12 default
  months and `seed_e2e.py` adds 12 named ones with the same `order_index`).

### Wave 3 close-out (2026-12-22, orchestrated with parallel agents)
Six tickets shipped from one session, each agent in its own worktree and slot, reviewed and shipped one at a time:
T5 (79c6313), T12 (bc2f5f8), T7 (6ee6e57), T9 (0adc674), T8 (77eeb9e + d3b5e77), T6 (40cc721).
- **Full sweep after T6, phone + tablet, 344 views: 8 overflow, all T10's** ("Explore Map" on every locations route at
  375px). Tablet 0; laptop and monitor 0 in T6's run. **Static guard baseline: 0 hits** (from 8 at T4).
- **Robert's decisions:** wide data tables scroll inside a box marked `data-scroll-x` (option A, T8); `useMediaQuery`
  kept, for layout code no class can reach, never styling (T9); touch-only sizing via `pointer-coarse:` is the pattern
  (T7, T12); `pb-16` on `<main>` stays (room for the Feedback button, T6); the Use control dropping under its text on a
  phone and the character card's control bar at every width are fine (T7).
- **For T13:** raise small buttons once in the shared `components/ui/button.jsx` (Robert, 2026-12-22) — ~1,000 tap-target
  warnings are mostly `size="sm"` buttons; T5 deleted `Login.css`'s global `html, body { overflow-x: hidden }`, so an
  unfixed page now scrolls sideways on a real device instead of clipping; the level-up ASI/feat, subclass and new-spells
  steps were not reachable with the e2e data.
- **Loose ends found, not layout (not fixed):**
  - the calendar's 24 months (above, T9) — check whether the real "create calendar" path doubles a GM's months too;
  - the e2e Fighter's Items tab says "No weapons equipped" / "Unarmored" while its Hands card shows a Longsword and a
    Shield — probably the seed sets hands without `equipped`, possibly a real mismatch between the two panels;
  - a player can open `/encyclopedia/spells/:id` and `/items/:category/:id` and sees the GM's edit form (the backend
    refuses the save) — suggested as its own session;
  - the e2e seed has no feedback report and no session `music_url`, so the sweep never sees those with content.
