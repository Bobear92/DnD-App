# Production, ready for players — ticket worklist

**Goal:** Robert's players can sign up on the live site, accept an invite to the session 0 campaign and see exactly what
was shared with them, on a database that is paid for, backed up and proven restorable. **Target: early January 2027.**
**Source list:** the `/grill` of 2026-12-26 (GO) + the open items in [post-deploy-followups.md](post-deploy-followups.md).
**Status:** 0/11 done; T5 and T6 on `main`; both reach players with T7.

**Start here:** T1 and T2 (Robert, dashboards). T5 and T6 are code and can run at the same time.

## Decisions (Robert, 2026-12-26)
- **One new Gmail account owns the app's services.** Change the email on the EXISTING Render and Cloudflare accounts; do
  not make new accounts. GitHub stays on the personal account.
- **Production starts empty.** Nothing in the old production database is kept. The local Yaara world is NOT copied: Robert
  rebuilds it by hand in production. The local copy stays untouched as reference (never wipe `dnd_app_dev`).
- **Players use a domain Robert buys**, not onrender.com. The same domain sends the email.
- **Signing up needs a code** that Robert gives his players.
- **The first player release is world-building only, and the rules are left out entirely**, for the admin too: no rules
  pages in the build, no compendium seeded, rules routes off. Rules work continues locally.
