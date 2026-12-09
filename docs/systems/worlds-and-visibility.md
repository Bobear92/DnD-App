# Worlds and visibility

A GM's **World** (e.g. Yaara) holds any number of **Campaigns**. The world owns the shared content; a campaign is one
group of players with its own table rules. The plan, its decisions and the remaining tickets are in
[docs/tickets/world-vs-campaign.md](../tickets/world-vs-campaign.md).

## Who owns what

| World (`world_id`) | Campaign (`campaign_id`) |
|---|---|
| locations (+ maps, pins, links, relationships, location NPCs) | members, invites |
| NPCs (+ NPC relationships; NPC-player relationships are per world) | characters |
| the calendar (one per world) | session notes (their NPC/location/event links point at world content) |
| the timeline (one, shared — every campaign edits it) | encounters |
| | homebrew / overrides (`owner_type='campaign'`), loot tables |
| | edition, `campaign_mode` (can players make characters), stat and rest rules |

## Roles — decided in ONE place

`backend/gm/worlds/access.py`:

- `world_of_campaign(db, campaign_id)` — the world a campaign belongs to (404 if none).
- `world_role(db, world_id, user_id)` — `'gm'` for the world's creator, `'player'` for a member of ANY campaign in the
  world (ended campaigns included), else `None`.
- `require_world_access` / `require_world_gm` — the 403 versions. Never hand-roll a `CampaignMember` query for world
  content.

The creator of a world is the GM of every campaign in it (there are no co-GMs). A campaign created without a `world_id`
starts a new world named after it, so the old one-campaign flow still works.

## Two addresses for the same content

The GM builds a world before any campaign exists, so world content has two addresses:

- **Inside a campaign** — `/api/gm/campaigns/{campaign_id}/locations|calendar|timeline`, `/api/gm/campaigns/npcs/campaign/{id}`;
  app routes `/campaigns/:campaignId/npcs|locations|timeline|campaign-time`.
- **On the world** — `/api/gm/worlds/{world_id}/locations|calendar|timeline`, `/api/gm/campaigns/npcs/world/{id}`, NPC
  create with `world_id`; app routes `/worlds/:worldId/...` (reached from "Build World" on Your Worlds).

Backend: the locations/calendar/timeline routers have no prefix and are mounted twice (`main.py`
`WORLD_CONTENT_ROUTERS`); each route takes `world: int = Depends(scope_world_id)` and the services work in world ids
only. `test_worlds.py::TestWorldLevelAddresses` fails if a route exists under one prefix and not the other.

Frontend: the SAME pages serve both. `useContentScope()` (`shared/contentScope.jsx`) gives a page its `scope` — the
campaign id inside a campaign (so every campaign caller is unchanged) or `{kind: 'world', id}` — plus `isGm`, `name` and
`basePath` for links. Services build paths with `scopeApiPath(scope)`; never write `/campaigns/${id}` in a world-tool page.
On a world, campaign-only parts are hidden: session links, the Player Relationships tab (no member list to pick from).

## Visibility — grants (T2)

What a player sees of world content is decided ONLY in `backend/gm/worlds/visibility.py`. NPCs (T2) and locations, maps
and pins (T3) use it; eras, timeline events and session notes still use their `is_visible_to_players` flags until T4–T5.

- **A grant** (`content_grants`) shares a **piece** (`section` NULL) or one named **section** of it with a **campaign** or
  one **player**. A player sees a piece when a grant for it exists to them, or to any campaign of the world they are a
  member of (ended campaigns included). It is a union, so revoking a campaign grant never removes a player's own grant.
  A player removed from a campaign loses its grants (they are no longer a member). **Nothing is shared by default** —
  including content migrated off an old `is_visible_to_players` flag: those migrations share nothing.
- **A section shows only while its piece is visible.** A section granted without the piece (e.g. the backstory to one
  player, the piece to their campaign) is how "the campaign knows him, Mira knows his past" is modelled.
- **`REVEALABLE_TYPES`** maps a type to its model, label and sections (`key → (label, fields)`). Every field not in a
  section belongs to the piece (id, name, timestamps). `gm_notes` is never revealable. NPC sections: identity (race,
  occupation, alignment, status, summary), appearance (age, gender, height, weight, appearance, portrait), personality
  (voice, traits, ideals, bonds, flaws, languages, theme music), backstory (description, backstory), whereabouts (last
  known location + notes), stats. Location sections are its Info cards: details (type, status, description), lore,
  environment, adventure; the place in the tree (parent, top level, unknown) belongs to the piece. A **map** has no
  sections. A **pin** is its label and position, plus a `description` section.
- **Nested pieces:** a map shows only while its location is visible, and a pin only while its map is visible — the
  locations service checks the parent (`_get_readable_map`), so sharing a pin on an unshared map reveals nothing. A
  type with no `world_id` column (map, pin) gives `RevealableType.world_query`, which is how the grant API checks the
  piece belongs to the world.
- **A hidden location is never named** through a parent id, a pin's `linked_location_id`, the tree's `pin_child_ids`
  (only visible pins on visible maps count), a relationship, an NPC's `last_known_location_id` or a session/timeline
  link. Deleting a location or map deletes its maps' and pins' grants too (`delete_grants` takes a list).
- **The resolver**: `content_view(db, user_id, world_id, type, role)` → a `ContentView` built with one query:
  `can_see(id)`, `visible_ids()` (None for the GM — filter a query with it), `sections(id)`, `require(id)` (403) and
  **`redact(dict, id)` — THE serializer helper**: blanks unrevealed sections' fields and `gm_notes`, adds
  `revealed_sections`. Module-level `visible_ids` / `visible_sections` / `require_visible` wrap it.
- **Every surface that names an NPC goes through it**: NPC list/detail/relationships, location NPC cards (sections
  redacted; "last seen here" needs `whereabouts`), session and timeline NPC links, character NPC links. A player who
  creates an NPC from their character sheet is granted all of it; `share_with_campaign` also grants their campaign.
- **Grant API** (GM only): `GET /api/gm/worlds/{id}/grantees`, `GET|PUT /api/gm/worlds/{id}/grants/{type}/{content_id}`
  — PUT replaces one grantee's piece + sections. Grants live on the world, so the frontend calls them with the row's own
  `world_id`; that is how one control works on both addresses.
- **Frontend**: `<RevealControl>` (`shared/components/RevealControl.jsx`, the "Shared with" card) + `revealService`.
  Placement: an NPC's or location's GM-only Sharing tab; a location's maps are `childPieces` chips on the location's picker (each still its own `map` grant — Robert, 2026-12-08: "shouldn't the map permissions just be one of the options I toggle"); a pin's Edit dialog.
  Adding a grantee shares the whole piece; the GM unticks what they should not know yet. Pages render only
  `revealed_sections`; the GM's list shows a read-only shared/not-shared marker (`is_shared`).
- **Ended campaigns** (`campaigns.status = 'ended'`, set on Campaign Settings) are read-only — no invites or invite
  accepts, no character create/update/delete (`require_campaign_active`) — but keep their members, so their grants still
  apply. The GM can reopen one.

**Adding a revealable type** = a `REVEALABLE_TYPES` entry + routing its service's reads through `content_view` + a
`TestLeak<Type>` class in `tests/test_security_leaks.py` (`test_content_grants.py` fails without one). If it needs more
than that, stop: the abstraction is not finished.
