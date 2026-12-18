# Organizations — ticket worklist

**Goal:** a GM can write up a group of people (a council, a resistance, a guild, a cult) as its own page, with members,
places and events, and share it with players like an NPC or a location.

**Why (Robert, 2026-12-18):** "One thing I see we don't have is an organization tab … a group of people, a council, a
resistance group, etc." Found while he was preparing the January world-building demo, so it is wanted for that demo.

**Source list:** no machine worklist. The units are the page itself, then its member, location and event links.

**Status:** T1–T3 and the built part of T4 shipped to `main` (2026-12-18), not yet tested by Robert. He will test everything together while
he enters his demo content (2026-12-18), so a ticket no longer waits for the one before it to be tested.
**Start here:** T4, with what Robert finds. Everything else in T4 is done.

## Agreed (Robert, 2026-12-18)
He accepted this plan as proposed:
- **World content**, like NPCs and locations: one list per world, used by all its campaigns. Sidebar entry
  "Organizations" for the GM, for players and on the world pages. Nothing is shared until the GM shares it.
- **Short tabs** (his standing preference):
  - **Details:** name, type (council, resistance, guild, cult…, or typed in), status (active, disbanded, secret,
    unknown), emblem image, summary, description
  - **Goals & Beliefs:** goals, beliefs, methods
  - **Members:** NPCs and player characters, each with a role ("Leader", "Spy")
  - **Locations:** headquarters and other places
  - **Timeline:** events they were part of
  - **GM Notes**, **Sharing**, **History**
- **Links show from both sides:** an NPC's or a character's page lists its organizations.
- **A "Secret" switch on each member** hides that link from players, even when they can see both the organization and
  the person, until the GM turns it off. (The innkeeper is known, the resistance is known, his membership is not.)
- **Later, not now:** ally / rival links between organizations, party reputation. (Players creating organizations was on this list; Robert asked for it
  at T3: from their character sheet.)

## Grilled GO (2026-12-18)
Robert ruled: a new member starts **visible**; the **owner of a secret member character sees it on their own sheet**,
marked Secret; **only the GM manages members**. Claude settled: one `organization_members` table, and NPCs as a declared
exemption on the `organization` row in `ANCHORS`. Written out in
[docs/systems/organizations.md](../systems/organizations.md).

T2 rulings (Robert, 2026-12-18, same file): Members is its own sharing section; a private GM note per member; the GM sets
the order; an owner sees their secret membership on the organization's page too; a moved character is listed once.

## What the code allows (checked 2026-12-18 at `2a01372`)
- **Sharing:** one `REVEALABLE_TYPES` row in `gm/worlds/visibility.py` (model, sections → fields, `player_piece_fields`,
  `file_fields=("image_path",)`). `test_content_grants.py` fails without a `TestLeakOrganization` class in
  `tests/test_security_leaks.py`. `gm_notes` is never a section.
- **History needs the type to be player-editable** (`revisions._require_history_type`), so set
  `player_piece_fields=("name",)`. The GM's per-player "Can edit" then works for free, as it does for NPCs. Add the type
  to the expected set in `test_every_player_editable_type_resolves_its_fields`.
- **Routes:** add the router to `WORLD_CONTENT_ROUTERS` in `backend/main.py`, which mounts it under both the campaign and
  the world address. Do not copy the NPC router's older `/api/gm/campaigns/npcs` prefix.
- **Links:** `ANCHORS` (starting points) × `CREATABLE` (npc, location, timeline_event).
  - An `organization` row in `ANCHORS` gives the page its Locations and Timeline blocks through the existing
    `<LinkedContentBlock>`. It needs no `CREATABLE` entry.
  - `test_every_anchor_links_every_creatable_type` requires every starting point to link ALL creatable types, so that
    row also needs an `npc` link. That collides with the members table, and `LinkSpec` has no notion of secret. **Settle
    this in the grill**: extend `LinkSpec` with a secret column, or let the registry exempt a type with its reason.
  - Do NOT add `organization` to `CREATABLE`: that is what lets players create them, which is deferred.
  - Characters are not creatable, so character members cannot come from `anchors.py` at all.