- **The GitHub repository stays public** (it is on Robert's resume). Accepted consequence: the rules text and session logs
  can still be read there. T5 cleans the live site only.
- **Locations on a phone** is future work, not part of this.

## Running in parallel
| Wave | Claude | Robert | At once | Why the rest must wait |
|---|---|---|---|---|
| 1 | T5, T6 | T1, then T2 and T3; T4 any time | 3 (2 Claude + 1 Robert) | T7 releases all of it |
| 2 | T7 | says yes | 1 | one release at a time |
| 3 | T9 | T8 and T9 dashboard steps | 2 | T10 needs both |
| 4 | T10 | T10; can start entering the world (T11) after T9 | 1 | invites wait for the rehearsal |

T5 and T6 both add a line to `backend/config.py`, `ci.yml`/docs and `docs/deployment.md`, and only one may run pytest at a
time. Bugs from T4 are fixed one at a time. **Longest chain:** T1 → T2 → T7 → T8 → T10 → T11, and the Postmark approval
inside T2 is the only wait nobody here controls.

## Rules for every ticket
- ⚠️ Say "don't screenshot" BEFORE any step that shows a QR code, database URL, API key or the sign-up code.
- Nothing is pushed to `production` without Robert's explicit yes (`/release`).
- No player is invited before T10 passes.

## T1 — The app's own Gmail account  ⬜
- deps: none · who: Robert
- scope: create the Gmail (own password, two-factor, backup codes saved off the phone, personal email as recovery). Change
  the account email on Render and Cloudflare to it. If Render is entered through GitHub, that login stays as it is.
- done: a test notification from each service reaches the new inbox, and both logins still work with two-factor.

## T2 — Domain bought, Postmark approval started  ⬜
- deps: T1 · who: Robert. **Do early: approval is a wait nobody here controls.**
- scope: buy the domain in the existing Cloudflare account. Turn on Email Routing (`hello@<domain>` → the Gmail). Open
  Postmark (if it refuses a Gmail address, sign up as `hello@<domain>`), add the DKIM and Return-Path DNS records and
  request approval. Keep the Cloudflare login on the Gmail, never on an address at the domain it controls.
- done: mail to `hello@<domain>` arrives in the Gmail; Postmark shows the domain verified and approval requested.

## T3 — Production back up on paid services  ⬜
- deps: none (T1 first is tidier) · who: Robert, Claude checks
- context: on 2026-12-26 the API did not answer (`/health` timed out at 90 s and 40 s; the static site was fine). Suspected,
  not confirmed: the free database expired ~2026-12-18, so `alembic upgrade head` in `start.sh` fails.
- scope: read the database status and API logs to confirm the cause. New **paid** Postgres in Virginia, inbound rules
  empty. Backend to Starter. Point `DATABASE_URL` at the new **internal** URL. Delete the old database once the new one works.
- done: `/health` returns 200 without a cold start, a bogus login returns 401 (proves the database answers), and the paid
  plan's backup and restore window is written into `docs/deployment.md`.

## T4 — Robert tests what is about to be released  ⬜
- deps: none · who: Robert tests, Claude fixes
- scope: Organizations ([organizations.md](organizations.md) T4) and the world-building pages on a real phone, locally.
- guard: a regression test per bug found.
- done: Robert says it is good; organizations.md T1–T4 marked tested.

## T5 — Rules left out of the production build  🔎 built 2026-12-26, on `main`, not released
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

## T6 — Sign-up code  🔎 built 2026-12-26, on `main`, not released
- built: `GET /api/auth/signup` tells the form whether to ask; register refuses with 403 before looking at the email. Try it
  locally: `E2E_SIGNUP_CODE=<code> bash scripts/e2e-up.sh`. T7 sets a long random `SIGNUP_CODE` ([deployment.md](../deployment.md)).
- deps: none · who: Claude
- scope: `SIGNUP_CODE` env var (blank = open sign-up, so dev, tests and e2e are unchanged). `POST /api/auth/register` checks it
  on the server with a constant-time compare and rate-limits wrong codes. The register form in `Login.jsx` shows the field
  only when the server says one is needed. Changing the code never affects existing accounts.
- guard: backend tests (blank, right, wrong, missing, rate limit); `Login.test.jsx`; the responsive sweep.
- done: locally, no account can be made without the code and one can be made with it.

## T7 — Release, on the new domain  ⬜
- deps: T2 (domain), T3, T4, T5, T6 · who: Claude, Robert's yes
- scope: `/release` (`main` was 23 commits and 9 migration files past v0.8.0 on 2026-12-26). Custom domains on the site and API,
  then `ALLOWED_ORIGINS`, `FRONTEND_URL`, `VITE_API_URL`, `SIGNUP_CODE` and both rules switches. **No seed scripts.**
- done: the site works at the new domain over HTTPS; the live bundle has none of T5's phrases; sign-up without the code fails.

## T8 — Email live  ⬜
- deps: T2 (approved), T7 · who: both
- scope: `EMAIL_BACKEND=postmark`, `POSTMARK_SERVER_TOKEN`, `EMAIL_FROM`, `ADMIN_NOTIFY_EMAIL` (the new Gmail). The code exists.
- fallback: if approval is late, reset links are in Render's backend logs and Robert can pass one on by hand.
- done: a real reset email reaches a Gmail and a non-Gmail inbox, not in spam; the link works once; the old password fails.

## T9 — Robert's account, admin, and proven backups  ⬜
- deps: T7 · who: both. **Before any real world data goes in.**
- scope: Robert registers and gets `is_admin` (temporary IP rule, one `UPDATE`, rule removed). Take a `pg_dump` and restore it
  into a local scratch database. A small script copies the R2 bucket to a folder on the laptop (outside OneDrive), because
  the database backup does not include images. Never store a backup in GitHub: the repository is public.
- done: the restored copy holds the same row counts and a known record; an image restored from the copy opens;
  `/admin/feedback` opens for Robert; the steps and how often to do them are in `docs/deployment.md`.

## T10 — Full rehearsal as a player  ⬜
- deps: T8 (or its fallback), T9 · who: both
- scope: on a phone and a laptop, on the live site: sign up with the code → GM invites → accept → land in the right campaign →
  see only what was shared → forgot password → send feedback. Check a hidden NPC, location and event stay hidden.
- done: every step passes with no help from Claude; the test account and test world are deleted afterwards.

## T11 — Session 0 world in, players invited  ⬜
- deps: T9 to start entering the world, T10 to invite · who: Robert
- scope: rebuild the session 0 parts of Yaara by hand, share them, take a backup, then send players the address and the code.
- done: every player has joined and seen the world; the sign-up code is changed once they are all in.
