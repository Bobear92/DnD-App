# Production, ready for players — ticket worklist

**Goal:** Robert's players can sign up on the live site, accept an invite to the session 0 campaign and see exactly what
was shared with them, on a database that is paid for, backed up and proven restorable. **Target: early January 2027.**
**Source list:** the `/grill` of 2026-12-26 (GO) + the open items in [post-deploy-followups.md](post-deploy-followups.md).
**Status (2026-12-27):** T1–T9 done (T4 removed): v0.9.1 is live at https://calledtothefire.com.

**Start here:** T10.

## Decisions (Robert, 2026-12-26)
- **One new Gmail account owns the app's services.** Change the email on the EXISTING Render and Cloudflare accounts; do
  not make new accounts. GitHub stays on the personal account.
- **Production starts empty.** Nothing in the old production database is kept. The local Yaara world is NOT copied: Robert
  rebuilds it by hand in production. The local copy stays untouched as reference (never wipe `dnd_app_dev`).
- **The app is called "Called to the Fire"**, at **`calledtothefire.com`** (bought 2026-12-26). It replaces "The Adventurer's Codex".
  Players use that domain, not onrender.com, and the same domain sends the email.
  | Address | Used for | Connected |
  |---|---|---|
  | `calledtothefire.com` (`www` redirects to it) | the site | yes, since T7 |
  | `api.calledtothefire.com` | the backend | yes |
  | `images.calledtothefire.com` | uploads (R2) | yes |
  | `hello@calledtothefire.com` | sends the app's email; replies are forwarded to the app's Gmail | yes |
- **Signing up needs a code** that Robert gives his players.
- **The first player release is world-building only, and the rules are left out entirely**, for the admin too: no rules
  pages in the build, no compendium seeded, rules routes off. Rules work continues locally.
