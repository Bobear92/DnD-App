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

## Visibility (today, and what replaces it)

Until T2, a player sees a world row if its `is_visible_to_players` flag is on — whichever campaign of the world they
play in. T2 replaces the flag with grants (to a campaign or to one player, plus revealable sections); see the ticket.
