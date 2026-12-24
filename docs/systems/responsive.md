# Responsive design

Every page and dialog works fully, for a GM and for a player, on **every device class: a phone (360px, either way up), a
tablet (768px), a laptop (1280px) and a big monitor (1920px), in Chrome, Safari and Firefox**. Players use every kind of device and any player can also be a GM, so "readable on a
phone, edit on a desktop" is not enough (Robert, 2026-12-21). The worklist is
[docs/tickets/responsive-design.md](../tickets/responsive-design.md).

## The rule

- **One component, phone-first.** Tailwind's unprefixed classes are the phone layout; `sm:` / `md:` / `lg:` / `xl:`
  add width. Never a second "mobile version" of a component — two versions drift, one cannot.
- **The sweep is the gate:** no view may scroll sideways, or be cut off at the right edge, on any device in `WIDTHS`, in any engine.
- **A wide data table may scroll sideways inside its own box, never the page** (Robert, 2026-12-22): wrap it in an
  `overflow-x-auto` box marked `data-scroll-x="<reason>"` and the sweep accepts that box. The page document scrolling
  sideways, or anything sticking out of the page outside a marked box, still fails. Only for genuine tables and
  pan/zoom surfaces (the location map viewport, whose zoomed map pans inside it), never as a way to silence a layout bug.
- **Fix through the shared pieces** below rather than by hand in each file.
- **A touchscreen has no hover.** Anything revealed on hover must also be reachable by a tap.
- **A pan/zoom surface is `touch-none` and handles its own gestures** (one finger pans, two pinch), or the browser
  zooms the whole page on a pinch. The location map is the model (`LocationDetail` `handlePanStart`, T10).
- **Side-by-side → stacked: drop `flex-1` on the phone.** A pane that is `flex-1` in a `md:flex-row` becomes a column
  item on a phone, where basis 0 overrides its explicit height and shrinks it to its content; use `md:flex-1` plus a
  phone height in `dvh` (never `vh`: a phone's address bar comes and goes).

## Shared pieces

| Piece | Where | Use it for |
|---|---|---|
| `FieldGrid` | `characters/components/sheets/Field.jsx` | rows of labelled fields: 1 column on a phone → 2 at `sm` → 3 at `md`. Never a bare `grid grid-cols-3` |
| `HOVER_REVEAL` | `shared/hoverReveal.js` | controls shown on hover (delete / edit / sharing buttons on a card): hover and keyboard focus reveal them for a mouse; `pointer-coarse:` keeps them always visible on a touchscreen. `cn('absolute top-2 right-2 flex gap-1', HOVER_REVEAL)` inside a `group` |
| `USE_ROW` / `USE_ROW_BODY` | `characters/components/sheets/classSheet/RestResourceTracker.jsx` | a row with a Use control beside a feature's text (Action Economy cards, rest-tracker rows): wraps so the control drops under the text instead of squeezing it to one word a line. The count buttons themselves are 36px on touch (`pointer-coarse:h-9`) |
| The app shell | `shared/components/layout/MainLayout.jsx`, `Sidebar.jsx` | below `md` the sidebar is a drawer behind the header's menu button; the shell uses `h-dvh` (iPhone Safari's address bar covers `h-screen`) |
| `useMediaQuery` + `SM_UP` | `shared/useMediaQuery.js` | the rare layout DATA that must follow a breakpoint (the timeline puts every card right of its line below `sm`, `layoutTimeline(…, { oneSide })`). Only when layout CODE decides it and no class can reach it; styling (sizes, visibility, columns) always stays in `sm:`/`md:` classes. Switch at the same width as the classes it pairs with; never use it to render a second version of a component (Robert, 2026-12-22) |
| Mechanics page shell | `encyclopedia/components/MechanicsPage.jsx` | every Encyclopedia mechanics page: `MechanicsPage` + `Section` + `EditionToggle`. Header and body share one centred `max-w-3xl` column (a readable line length on a monitor) with `px-4` on a phone, `px-6` from `sm`; header actions drop under the title on a phone. `ReferencePageHeader` is the header alone for the class / subclass / maneuvers pages |
| `DialogContent` | `components/ui/dialog.jsx` | every dialog: a margin at a phone's sides (`w-[calc(100%-1rem)]`), never taller than the screen (`max-h-[calc(100dvh-2rem)] overflow-y-auto`, so its buttons stay reachable), a 40px close button. A call site sets only its own `max-w-*` (and its own `max-h`/`overflow` if it scrolls an inner list) — never repeat the phone fit per dialog |
| Room for the Feedback button | `MainLayout.jsx` (`<main className="… pb-16">`) | the floating Feedback button is fixed bottom-right; the padding lets a page's last row (a wizard's Next, a Save) scroll clear of it |
| Character-sheet tab bar | `CharacterDetail.jsx` | wraps into rows below `lg`, an equal-width grid from `lg`. A page-wide sideways-scrolling strip counts as overflow, so wrap instead |