- **Deleting:** world FK with CASCADE; add the emblem's folder to `WORLD_UPLOAD_FOLDERS` in `gm/campaigns/teardown.py`;
  call `visibility.delete_grants` on delete. `tests/test_teardown.py` proves nothing is left behind.
- **Emblem:** a new `UploadKind` in `shared/file_storage.py`. The click-to-enlarge portrait is inline in
  `NPCDetail.jsx`; this is its second use, so move it to a shared component instead of copying it.
- **Moving a character** to another campaign copies its link rows to the new copy. Memberships must be copied too.
- **World-building-only campaigns** hide character sheets (`campaignFeatures`), so hide character members there too.
- `CLAUDE.md` is close to its 48 KB limit: one line only. The system notes go in `docs/systems/`.

## T1 — The page, sharing and history, end to end  🔎 built, not QA'd
- deps: grill GO
- scope: `organizations` table + migration (new table only); backend module
  `gm/campaigns/campaign_tools/organizations/`; visibility row; teardown; emblem upload; frontend `organizations/`
  (list + detail page, service), routes in `App.jsx` (campaign and world), Sidebar (GM, player and world menus);
  Details, Goals & Beliefs, GM Notes, Sharing and History tabs; Player View.
- guard: `tests/test_organizations.py` (including the list round-trip class), `TestLeakOrganization`, the teardown and
  both-addresses tests, and a `.test.jsx` for each page.
- done: in the app, the GM creates one with an emblem and shares only Details with a campaign; a player sees Details and
  not Goals & Beliefs; the GM restores an older version; deleting it leaves nothing behind.

## T2 — Members and the Secret switch  🔎 built, not QA'd
- deps: T1 built (tested together with it)
- scope: `organization_members`; Members tab (add an NPC or character, role, Secret, remove; GM only); an Organizations block on
  the NPC page and the character sheet; memberships copied when a character moves.
- guard: a leak test for EVERY way the link can be read: the organization's members, the NPC's page, the character's
  sheet, list endpoints, counts and error messages. Cover both a secret member and a member the player cannot see, and
  that only its owner (who can see the organization) reads a secret member character's link.
- done: a player sees the innkeeper and the resistance but no link from either side; the GM turns Secret off and both
  pages show it.

## T3 — Locations and events  🔎 built, not QA'd
- deps: T1, and the `ANCHORS` decision from the grill
- scope: link tables for locations and events; the two tabs through `<LinkedContentBlock>`; the organization listed on
  the location's page and on the event. Should be mostly data rows: if not, stop and rethink.
- guard: the `tests/test_anchors.py` matrix covers the new row; a player sees only links to pieces shared with them.
- done: the GM links a headquarters and a founding event; each shows on both sides.
- added by Robert (2026-12-18): a player makes an organization from their character sheet; the GM links organizations from
  the location's and event's side too; "Link an event" on a location's Timeline tab.

## T4 — Demo pass  🔨 waiting for Robert's findings
- deps: T2, T3
- scope left: Robert's in-app findings on T1–T3, as he builds the demo; then delete the backlog line.
- built (2026-12-18): a Feedback report sent from an organization's page attaches a copy of it, as its sender reads it.
- type filter: not built, because the list's search already matches the type. Add one only if Robert asks.
- live browser check (2026-12-18, isolated database): create, share, secret member and reveal from both ends, feedback,
  search by type, delete, the Sharing tab, linking a place and an event, a player making one from their sheet: all passed.
- guard: full suites, plus a live browser check in a throwaway world (create and delete it; never touch demo data).
- done: Robert has entered a real organization for the demo and is happy with what players see.

## Related, not part of this
- **"Link an event" on a location's Timeline tab:** built with T3 (`locations/LinkEventForm.jsx`).
