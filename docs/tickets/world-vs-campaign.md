# World vs Campaign — ticket worklist

**Goal:** a GM owns a **World** (e.g. Yaara) that holds shared content (locations, NPCs, calendar, timeline) and
contains several **Campaigns** (a player group plus table rules). Players see world content through layered,
section-level grants that survive the end of a campaign.
**Source list:** the `/grill` GO of 2026-12-08 (decisions below). There is no coverage report for this; the unit list is
the content types in `REVEALABLE_TYPES` (T2 onwards).
**Status:** 0/7 done.

## Decisions (settled — do not re-litigate)

- **Name: "World"** in the UI and the code. The existing "Campaign Settings" page and `frontend/src/settings/` keep their
  names (they are per-campaign rules).
- **The GM is always the World's owner**, and is the GM of every campaign in it. There are no co-GMs.
- **Owned by the World:** locations (+ maps, pins, relationships, location_npcs, links), NPCs (+ relationships), the
  calendar (seasons, months, eras, weekdays) and the timeline (+ junctions).
- **Owned by the Campaign:** members, invites, characters, session notes (+ junctions), encounters, campaign-owned
  homebrew/overrides (`owner_type='campaign'` stays keyed to a campaign: a 5e and a 5.5e campaign in one World need
  different rules), loot tables, edition / `campaign_mode` / stat rules, and the campaign's **own current date** on the
  shared calendar (moves off `campaign_calendars.current_*`).
- **One shared world timeline.** Campaigns at different points in time all edit it. Multiple timelines (per region or
  dynasty) are a future feature → `docs/backlog.md`.
- **Visibility = grants, not a boolean.** `content_grants(world_id, content_type, content_id, section NULL,
  grantee_type campaign|user, grantee_id)`. `section IS NULL` = the piece itself.
  - A player sees a piece if a grant exists to **them**, or to **any campaign they are or ever were a member of**
    (ended campaigns included). This is a union: revoking a campaign grant never removes a player grant.
  - **Pieces + sections:** every separate row is a piece (NPC, location, map, pin, timeline event, era…). Each content
    type also declares a few named sections (e.g. NPC: identity, appearance, personality, backstory, stats), and each
    section is granted separately. A section shows only if its piece is visible.
  - `gm_notes` is never a section and is never revealable. Location links and encounters stay GM-only.
- **Ending a campaign** sets a status (read-only). Its members and grants stay, so their access persists.
- **Characters can move between campaigns** in the same World. The move checks edition and campaign-homebrew
  compatibility.
- **Reveal UX: a "Shared with" picker on each item** (chips for campaigns and players, add/remove), with sections as
  a sub-choice. Bulk and session-driven reveal are not in scope.
- **Data can be wiped.** No live data needs preserving, so T1 rebuilds the schema in place rather than expand → contract.

## Built ONCE (the /grill consolidation — never per tool)

- `content_grants` model + the `REVEALABLE_TYPES` registry (content type → model, sections, field → section map).
- One resolver: `visible_ids(db, user, world_id, content_type)` + `visible_sections(...)` + `require_visible(...)`.
- One serializer helper that strips the fields of unrevealed sections.
- `require_world_gm` / `require_world_access` in `shared/dependencies.py`, replacing the 7 per-tool `_require_member` /
  `_require_gm` copies.
- One frontend `<RevealControl>` (the "Shared with" picker) + one `revealService`.
- Adding a revealable type after T2 = a registry entry + its section map + a leak test. If it needs more than that, stop:
  the abstraction is not finished.

---

## T1 — World → Campaign restructure  ⬜
- deps: none
- scope: new `backend/gm/worlds/` module (models/schemas/service/routes); `gm/campaigns/models.py` (`world_id`,
  `status` active|ended, `current_era_id/year/month_order/day`); `world_id` replaces `campaign_id` on locations, npcs,
  the calendar and the timeline; `require_world_gm` / `require_world_access`; one fresh migration (data wiped);
  frontend `WorldContext`, a World list page (replaces the campaign selection as the entry point), a World page listing
  its campaigns, routes for world content; seed script and test fixtures.