**Wide data tables:** the class progression table (`ClassOverview`, marked `data-scroll-x="class progression
table"`) fits every class from 1280px, but a full caster's is wider than a phone or a tablet's content column
(Sorcerer 654px, Bard 611, Wizard 553 in 341 on a phone), so there it scrolls inside its box. The sweep visits the
class page for the fixture's Fighter AND for Sorcerer (`variants` in `e2e/routes.js`), so the marked box is really
exercised: without the marker the Sorcerer views fail at phone and tablet.

## The static guard (a ratchet)

`src/test/responsiveGuard.test.js`, detector in `scripts/responsive-guard.mjs`. In non-test `.jsx` it flags:

- **grid** — `grid-cols-N` with N ≥ 3 and no breakpoint `*:grid-cols-*` on the same line;
- **width** — an unprefixed `w-[NNNpx]` / `min-w-[NNNpx]` over 320px;
- **hover** — `opacity-0` + `group-hover:` with no `pointer-coarse:` (use `HOVER_REVEAL`).

Existing hits are in `src/test/responsiveGuard.baseline.json`, one line per file, sorted. A new hit fails `npm test`;
so does a baseline bigger than what is left, so it can only shrink. After fixing hits, run
`npm run responsive:baseline` (in `frontend/`) to regenerate it. On a rebase conflict in the baseline, re-run that
command rather than merging by hand.

**Escape a real exception** (a 3-column row of short badges that fits at 375px) with a comment holding a reason, on the
line or the line above: `{/* responsive-ok: three short badges fit at 375px */}`. An escape without a reason does
not count.

The guard is a heuristic: "the same element" is approximated by the same source line, and it cannot see a long word,
a wide table or a button row. That is what the sweep is for.

## Devices — validated automatically, not by hand

