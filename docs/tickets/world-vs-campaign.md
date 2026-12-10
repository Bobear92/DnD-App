# World vs Campaign — ticket worklist

**Goal:** a GM owns a **World** (e.g. Yaara) that holds shared content (locations, NPCs, calendar, timeline) and
contains several **Campaigns** (a player group plus table rules). Players see world content through layered,
section-level grants that survive the end of a campaign.
**Source list:** the `/grill` GO of 2026-12-08 (decisions below). There is no coverage report for this; the unit list is
the content types in `REVEALABLE_TYPES` (T2 onwards).
**Status:** ✅ All done (T1–T7; T7 QA'd by Robert 2026-12-09).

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
- **Everything starts hidden (Robert, 2026-12-08, T3).** A migration that retires a visibility flag shares NOTHING in its
  place — not even with the campaign that had it; the GM re-shares with the Sharing controls. (A first draft of T2/T3
  shared every visible row with every campaign of the world, which reached a campaign that never had it.) Applies to
  T4–T6 too.

## Built ONCE (the /grill consolidation — never per tool)

- `content_grants` model + the `REVEALABLE_TYPES` registry (content type → model, sections, field → section map).
- One resolver: `visible_ids(db, user, world_id, content_type)` + `visible_sections(...)` + `require_visible(...)`.
- One serializer helper that strips the fields of unrevealed sections.
- `world_of_campaign` / `world_role` / `require_world_access` / `require_world_gm` in `backend/gm/worlds/access.py`
  (built in T1; the world-content services' local `_require_*` are now one-line wrappers over it).
- One frontend `<RevealControl>` (the "Shared with" picker) + one `revealService`.
- Adding a revealable type after T2 = a registry entry + its section map + a leak test. If it needs more than that, stop:
  the abstraction is not finished.

---

## T1 — World → Campaign restructure  ✅
- deps: none
- shipped:
  - `backend/gm/worlds/` (World model, CRUD routes at `/api/gm/worlds`, `access.py`); `campaigns.world_id`;
    `POST /api/gm/campaigns` takes an optional `world_id` (left out → a new world named after the campaign).
  - `world_id` replaces `campaign_id` on locations, location_relationships, npcs, campaign_calendars (one per world),
    timeline_events; npc_player_relationships became per world (unique npc + user).
  - Migration `b7c1d2e3f4a5` KEEPS data: each campaign became a world with the same id, so upload paths still resolve.
  - **URLs unchanged:** world content is still reached through `/campaigns/:campaignId/...`; services resolve the
    campaign to its world. That left ~90 frontend files untouched. No `WorldContext` or world routes were needed.
  - Frontend: the `/campaigns` page is now "Your Worlds" (worlds → campaigns, Create New World, GM-only Add Campaign),
    rewritten in Tailwind (legacy `CampaignSelection.css` deleted); `worldService`.
  - Docs: `docs/systems/worlds-and-visibility.md`, schema, api, frontend-map, backend-tests.
- moved out: the campaign `status` (active | ended) → T2, where ended campaigns first matter; the per-campaign current
  date → T4.
- **`campaign_mode` stays (Robert, 2026-12-08):** it remains a per-campaign setting, and its job is the toggle for
  whether players in that campaign can make characters (`worldbuilding` = lore only, no characters). Keep reading it
  only through `campaignFeatures.js`; it moves with the campaign, not to the World.
- visibility in this ticket: the existing booleans are kept, read as "visible to every campaign in the World", so the
  app stays usable until T2.
- guard: `tests/test_worlds.py` (30), `CampaignSelection.test.jsx` (17), `worldService.test.js` (7).
- not yet verified by hand: two campaigns with different players in one world (covered by tests; Robert's QA).

## T1b — Build a world before any campaign exists  ✅
- deps: T1
- why: Robert (2026-12-08): a GM usually builds the world first, before any campaign.
- shipped: world content mounted under `/api/gm/worlds/{world_id}/…` as well as under a campaign (one router, two
  prefixes, `scope_world_id`); NPC list/create by world. Frontend: "Build World" on Your Worlds → `/worlds/:worldId/…`,
  the same four pages driven by `useContentScope()`; sidebar shows only the world tools; session links and Player
  Relationships hidden on a world.
- guard: `TestWorldLevelAddresses` (both prefixes match route for route), `contentScope.test.jsx`,
  `worldPages.test.jsx`.
- T2 must make `<RevealControl>` work on both addresses (it should take the page's `scope`).

## T2 — Vertical slice: grants on NPCs, end to end  ✅
- deps: T1
- why NPCs: relationships name the other NPC, so they are the leak edge case; NPCs have the most natural sections.
- also: `campaigns.status` (active | ended, GM sets it on Campaign Settings; ended = read-only), moved here from T1.
- scope: `content_grants` model + migration; `REVEALABLE_TYPES` with the NPC entry and its sections; the resolver and
  section-stripping helper; NPC service and relationship endpoints switched to it; drop `npcs.is_visible_to_players`;
  grant CRUD routes; `<RevealControl>` on NPC detail; NPC list/detail render only the revealed sections.
- guard: backend tests for a campaign grant, a player grant, a campaign grant revoked while the player grant survives,
  an ended campaign's grants still apply, a player in campaign B cannot see campaign A's grant, a section hidden while
  the piece is visible, a hidden NPC never named through a relationship; extend `test_security_leaks.py`; frontend
  tests for `<RevealControl>` and section rendering; a guard test that every registered type has a leak test.
- done: reveal an NPC's identity to campaign A and its backstory only to one player; verify each player's view in the
  app; end campaign A and confirm its players still see it.
- verified: Robert in the app (identity to the campaign, backstory to one player, a second campaign's player sees
  nothing, ending the campaign keeps both views); `security-reviewer` pass — no HIGH/MEDIUM findings.
- shipped (2026-12-08, branch feature/world-grants-npcs):
  - `content_grants` + `campaigns.status` (migration `c8e2f4a6b1d3` drops `npcs.is_visible_to_players` and shares
    nothing — edited in T3, before release, to the "everything starts hidden" rule below).
  - `gm/worlds/visibility.py`: `REVEALABLE_TYPES` (npc: identity, appearance, personality, backstory, whereabouts,
    stats), `ContentView` (one query; `can_see` / `visible_ids` / `sections` / `require` / `redact`), `grant_everything`,
    `delete_grants`, `shared_ids`. Grant routes on the world: `GET grantees`, `GET|PUT grants/{type}/{id}`.
  - NPC service + every other surface naming an NPC (relationships, location cards, session + timeline links, character
    NPC links) read through it. A location's "last seen here" also needs `whereabouts`.
  - `<RevealControl>` + `revealService` take the row's `world_id`, which is how one control works on both addresses.
  - Ended = read-only: invites, invite accepts and character create/update/delete → 400 (`require_campaign_active`);
    session notes and encounters stay writable for the GM. Reopen by setting `active`.
  - NPC create paths: the NPC list dialog lost its checkbox (sharing is on the NPC page); the session and character
    forms send `share_with_campaign`; a player who creates an NPC from their sheet is always granted it.
- guard: `test_content_grants.py` (all seven listed cases + the done scenario + API + registry guards),
  `test_security_leaks.py::TestLeakNpc`, `TestCampaignStatus`; frontend `RevealControl.test.jsx`, `revealService.test.js`,
  NPCDetail/NPCList/CampaignSettingsPage/CampaignSelection/SessionDetail/CharacterDetail additions.

## T3 — Locations, maps and pins  ✅ (Robert QA'd in the app 2026-12-08)
- deps: T2
- the piece-within-a-piece test: a hidden map inside a visible location, a hidden pin on a visible map.
- scope: `REVEALABLE_TYPES` entries for location, map and pin (+ location sections); locations service; drop the three
  `is_visible_to_players` columns; `<RevealControl>` on location detail, each map and each pin.
- guard: leak tests for each (a hidden map's pins never returned; a hidden location never named through
  location_npcs or relationships); frontend LocationList/LocationDetail tests updated.
- done: verified in the app with two players seeing different maps of the same location.
- decided (Robert, 2026-12-08): pin sharing inside the pin Edit dialog; a pin's description is its own section. Maps
  first shipped behind a share icon on each thumbnail; in QA Robert shared the location and expected its map to follow
  ("shouldn't the map permissions just be one of the options I toggle"), so each map is now a `Map: <name>` chip on the
  location's own grantee rows (still its own `map` grant; ON when a grantee is added — adding shares everything). Also
  from that QA: the top-level location's page IS the Locations page, and a player's hierarchy starts at the uppermost
  location they can see (their town, before the world).
- shipped (branch feature/world-grants-locations):
  - Registry: location (details, lore, environment, adventure — its Info cards), map (no sections), pin (description).
    `RevealableType.world_query` places a map / pin in its world (no `world_id` column) — the one registry extension.
  - Migration `d4f1a7c9e2b6` drops the three flags and shares nothing. The two `PATCH …/visibility` routes are gone.
  - Locations service reads through `content_view`; nested: a map needs its location visible, a pin its map. A hidden
    location is never named as a parent, a pin link, a `pin_child_id`, a relationship side, an NPC's
    `last_known_location_id` or a session/timeline link. Deletes take the maps' and pins' grants.
  - `POST …/locations` `share_with_campaign_id` (the session link card's "Share with this campaign" box).
  - Frontend: LocationDetail Sharing tab, map share dialog, pin picker in the Edit dialog, Shared/Not shared badges,
    player Info cards gated by `revealed_sections`; LocationList read-only shared marker; create dialog lost its box.
- guard: `TestLeakLocation` / `TestLeakMap` / `TestLeakPin` (incl. two players seeing different maps of one location),
  `TestLocationSharing` in test_locations.py, test_security_review's cross-world share; LocationList/LocationDetail/
  SessionDetail tests.

## T4 — Calendar eras, timeline events, per-campaign date  ✅ (Robert QA'd in the app 2026-12-09)
- deps: T2
- fix while here (T2 security review): the timeline list's `?npc_id=` filter tells a player which visible events link
  a HIDDEN NPC id. Drop the filter for players unless they can see that NPC (same for sessions in T5). The same holds
  for `?location_id=` and a hidden location (found in T3).
- scope: registry entries for era and timeline event; timeline and calendar services; drop their booleans; the
  campaign's current date replaces the calendar's; TimelinePage, TimelineTab and the calendar views read the
  campaign's date.
- guard: leak tests (a hidden event's NPC/location junctions not exposed); tests that two campaigns in one World show
  different "today" on the same calendar.
- done: two campaigns at different dates on Yaara's one timeline, each player seeing only what was granted.
- shipped (branch feature/world-vs-campaign-t4):
  - Registry: `era` (no sections; `world_query` through its calendar), `timeline_event` (`description` section).
  - Migration `e5a2b8c1d9f3`: `campaigns.current_*` (copied from each world's calendar), drops the calendar's date (the
    circular FK is gone) and the two `is_visible_to_players` flags; shares nothing. Both `PATCH …/visibility` routes gone.
  - Calendar: `scope_campaign_id` beside `scope_world_id` — the campaign address reads/writes that campaign's date (null
    for a player of another campaign); the world address has none (PUT with a date → 400). Eras through grants.
  - Timeline: `EraDating` is the one place era dates are built (events, sessions, character events); hidden era ids
    blanked; sections redacted; `share_with_campaign_id` on create; deletes take grants. The `?npc_id=` /
    `?location_id=` oracle fixed, and `?event_id=` on sessions.
  - Character timeline events: the player author is granted it; `share_with_campaign` also grants the campaign.
  - Frontend: TimelinePage share dialogs (event + era) via `<RevealControl>`, Not shared / Shared markers, player view by
    `is_shared`, no visibility boxes, world shows "no current date"; CalendarTab the same note; NPCDetail "Share with this
    campaign"; SessionDetail/CharacterDetail send the share fields. `settings/pages/TimelineTab.jsx` deleted (orphaned
    since TimelinePage replaced it in 0b555bd).
- guard: `TestLeakEra`, `TestLeakTimelineEvent`, `TestCampaignDates`, `TestCharacterTimelineEventGrants`; TimelinePage
  sharing tests, CalendarTab + worldPages world-date tests, CharacterDetail share box.
- verified: Robert in the app — two campaigns of one world at different dates; an event/era shared with one campaign
  not seen by the other; a new world's Timeline shows the "no current date" note while its campaign's Dashboard keeps
  its own date; nothing from Yaara shows in the new world.
- passed to T5: a session's own `era_id` is still returned as stored (only its `era_dates` are filtered), and the
  session service still blanks `gm_notes` by mutating the ORM row — fix both when sessions move to grants.

## T5 — Session notes  ✅ (Robert QA'd in the app 2026-12-09)
- deps: T2
- fix while here: the sessions list's `?npc_id=` / `?location_id=` filters have the same hidden-piece oracle as the
  timeline's (see T4; `?event_id=` was fixed in T4). Also the two T4 hand-offs above (session `era_id`, ORM mutation).
- scope: registry entry (campaign-scoped: grantees are that campaign or its players); session_notes service; drop
  `session_notes.is_visible_to_players`; SessionList/SessionDetail.
- guard: leak tests, including linked NPCs/locations/events that the player cannot see staying hidden inside a visible
  session.
- done: verified in the app.
- shipped (branch feature/world-vs-campaign-t5):
  - Registry: `session`, no sections — all or nothing (Robert, 2026-12-09: "notes are just what happened… I don't see
    why you should hide parts of it"; a first draft had summary / notes / music sections). The one registry extension: `campaign_query` marks
    campaign-scoped content — `set_grant` refuses any grantee but its campaign or that campaign's players (400), and
    `GET grantees?content_type=&content_id=` narrows the picker (RevealControl always passes the piece).
  - Migration `f1b3c5d7e9a2` drops `session_notes.is_visible_to_players`, shares nothing. `PATCH …/visibility` gone.
  - Service: reads through `content_view`; responses built as dicts + `view.redact` (the ORM row is never mutated —
    T4 hand-off); hidden `era_id` blanked via `EraDating.era_id` (T4 hand-off); `?npc_id=` / `?location_id=` oracle
    fixed; create takes `share_with_campaign`; create now also saves `music_description` (it was dropped); session
    delete takes its grants; campaign delete takes its sessions' grants and the grants made to it.
  - Frontend: SessionDetail Sharing button + `<RevealControl>` dialog, Not shared badge, no visibility box, a player
    sees the notes card only when `content` is shared; SessionList Not shared badge, "Share with this campaign" on
    create, no eye toggle; the Sessions cards on NPCDetail / LocationDetail / Timeline EventDetail read `is_shared`.
  - From QA (Robert, 2026-12-09): the bare share icon was hard to find and read as "send a link" → one shared
    `VisibilityButton` (eye + the word "Visibility") on SessionDetail and the Timeline's events and eras; the share icon
    is gone from the picker heading and the location Shared badge too.
  - Fixed while here: RevealControl's map-chip test was a SLOW_MOCKS flake (asserted a service-call side effect
    synchronously).
- guard: `TestLeakSession` (+ TestLeakEra's session `era_id`), `TestSessionSharing`; SessionList/SessionDetail/
  revealService/RevealControl/NPCDetail/LocationDetail tests.

## T6 — Moving characters between campaigns  ✅ (Robert QA'd in the app 2026-12-09)
- deps: T1
- scope: a GM-only move endpoint; the edition / campaign-homebrew compatibility check (block or warn — decide at the
  start of the ticket); character visibility moves to grants; CharacterList/CharacterDetail.
- guard: tests for the move, the compatibility check, and that the player's personal grants are unaffected.
- done: end campaign A, move a character into campaign B, and the player still sees everything they knew.
- decided (Robert, 2026-12-09): a different edition BLOCKS, campaign homebrew WARNS (move anyway); a character is all or
  nothing (no sections); its sharing is per CHARACTER — "whatever they had in A plus what the GM sets in B", so grants are
  untouched by a move and any campaign/player of the world is a grantee (not campaign-scoped like a session). Owner not a
  player in B: one GM per world, so the move is allowed with a warning (not refused).
- shipped (branch feature/world-vs-campaign-t6):
  - Registry: `character` (no sections, `world_query` through its campaign, no `campaign_query`).
  - Migration `a2c4e6f8b0d1` drops `characters.is_visible_to_players`, shares nothing. `PATCH …/visibility` gone.
  - Service: reads through the world role + grants (`_resolve_character_and_access` / `_require_readable`), so a moved
    character is still seen by whoever saw it; responses built as dicts (`_serialize` — the ORM row is no longer blanked
    by `_strip_private_fields`); `is_shared` + `world_id` on responses; delete takes its grants.
  - `POST /api/characters/{id}/move` with `dry_run`: blocks an ended target / other edition; warns on the source
    campaign's homebrew (race, background, class, feats, spells, inventory items by `source_id`), an owner not in the
    target, and the source encounters it is taken out of (the move removes those combatants).
  - Session character links read through the grants view.
  - Frontend: CharacterList + CharacterDetail `VisibilityButton` → `<RevealControl contentType="character">`; "Not shared"
    badge; CharacterDetail **Move** → `MoveCharacterDialog` (backend dry run, Move / Move anyway / blocked), then enters
    the target campaign and opens the sheet there.
- guard: `test_character_move.py` (incl. the done scenario), `TestLeakCharacter`, `TestCharacterVisibility` /
  list round-trip updates; MoveCharacterDialog / CharacterList / CharacterDetail / characterService tests.
- QA round 1 (Robert, 2026-12-09) changed: a move now COPIES the character — the copy in B starts unshared ("like a new
  character"), the original stays in A FROZEN until the GM unfreezes it, marked "older version", keeping its sharing.
  Fixed: a player's character list filtered on the GM-only `is_shared` and hid every shared character (steps 7/16);
  players now get "Your characters" + "Other characters"; the GM's list has sub-tabs per player; Add Campaign had no
  edition choice (every campaign was 5e, so the edition block never fired). Checked: a player cannot add a campaign to the
  GM's world (button hidden; API 403).
- passed to T7: a campaign's character list shows only characters IN it — a player of A who is not in B never sees the
  copy in B. The cross-campaign player view should decide whether shared characters of other campaigns are listed.

## T7 — Cross-campaign player view, docs, security review  ✅ (Robert QA'd in the app 2026-12-09)
- deps: T3, T4, T5, T6
- scope: the player's World view across all their campaigns; `docs/schema.md`, `docs/api.md`, `docs/frontend-map.md`,
  a new `docs/systems/worlds-and-visibility.md` (+ its row in CLAUDE.md's docs index), CLAUDE.md's Content Hierarchy,
  Business Rules and GM Authorization sections (rewritten, kept short); `.claude/agents/security-reviewer.md` updated for
  grants.
- guard: the `security-reviewer` agent run over the whole branch; `claudeMdBudget.test.js` still green.
- done: a full QA pass by Robert across two campaigns and one ended campaign.
- decided (Robert, 2026-12-09): "The player should always have access to see the world they are in. The different
  campaigns just help give permissions for the visibility of the world. They don't see the world through a campaign."
  The world tools stay in every sidebar (they already show the grant union); only a campaign's characters (and session
  notes) change with the campaign. A character shared from a campaign the player is NOT in opens as a full read-only
  sheet (not a summary card).
- shipped (branch feature/world-vs-campaign-t7):
  - `GET /api/characters/world/{world_id}` → `{characters, campaigns}`; `_readable_characters_query` is now the one
    filter for both character lists.
  - `shared/dependencies.py` `_can_read_campaign_content` (was `_is_campaign_member`): a member, or anyone who can see a
    character of that campaign, READS its homebrew (`can_see_character_in_campaign`). Writes unchanged.
  - Frontend: Explore World for players on Your Worlds; world sidebar gains Characters; `WorldCharacters` page;
    `WorldCharacterSheet` (`/worlds/:worldId/campaigns/:campaignId/characters/:id`) renders CharacterDetail inside
    `CampaignOverride`; CharacterDetail's back button / NPC links follow `useContentScope().basePath`.
  - Docs: worlds-and-visibility ("The player sees the world"), api, frontend-map, backend-tests, backlog (the world
    sheet's Encyclopedia links for a non-member); CLAUDE.md Content Hierarchy / Business Rules / GM Authorization;
    security-reviewer agent.
- security review (2026-12-09): no HIGH. Fixed the MEDIUM — owning a character no longer opens its campaign's
  homebrew (a removed player kept it); and a non-member's world list blanks campaign descriptions. Accepted as LOW:
  `/world/{id}` 404 vs 403 (same as `scope_world_id`); the bestiary is in the widening (documented).
- QA (Robert, 2026-12-09): everything passed; the GM's world Characters page got a tab per campaign, then a sub-tab per
  player ("could get messy with a lot of characters").
- guard: `test_world_player_view.py` (14); `WorldCharacters.test.jsx` (10), characterService / CampaignSelection /
  worldPages additions.