- **open question — decide with Robert at the start:** `campaign_mode: 'worldbuilding'` (`campaignFeatures.js`: a
  campaign with no characters/encounters) overlaps with the World. Either fold it away (a World with no campaigns yet
  IS world-building; the World's own pages are the no-rules view), or keep it as a campaign mode for a lore-only
  player group. Preserved-intent rule: do not remove it without his yes.
- visibility in this ticket: the existing booleans are kept, read as "visible to every campaign in the World", so the
  app stays usable until T2.
- guard: backend tests for worlds CRUD, campaign-in-world, a World's GM is GM of its campaigns, a player of campaign A
  can reach the World's content; a `TestWorldListFieldRoundTrip`; frontend tests for the World pages and context.
- done: as the GM, create Yaara, create two campaigns in it, invite a different player to each; both players see the
  same visible NPC; the old campaign-scoped data paths are gone.

## T2 — Vertical slice: grants on NPCs, end to end  ⬜
- deps: T1
- why NPCs: relationships name the other NPC, so they are the leak edge case; NPCs have the most natural sections.
- scope: `content_grants` model + migration; `REVEALABLE_TYPES` with the NPC entry and its sections; the resolver and
  section-stripping helper; NPC service and relationship endpoints switched to it; drop `npcs.is_visible_to_players`;
  grant CRUD routes; `<RevealControl>` on NPC detail; NPC list/detail render only the revealed sections.
- guard: backend tests for a campaign grant, a player grant, a campaign grant revoked while the player grant survives,
  an ended campaign's grants still apply, a player in campaign B cannot see campaign A's grant, a section hidden while
  the piece is visible, a hidden NPC never named through a relationship; extend `test_security_leaks.py`; frontend
  tests for `<RevealControl>` and section rendering; a guard test that every registered type has a leak test.
- done: reveal an NPC's identity to campaign A and its backstory only to one player; verify each player's view in the
  app; end campaign A and confirm its players still see it.

## T3 — Locations, maps and pins  ⬜
- deps: T2
- the piece-within-a-piece test: a hidden map inside a visible location, a hidden pin on a visible map.
- scope: `REVEALABLE_TYPES` entries for location, map and pin (+ location sections); locations service; drop the three
  `is_visible_to_players` columns; `<RevealControl>` on location detail, each map and each pin.
- guard: leak tests for each (a hidden map's pins never returned; a hidden location never named through
  location_npcs or relationships); frontend LocationList/LocationDetail tests updated.
- done: verified in the app with two players seeing different maps of the same location.

## T4 — Calendar eras, timeline events, per-campaign date  ⬜
- deps: T2
- scope: registry entries for era and timeline event; timeline and calendar services; drop their booleans; the
  campaign's current date replaces the calendar's; TimelinePage, TimelineTab and the calendar views read the
  campaign's date.
- guard: leak tests (a hidden event's NPC/location junctions not exposed); tests that two campaigns in one World show
  different "today" on the same calendar.
- done: two campaigns at different dates on Yaara's one timeline, each player seeing only what was granted.

## T5 — Session notes  ⬜
- deps: T2
- scope: registry entry (campaign-scoped: grantees are that campaign or its players); session_notes service; drop
  `session_notes.is_visible_to_players`; SessionList/SessionDetail.
- guard: leak tests, including linked NPCs/locations/events that the player cannot see staying hidden inside a visible
  session.
- done: verified in the app.

## T6 — Moving characters between campaigns  ⬜
- deps: T1
- scope: a GM-only move endpoint; the edition / campaign-homebrew compatibility check (block or warn — decide at the
  start of the ticket); character visibility moves to grants; CharacterList/CharacterDetail.
- guard: tests for the move, the compatibility check, and that the player's personal grants are unaffected.
- done: end campaign A, move a character into campaign B, and the player still sees everything they knew.

## T7 — Cross-campaign player view, docs, security review  ⬜
- deps: T3, T4, T5, T6
- scope: the player's World view across all their campaigns; `docs/schema.md`, `docs/api.md`, `docs/frontend-map.md`,
  a new `docs/systems/worlds-and-visibility.md` (+ its row in CLAUDE.md's docs index), CLAUDE.md's Content Hierarchy,
  Business Rules and GM Authorization sections (rewritten, kept short); `.claude/agents/security-reviewer.md` updated for
  grants.
- guard: the `security-reviewer` agent run over the whole branch; `claudeMdBudget.test.js` still green.
- done: a full QA pass by Robert across two campaigns and one ended campaign.