**Future development is validated by CI, not by device passes** (Robert, 2026-12-23: "make sure this is not how we
are planning to validate"). Every push to `main` and every PR runs the sweep on every device class × every engine:

| `WIDTHS` row | Size | Stands in for | Checks |
|---|---|---|---|
| `phone` | 360×780, touch, mobile | every phone: many Androids are 360; the Pixel (412) and iPhones (375–440) are wider | overflow, 16px text boxes, tap targets |
| `phone-landscape` | 844×390, touch, mobile | any phone turned sideways: the `md` layout (desktop sidebar) on a short screen | same |
| `tablet` | 768×1024, touch | iPad / Android tablet portrait | same |
| `laptop`, `monitor` | 1280×800, 1920×1080 | mouse | overflow |

| Engine | Stands in for |
|---|---|
| `chromium` (isMobile on phones) | Chrome on Android — the Pixel |
| `webkit` | Safari — iPhone and iPad (no isMobile: Windows-scale quirk, below) |
| `firefox` | Firefox, desktop and Android |

A new device class is ONE row in `WIDTHS` (`touch` / `mobile` flags drive every check), guarded by
`responsiveRoutes.test.js`. **What emulation cannot see** — a real on-screen keyboard covering a field, gesture feel and
scroll momentum, a Safari bug that only the shipping iOS build has, performance on a slow phone — is a short manual
look on a real phone before a `/release` with big UI changes, not on every change.

## The sweep

`/responsive-check` (`.claude/commands/responsive-check.md`): Playwright against its own e2e stack
(`E2E_SLOT=N bash scripts/e2e-up.sh` — database `dnd_app_e2e[_N]`, never the dev DB), every route in
`e2e/routes.js` as GM, player and logged out, on every device in `WIDTHS`, every tab of the tabbed pages, and the dialogs a
route visit never opens. Exit 1 = a view overflows; tap targets under 40px are warnings. Phone and tablet are emulated touch devices (`pointer-coarse:` styles apply); a tall full-page screenshot turns Chromium's touch emulation off, so the sweep turns it back on after every shot. Read the phone and tablet
screenshots for what it cannot measure (squashed fields, overlapping labels). Details of the files are in
[frontend-map.md](../frontend-map.md#responsive-sweep-e2e).

**Three engines (T13, 2026-12-22)** — `node e2e/sweep.mjs --engine webkit|firefox` (default `chromium`). WebKit is
Safari's engine: it stands in for an iPhone at phone width and an iPad at tablet width, since Robert has only a Pixel.
Non-Chromium screenshots go to `screenshots/slot-N-<engine>/`. Install once: `npx playwright install webkit firefox`.
WebKit on Windows has three display-scale quirks the sweep works around (at 125%, a 375px viewport laid out at
300 CSS px): it measures the OS scale once and asks for a viewport that much bigger; it runs with touch but not
`isMobile` (whose layout viewport uses raw pixels); and it takes a tall ordinary screenshot instead of `fullPage`
(which crops). The fourth quirk is not worked around: **textareas show a sideways scrollbar and a clipped
placeholder in WebKit screenshots** — Chromium wraps them correctly and real Safari has no OS scale, so ignore it.
Dialogs are measured BEFORE the screenshot: WebKit's tall-screenshot resize can lay a dialog out against the tall size for a moment (a false "does not fit" in CI). The scroller check skips textareas (they wrap and never scroll sideways; a too-wide one still shows as sticking out).

**Text boxes under 16px on a touchscreen fail the sweep** (every engine, phone either way up and tablet): iPhone and
iPad Safari zoom the whole page in when one is tapped and do not zoom back. ~140 call sites pass `text-sm`/`text-xs` to Input/Textarea, so the fix is ONE unlayered
rule at the end of `src/index.css` (16px below `md` OR on `pointer: coarse` — a phone sideways is wider than `md` — for inputs, textareas, selects and `contenteditable`); it must stay
outside any `@layer` or Tailwind's utilities beat it (`iosInputZoom.test.js`). Don't fix a page's text box by hand.

**Tap targets: 40px on a touchscreen, set in the SHARED components** (Robert's call, 2026-12-23). `Button`, `Input`,
`SelectTrigger`, `TabsTrigger` (+ `TabsList` `min-h-12`) and the sidebar links carry `pointer-coarse:min-h-10` (Button
also `min-w-10`), so mouse layouts are untouched. `min-*`, never `h-*`: a call site that shrinks a control (`h-7 w-7`,
a wrapping `h-auto` tab list) keeps its own height class and the minimum still wins on touch, and tailwind-merge keeps
both. A hand-rolled icon button gets `pointer-coarse:p-3` for a 16px icon, `p-2.5` for a 20px one. Guarded by
`touchTargets.test.jsx`. The rest (~1,300 warnings, ~60 hand-written controls: inline text links, chips, the Inspiration
−/+) stay WARNINGS, not failures; fix one when you are in its file anyway.

`/ship-it` runs it (Step 3c) on the routes a UI branch touched and shows Robert the phone screenshots before the commit.

**In CI (T14)** — the `responsive` job in `.github/workflows/ci.yml` runs the FULL sweep (a matrix of chromium, webkit
and firefox, `fail-fast: false`; every route × every device × GM/player, the dialogs) on every push to `main`/`production` and every PR; exit 1 fails the build. It rebuilds
what `scripts/e2e-up.sh` does (that script is Windows-only) as workflow steps: Postgres service → `dnd_app_e2e` via
`E2E_DATABASE_URL` (seed_e2e.py's refusal still applies) → `alembic upgrade head` → the compendium seeds (`seed_spells`
and `seed_items` download from dnd5eapi.co, so each seed is retried 3×) → `seed_e2e.py` → uvicorn :8001 + Vite :5174.
Screenshots, `report.json` and the two server logs upload as the `responsive-sweep-<engine>` artifact **even on failure** — open
it from the run's Summary page to see what overflowed. The job is pinned to `ubuntu-24.04`: `ubuntu-latest` moved to 26.04, where Playwright 1.60 cannot install Chromium. Guarded by
`src/test/ciSweepJob.test.js` (the job exists, runs the unfiltered sweep, can't `continue-on-error`, uploads `always()`).