- **The GitHub repository stays public** (it is on Robert's resume). Accepted consequence: the rules text and session logs
  can still be read there. T5 cleans the live site only.
- **Locations on a phone** is future work, not part of this.

## Running in parallel
| Wave | Claude | Robert | At once | Why the rest must wait |
|---|---|---|---|---|
| 1–3 | done (T5, T6, T6b, T7, T9) | done (T1, T2, T3, T8, T9) | – | – |
| 4 | T10 | T10; can start entering the world (T11) now | 1 | invites wait for the rehearsal |

Only one session may run pytest at a time. **Longest chain now:** T10 → T11.
Postmark is already approved, so no wait outside our control is left.

## Rules for every ticket
- ⚠️ Say "don't screenshot" BEFORE any step that shows a QR code, database URL, API key or the sign-up code.
- Nothing is pushed to `production` without Robert's explicit yes (`/release`).
- No player is invited before T10 passes.

## T1 — The app's own Gmail account  ✅ 2026-12-26
- who: Robert
- done: the Gmail exists with two-factor, and Render and Cloudflare use it. GitHub stays personal. **Its address and how the logins
  are stored stay out of this repository**, which is public.

## T2 — Domain bought, Postmark approved  ✅ 2026-12-26
- who: Robert
- done: `calledtothefire.com` bought at Cloudflare ($11.17 a year, auto-renew on). `hello@` is forwarded to the Gmail (tested from
  outside). Postmark: DKIM and Return-Path verified, DMARC added, **approved the same day**, and a test email reached the inbox.
- how it is set up: [deployment.md](../deployment.md#domain-and-email).

## T3 — Production back up on paid services  ✅ 2026-12-26
- who: Robert, Claude checks
- cause, confirmed: the free database had expired, so the backend could not start properly.
- done: new paid Postgres `called-to-the-fire-db` and `DATABASE_URL` pointed at it; backend on the $7 plan. `/health` 200 in
  under 0.3 s, a bogus login 401; `api.` and `images.` addresses connected; restore window (3 days) in deployment.md.
- [x] Robert: deleted the expired `dnd-app-db`.
- [x] Robert: confirmed the new database's inbound IP rules are empty.
- [x] Claude: `/health` answered in 0.4 s after 27 idle minutes (no cold start).

## T4 — removed (Robert, 2026-12-26)
Testing Organizations is feature work, not production setup, so it no longer blocks the release. It stays open in
[organizations.md](organizations.md) T4.

## T5 — Rules left out of the production build  ✅ released in v0.9.0
- built: rules routes moved to `rulesRoutes.jsx`, swapped for `rulesRoutes.off.jsx` by `vite.config.js` when the switch is
  off. Bundle 2.8 MB → 1.3 MB with no rules phrase in it. Walked every page and tab as GM and player on
  `bash scripts/e2e-up.sh --rules-off`: no failed request, page error or link to a rules page. How it works:
  [deployment.md](../deployment.md#rules-left-out-of-production).
- deps: none · who: Claude
- scope: ONE switch, default ON so local work and tests are unchanged: `RULES_ENABLED` (backend) + `VITE_RULES_ENABLED`
  (frontend build).
  - Frontend: `campaignFeatures()` stays the only place that decides. With the switch off, every rules feature is off,
    including the `null` campaign that world pages pass (today `null` means everything on: NPC stat block, characters).
    The rules routes, the world Characters pages and their imports drop out of the bundle; the mode setting is hidden.
  - Backend: new and updated campaigns are always `worldbuilding`; compendium, character, encounter and loot-table routes
    are not mounted.
  - Also set the browser tab title (today it says "frontend").
- guard: backend tests with the switch off (routes 404, mode forced); `campaignFeatures` tests incl. `null`; **a CI step that
  builds with the switch off and fails if known rules phrases** ("Rune Knight", "Commander's Strike", "superiority die",
  "Metamagic") **appear anywhere in `dist/`**. The live bundle of 2026-12-26 contains all four.
- risk: shared components may import rules data indirectly. If removing it spreads past the routes and a few pages, stop and
  tell Robert before continuing.
- done: a switched-off build runs locally; a GM and a player can use every world-building page with no broken link.

## T6 — Sign-up code  ✅ released in v0.9.0
- built: `GET /api/auth/signup` tells the form whether to ask; register refuses with 403 before looking at the email. Try it
  locally: `E2E_SIGNUP_CODE=<code> bash scripts/e2e-up.sh`. T7 sets a long random `SIGNUP_CODE` ([deployment.md](../deployment.md)).
- deps: none · who: Claude
- scope: `SIGNUP_CODE` env var (blank = open sign-up, so dev, tests and e2e are unchanged). `POST /api/auth/register` checks it
  on the server with a constant-time compare and rate-limits wrong codes. The register form in `Login.jsx` shows the field
  only when the server says one is needed. Changing the code never affects existing accounts.
- guard: backend tests (blank, right, wrong, missing, rate limit); `Login.test.jsx`; the responsive sweep.
- done: locally, no account can be made without the code and one can be made with it.

## T6b — Name the app  ✅ released in v0.9.0
- who: Claude
- built: login page name and tagline ("Come sit by the fire, and let's tell stories together."), browser tab title and flame icon
  (`public/flame.svg`), and the name in every account email, read from `settings.app_name`.
- guard: `Login.test.jsx`; the subjects in `test_password_reset.py`.

## T7 — Release, on the new domain  ✅ 2026-12-26 (v0.9.0, `c70a3ce`)
- deps: T3, T5, T6, T6b · who: Claude, Robert's yes
- scope: `/release` (`main` was 23 commits and 9 migration files past v0.8.0 on 2026-12-26). Then set `SIGNUP_CODE`, both
  rules switches, `ALLOWED_ORIGINS` and `FRONTEND_URL` (`https://calledtothefire.com`), `VITE_API_URL`
  (`https://api.calledtothefire.com`) and `VITE_UPLOADS_URL` (`https://images.calledtothefire.com`). **No seed scripts.**
- order: connect `calledtothefire.com` and `www` to the site **only after** the rules-free build is live and checked.
- also: the addresses in `.claude/commands/release.md` and deployment.md.
- checked from outside: HTTPS and the `www` redirect; no rules phrase in the live files; rules routes and `/docs` 404; register without a
  code or with a wrong one 403; database migrated and answering. Not checked by a person yet: logging in and using it (T9, T10).
- done: the site works at the new domain over HTTPS; the live bundle has none of T5's phrases; sign-up without the code fails.

## T8 — Email live  ✅ 2026-12-27
- who: both (settings only, no code)
- done: the four Render variables are set. Welcome, reset, password-changed and new-account emails all arrive; the reset link works
  once and the old password is refused. **Gmail:** everything in the inbox. **Yahoo:** the first two went to spam although SPF, DKIM
  and DMARC all pass, most likely because the domain is new. Accepted by Robert; T11 tells players to look there.
- later: once mail arrives reliably, consider tightening DMARC from `p=none` to `p=quarantine`. It does not fix the spam folder.

## T9 — Robert's account, admin, and proven backups  ✅ 2026-12-27
- deps: T7 · who: both. **Before any real world data goes in.**
- code needed: only the small R2 copy script below; it doesn't block T7.
- scope: Robert registers and gets `is_admin` (temporary IP rule, one `UPDATE`, rule removed). Take a `pg_dump` and restore it
  into a local scratch database. A small script copies the R2 bucket to a folder on the laptop (outside OneDrive), because
  the database backup does not include images. Render can only restore the past 3 days, so our own copies matter. Never store a backup in GitHub: the repository is public.
- built: `backend/backup_uploads.py` (13 tests); steps in [deployment.md](../deployment.md#backups). Dump, restore and row-count
  commands rehearsed on the local e2e database first.
- [x] Robert: a small test world on the live site with one NPC portrait, so the backup has something to prove.
- found here (v0.9.0 bug): creating or saving an NPC with an empty Race crashed the page (a 422's `detail` list put on the screen).
  Fixed on this branch: race is optional everywhere, and `lib/apiClient.js` turns any validation list into text. Released in v0.9.1 (2026-12-27).
- [x] Live dump taken and restored locally: 56 tables with identical row counts, same constraints, the test NPC present, `alembic
  check` clean. A plain `pg_restore` fails on Render's `pg_attver` column setting; the working steps are in deployment.md.
- [x] Claude: admin `UPDATE` (one row).
- [x] Robert: IP rule removed; Claude checked from the laptop that the database refuses connections.
- [x] Robert: read-only R2 token in the env file; Claude: 5 files copied, a second run copied none, the test NPC's portrait opens
  and is identical to the live one, and the token is refused when it tries to write. 4 of the 5 files (2 character images, 2 maps)
  are leftovers of the old database that nothing in the app refers to.
- [x] Robert: `/admin/feedback` works on the live site.
- done: the restored copy holds the same row counts and a known record; an image restored from the copy opens;
  `/admin/feedback` opens for Robert; the steps and how often to do them are in `docs/deployment.md`.

## T10 — Full rehearsal as a player  ⬜
- deps: T8, T9 · who: both
- scope: on a phone and a laptop, on the live site: sign up with the code → GM invites → accept → land in the right campaign →
  see only what was shared → forgot password → send feedback. Check a hidden NPC, location and event stay hidden, and that an
  uploaded map loads from `images.calledtothefire.com`.
- the player is the throwaway Gmail account made in T8. The app cannot delete a user, so it goes with a reviewed database step at the end.
- [x] Robert: Part 1 (GM builds the `Rehearsal` world: one shared and one hidden NPC, location and event) · [x] Part 2 (player on a
  phone, with the T8 account: invite, accept, only the shared NPC, location, map and event seen) · [x] Part 3 (hidden pages refused by address, password reset, feedback) · [ ] Part 4 (delete the world and the test accounts).
- found here, fixed on `feature/t10-rehearsal`, needs a release: an opened event's NPC / location / organization picker vanished
  with no word when nothing was left to link (`NothingToLink`); the Upload Map box pointed to a share icon that is gone; the GM's
  Player View showed sections shared with no one, and two GM-only tabs (the server never sent them to a real player); a player
  with shared events but no shared era got "No Timeline Yet".
- done: every step passes with no help from Claude; the test account and test world are deleted afterwards.

## T11 — Session 0 world in, players invited  ⬜
- deps: T9 to start entering the world, T10 to invite · who: Robert
- scope: rebuild the session 0 parts of Yaara by hand, share them, take a backup, then send players the address and the code, with this line:
  "The welcome email may land in your spam folder. If it does, mark it Not spam so password resets reach you."
  Check the database's storage use afterwards: when it is full the app stops saving, and autoscaling is off.
- done: every player has joined and seen the world; the sign-up code is changed once they are all in.
