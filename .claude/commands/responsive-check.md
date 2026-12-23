---
description: Run the responsive sweep — every page at phone/tablet/laptop/monitor widths, as GM and player — and read the phone and tablet screenshots
---

Check that pages work on every device (docs/tickets/responsive-design.md). Arguments: optional route filters
(substrings of App.jsx paths, comma-separated, e.g. `characters,npcs`; a leading `=` matches one whole path, e.g.
`=/campaigns` for the world list alone, with `MSYS_NO_PATHCONV=1` in Git Bash); none = every route.

The sweep runs against its OWN e2e stack (database `dnd_app_e2e[_N]`, backend :8001+10×slot, Vite :5174+10×slot),
never the dev servers or the dev database (which holds Robert's demo data). `seed_e2e.py` refuses any other database.

## Step 1 — Pick the slot

`E2E_SLOT` defaults to 0. If another session (another git worktree) is sweeping at the same time, use a different
slot in each worktree: 0, 1, 2… Never two sessions on one slot. A new slot copies slot 0's database on first run.

## Step 2 — Bring up the e2e stack

```bash
E2E_SLOT=<slot> bash scripts/e2e-up.sh        # run with run_in_background only if it is slow; it exits once up
```

It rebuilds the e2e world (GM `gm-e2e@example.com`, player `player-e2e@example.com`, password `e2e-password`) on
every run. Add `--reseed-system` after changing a compendium seed. Add `--lan` to open it from a real phone on the same
Wi-Fi (`http://<this PC's IP>:<vite port>`; the script prints the address). Do NOT run `restart-backend.sh` while a sweep
runs: it kills every Python process, the e2e backends included.

## Step 3 — Run the sweep

```bash
cd frontend && E2E_SLOT=<slot> node e2e/sweep.mjs [--only <filters>] [--widths phone,tablet] [--as gm|player] [--no-dialogs] [--engine webkit|firefox]
```

`--engine webkit` is Safari's engine (iPhone/iPad stand-in): run it too when a branch changes layout, text boxes or
anything Safari-sensitive (`dvh`, `position: sticky`, touch). Its Windows quirks (textarea scrollbars in its shots) are
in docs/systems/responsive.md.

- **Exit 1 = a view overflows**: it scrolls sideways, or content is CUT OFF at the right edge. Each is listed with the
  elements sticking out. This is the gate. **Also exit 1: a text box under 16px on a phone** (iPhone zooms in on tap;
  fixed once, in `index.css` — never by hand on a page).
- Warnings: tap targets under 40px (phone/tablet), page errors, dialogs that could not be opened, blank pages.
- Screenshots (`slot-<slot>-<engine>/` for WebKit/Firefox): `frontend/e2e/screenshots/slot-<slot>/<width>/<gm|player|anon>/<page>.png`, report in `report.json`.

## Step 4 — Read the screenshots

Open the **phone** screenshots, then the **tablet** ones, for the routes in scope (Read each PNG). The sweep only
measures overflow; read the screenshots for what it cannot see: squashed fields, labels on top of each other,
unreadably narrow columns, controls too small to tap, things hidden that should not be.

## Step 5 — Report

Tell Robert: the views that overflow (route, width, who, the culprit), what the screenshots show beyond that, and any
warnings worth acting on. On a ticket of docs/tickets/responsive-design.md, findings go under its "Findings" section.
After fixing hits of the static guard, run `npm run responsive:baseline` in `frontend/` so the baseline shrinks
(docs/systems/responsive.md).

## Step 6 — Stop the stack when done

```bash
E2E_SLOT=<slot> bash scripts/e2e-up.sh --down
```
