# Worlds and visibility

A GM's **World** (e.g. Yaara) holds any number of **Campaigns**. The world owns the shared content; a campaign is one
group of players with its own table rules. The plan, its decisions and the remaining tickets are in
[docs/tickets/world-vs-campaign.md](../tickets/world-vs-campaign.md).

## Who owns what

| World (`world_id`) | Campaign (`campaign_id`) |
|---|---|
| locations (+ maps, pins, links, relationships, location NPCs) | members, invites |
| NPCs (+ NPC relationships; NPC-player relationships are per world) | characters |
| [organizations](organizations.md) | |
| the calendar (one per world) | session notes (their NPC/location/event links point at world content) |
| | its own current date on the world's calendar (`campaigns.current_*`) |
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

- **Inside a campaign** — `/api/gm/campaigns/{campaign_id}/organizations|locations|calendar|timeline`, `/api/gm/campaigns/npcs/campaign/{id}`;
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

What a player sees of world content is decided ONLY in `backend/gm/worlds/visibility.py`. NPCs (T2), locations, maps and
pins (T3), eras and timeline events (T4), session notes (T5) and characters (T6) use it.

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
  sections. A **pin** is its label and position, plus a `description` section. An **era** has no sections (its name and
  numbering). A **timeline event** is its title, plus three sections: `description` ("What happened"), `start` (its date) and `end` (its end date + `end_description`), so players can know that an age began and not when it ends (Robert, 2026-12-21). An event whose `start` is hidden comes first in a player's list, by id, so its place gives nothing away; the GM's list carries `shared_sections`. A **session**
  note has no sections — all or nothing (Robert, 2026-12-09: "notes are just what happened"; anyone who may see the
  session sees all of it, `gm_notes` excepted).
- **Campaign-scoped content (session notes):** a session belongs to one campaign, so it is shared only with THAT campaign
  or that campaign's players. Its registry entry gives `campaign_query`; `set_grant` refuses any other grantee (400) and
  `GET grantees?content_type=session&content_id=N` returns only that campaign and its players (`<RevealControl>` always
  passes the piece, so world content still gets the whole world). Sessions are read only through their campaign's
  address, by its members. Deleting a session deletes its grants; deleting a campaign deletes its sessions' grants and
  the grants made to it.
- **Characters (T6)** are all or nothing (whoever may see one sees the sheet; `gm_notes` only the GM, `personal_notes`
  only the owner and the GM — the characters service strips those, they are not sections). Their sharing belongs to the
  CHARACTER, not its campaign (Robert, 2026-12-09: "visibility is whatever they had in A plus what the GM sets in B"), so
  unlike a session any campaign or player of the world is a grantee, and a character is read through the WORLD role
  (`players/characters/service.py` `_resolve_character_and_access` + `_require_readable`): its GM, its owner, or anyone it
  is shared with. A campaign's character list stays per campaign (its characters the caller may see — for a player their
  own and "Other characters" shared with them); every campaign's characters the caller may see are on the world's
  Characters page (T7, below). Responses are built as dicts (`_serialize`) — the row is never blanked.
- **Moving a character (T6) COPIES it** (Robert, 2026-12-09 QA): `POST /api/characters/{id}/move` (GM; same world only;
  `dry_run` previews). The copy is a new character in the target — same owner, sheet and NPC/timeline links — shared with
  NOBODY ("like a new character"). The original stays in its campaign **frozen** (`is_frozen`: every write refused until the
  GM unfreezes it; rests skip it, encounters refuse it), marked as an older version (`superseded_by_id`, `superseded_at`),
  with the sharing it had. A frozen character, a different edition or an ended target BLOCKS; the source campaign's
  homebrew the character uses (race, background, class, feats, spells, inventory items by `source_id`) and an owner who is
  not a player in the target are WARNINGS — the GM may move anyway (frontend `MoveCharacterDialog`, which only shows the
  backend's preview). The copy shares the original's portrait key, so a character's image is deleted only through
  `delete_owned_upload` (its own folder). The player keeps everything shared with the old campaign because they stay its
  member (an ended campaign included).
- **Eras and dates:** a player sees a date only in the eras shared with them. `EraDating` (`timeline/service.py`) is THE
  one place `era_dates` are built — for events, sessions and character events — one calendar load and one grant query
  per request; it also blanks an event's `era_id` / `end_era_id` when that era is hidden. The calendar drops hidden eras
  and clears an `anchor_era_id` or `current_era_id` pointing at one. The GM's eras and era dates carry `is_shared`.
- **No filter is an oracle:** `?npc_id=` / `?location_id=` on the timeline and `?npc_id=` / `?location_id=` /
  `?event_id=` on sessions return `[]` to a player who cannot see that NPC / location / event — otherwise the filter tells them which visible rows link a hidden id.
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
- **The GM's Player View** (NPC, location and organization pages and lists) shows what is shared with SOMEONE — a union, so
  one player may see less. `visibility.GmMarks` gives the GM `is_shared`, `shared_sections` and `section_fields` (all null
  for a player), and `shared/playerPreview.js` `asPlayersSee(piece)` blanks the rest; no field list is kept in the frontend.
  GM-only tabs are hidden too. (Until 2026-12-28 it showed every section.) The timeline has its own `asPlayersSee`, for its dates.
- **Every surface that names an NPC goes through it**: NPC list/detail/relationships, location NPC cards (sections
  redacted; "last seen here" needs `whereabouts`), session and timeline NPC links, character NPC links. A player who
  creates an NPC from their character sheet is granted all of it; `share_with_campaign` also grants their campaign.
  Character timeline events follow the same rule, and session / character event links show only shared events.
- **Created already shared:** location and timeline-event create take `share_with_campaign_id` (a campaign of the world,
  else 400) — the session link cards' "visible to players" box and NPCDetail's "Share with this campaign" send it.
  Session create takes `share_with_campaign: bool` (its own campaign; SessionList's "Share with this campaign" box).
- **Serializing:** a service builds a dict from the row and runs `view.redact` on it — it never blanks a field on the
  ORM row itself (the session service used to set `gm_notes = None` on the row, one autoflush away from a data loss).
- **Grant API** (GM only): `GET /api/gm/worlds/{id}/grantees`, `GET|PUT /api/gm/worlds/{id}/grants/{type}/{content_id}`
  — PUT replaces one grantee's piece + sections. Grants live on the world, so the frontend calls them with the row's own
  `world_id`; that is how one control works on both addresses.
- **Frontend**: `<RevealControl>` (`shared/components/RevealControl.jsx`, the "Shared with" card) + `revealService`.
  Placement: an NPC's or location's GM-only Sharing tab; a location's maps are `childPieces` chips on the location's picker (each still its own `map` grant — Robert, 2026-12-08: "shouldn't the map permissions just be one of the options I toggle"); a pin's Edit dialog; on the Timeline page, a Visibility button (`VisibilityButton`) on each era row and each event card opens it in a dialog (the calendar's `world_id`); on SessionDetail, the Visibility button beside the title opens it in a dialog. **A worded Visibility button with an eye, never a bare share icon** (Robert, 2026-12-09: hard to find, and it reads as "send someone a link") (the session's `world_id`).
  Adding a grantee shares the whole piece; the GM unticks what they should not know yet. Pages render only
  `revealed_sections`; the GM's list shows a read-only shared/not-shared marker (`is_shared`).
- **Ended campaigns** (`campaigns.status = 'ended'`, set on Campaign Settings) are read-only — no invites or invite
  accepts, no character create/update/delete (`require_campaign_active`) — but keep their members, so their grants still
  apply. The GM can reopen one.

**Adding a revealable type** = a `REVEALABLE_TYPES` entry + routing its service's reads through `content_view` + a
`TestLeak<Type>` class in `tests/test_security_leaks.py` (`test_content_grants.py` fails without one). If it needs more
than that, stop: the abstraction is not finished.

## Players editing world content — their legends

Plan and remaining tickets: [docs/tickets/player-legend-editing.md](../tickets/player-legend-editing.md). Robert,
2026-12-10: the players' characters from earlier campaigns are now legend NPCs, and the players know them best.

- **Edit rights are a grant flag:** `content_grants.can_edit`, on a PIECE grant to ONE PLAYER. The GM ticks "Can edit" on
  that player's row of the "Shared with" picker. A campaign share never carries it, a section-only grant cannot, and
  only player-editable types take it — each of these is a 400. Unsharing the piece takes the edit rights with it.
- **What they may change is derived, never listed per service:** a type is player-editable when its registry entry names
  `player_piece_fields` (an NPC's or location's `name`, an event's `title`). Beyond those, they may change the fields of
  the sections they can see, minus `player_never_edits` (NPC: stats, theme music) and `gm_notes`.
  `ContentView.can_edit` / `editable_fields` compute it. `visibility.require_editable(view, id, payload, seen)` is THE
  guard, and it returns the changes to apply:
  - A field equal to what the player was shown (`seen`, their redacted view) is ignored. That is how a form sending back
    blanked hidden sections never erases them.
  - Any other field outside the set → 403. Nothing is written.
  - A reference (`references`, e.g. `last_known_location_id → location`) may point only at something they can see.
  - A file field (`file_fields`: an NPC's portrait, theme music) is never written through an update — 403 even when in
    the set. It changes only through its upload route, guarded by `visibility.require_upload(view, id, field)`: the GM,
    or a player whose `editable_fields` hold that field. So a `can_edit` player who sees Appearance replaces or removes
    the portrait (T2); theme music, in `player_never_edits`, stays GM-only. Each change is a revision.
- **Responses** carry `can_edit`. For a player they also carry `editable_fields`, which the frontend uses to choose which
  inputs to show. NPC delete, relationships, theme music and sharing stay GM-only; the portrait shows its controls when `image_path` is in `editable_fields`.
- **History:** `content_revisions` + `gm/worlds/revisions.py`.
  - `record_revision(db, type, row, editor, before)` runs inside every save (NPC and location create and update, the
    character sheet's NPC create, every create from a starting point, restore). A no-op save records nothing. A piece from before history began gets its old version
    recorded first, with no editor ("Before history was kept").
  - `GET /api/gm/worlds/{id}/revisions/{type}/{id}`: the GM, or anyone who can see the piece. A player's snapshots are
    redacted like the piece itself.
  - `POST …/{rev}/restore`: GM only. The restore is a new version. Uploaded files are not restored, and a reference to a
    row that is gone is cleared.
  - History outlives its content (the GM reads a deleted piece's history; restoring it → 404) and goes with its world
    (registered in `teardown.POLYMORPHIC_TABLES`).
- **Frontend:** NPCDetail's and LocationDetail's Edit button (`can_edit` players) reuses the GM's section editors /
  Info cards, filtered by `editable_fields` (a location's GM notes, place in the tree, NPCs and maps stay the GM's). The
  History tab is `<RevisionHistory>` (`shared/components/`): shown to the GM, and to a player who can edit the piece.
- **Locations (T3)** are player-editable like NPCs: `update_location` goes through `require_editable` (the GM's saves
  too, and both write a revision). Its responses carry `can_edit`, `editable_fields` and `can_delete`.

## Creating from a starting point

Robert, 2026-12-11 (re-grilled GO): a player creates world content ONLY from a **starting point** they own — their own
character, an NPC they can edit (their legend), or an organization they can edit. There is no world-level "New" for a player, and no service
hand-rolls a player create: everything goes through `gm/worlds/anchors.py`, routes `/api/anchors/…` (api.md).

- **`ANCHORS`** has one row per starting point. Each row's `resolve` says who may manage it — the GM; a character's
  owner (not a frozen older version, not in an ended campaign); a player with `can_edit` on the NPC or organization. It also says whose
  sharing is copied: a character's owner plus its grantees, or the NPC's or organization's grantees. Each row also names, per content type,
  the table that links them (`LinkSpec`): character → `character_locations` / `character_timeline_events`, NPC →
  `location_npcs` / `timeline_event_npcs` (so a legend's places and events show on the location's / event's page too),
  organization → `organization_locations` / `organization_timeline_events`. A type a row links by other means is declared
  in its `linked_elsewhere` with the reason (an organization's NPCs are its members). character → `organization_members`
  is `create_only`: the sheet makes an organization, and everything else about members is in `organizations/members.py`.
  **`CREATABLE`** lists the types (`location`, `timeline_event`, `npc`, and `organization` from a character only) with their quick-create fields and per-type hooks:
  `prepare` (check and derive the quick-create values) and `summary` (a line under the name in the list).
- **`create_from_anchor`** — for every row and type, the same steps:
  - records `created_by_user_id`;
  - shares the new piece, ALL of it, with everyone who sees the starting point, ONCE (sharing the starting point later
    does not share it);
  - a player creator also gets it with `can_edit` — edit rights are never copied;
  - writes the first revision and adds the link.
- **Quick create, then edit:** the create asks only for the name and how it is linked ("born here") — an event, its
  title and date (era + year). The rest is filled in on the piece's own page with the type's ordinary edit form (an
  event has no page of its own: the block links to `…/timeline?event=<id>`, which opens it, and its card's Edit opens
  the Timeline's event dialog limited to the player's `editable_fields`; its History button — GM, or a player who can edit it — opens the shared history).
- **Events are dated only in eras the player sees (T4):** the quick create's era must be shared with a player (else
  403); with none shared the block shows a note instead of Create new. On edit, the date fields are player-editable
  piece fields (the registry's `references` refuse naming a hidden era) and `timeline/service.py` refuses changing any
  part of a date whose era is hidden from them — they would be re-dating inside it. The GM may use any era; the player
  then sees the event with no era named.
- **Link existing** grants nothing: the piece must already be visible to the player (else 403).
- **Unlink** (Robert, 2026-12-11): the GM's removes the link and the piece stays. A player removes a link only when the
  link is THEIRS (every link table has `created_by_user_id`) AND the piece is purely theirs (the type's delete rule:
  they made it and nobody else has changed it). Removing such a link **deletes the piece** (`unlink_deletes`; the block
  asks first). Every other link stays (403 "This link stays…", no X): one the GM made, one to someone else's piece, one
  to a piece someone else has edited since.
- **NPCs (T5):** made from a name alone (race "" until filled in on its page); the list's `summary` is race ·
  occupation as the reader may see them. From an NPC the link is an `npc_relationships` row a → b whose label
  (`relationship_type`) is "how it is linked". **It goes both ways** (Robert, 2026-12-12): `LinkSpec.symmetric` lists
  it on both NPCs' pages, either end's manager may remove it (same rules: the GM, or a player's own link to a purely
  theirs piece), and B → A while A → B exists is 409. An NPC is never linked to itself (400). The sheet's own NPC routes and NPCDetail's GM relationship dialog are gone.
- **Delete** of a location, an event or an NPC: the GM, or its creator (`created_by_user_id`) **until someone else has changed it** (Robert,
  2026-12-11): a save by the GM or another player — `revisions.edited_by_others`, a GM restore included — or a map (only
  the GM adds maps; locations only) → 403 "ask the GM". Their own saves never block it. It is a real delete — its history stays,
  readable by the GM. `can_delete` on the detail and update responses reflects the full check.
- **Robert's rulings, 2026-12-11:** the owner sees what the GM makes from their sheet (never GM-only text: `gm_notes` is
  never revealed); a player never removes a link the GM or another player made (sheet or NPC); only an
  active (unfrozen) character in an active campaign is a starting point.
- A player-made location has no parent, so the GM finds it in Unsorted and places it; until then a player sees it under
  Unknown Locations (T6). ONE answer for both: the list's `is_unplaced` (`get_locations`), read from the real hierarchy
  before redaction — it tells a player "placed somewhere" vs. "placed nowhere", never where.
- **Frontend:** `<LinkedContentBlock>` (`shared/components/`; service `shared/anchorService.js`) is the ONE block — list,
  Create new (with "Do you mean …?" against what the reader can see — one already linked here is named "Already
  linked", never silently left out), Link existing, Unlink. Its per-type config
  `LINKED_TYPES` is data (quick fields may be `type: 'select'` with `loadOptions`, and `blockedReason` replaces Create new
  with a note). NPCs, locations and events sit on the character sheet (Narrative › Backstory); on NPCDetail, NPCs and
  locations on the Relationships tab and events where the old Timeline Events card was. The sheet's inline NPC and
  event forms (with their "share with campaign" box) and NPCDetail's GM event and relationship forms are gone (T4/T5).
  A character move copies every link table of the `character` row (`players/characters/service.py`).
- **Adding a type** = a `CREATABLE` row (quick fields, its `player_delete_refusal`, `delete`, and optional `prepare` /
  `summary`) + a `LinkSpec` with a
  `creator_col` in every `ANCHORS` row (or a `linked_elsewhere` reason) + a `LINKED_TYPES` row. `tests/test_anchors.py`
  runs its whole matrix over every pair. If it needs more, stop and re-grill.

## The player sees the world, not a campaign (T7)

Robert, 2026-12-09: "The player should always have access to see the world they are in. The different campaigns just
help give permissions for the visibility of the world. They don't see the world through a campaign." So:

- **The world address serves players.** Your Worlds gives a player **Explore World** (the GM's Build World) → the same
  `/worlds/:worldId/…` pages. What they see there is the same union as inside any of their campaigns: everything shared
  with them, or with any campaign of the world they are or were in. The world tools (NPCs, Locations, Timeline) stay in
  every campaign's sidebar too, and show the same thing; only characters and session notes belong to a campaign.
- **Characters across the world:** `GET /api/characters/world/{id}` (`get_world_characters`) — every character the
  caller may read, wherever it lives, plus the settings of those campaigns. `_readable_characters_query` is the ONE
  filter both this and the campaign list use. Frontend: the world sidebar's **Characters** → `WorldCharacters` (grouped by
  campaign, read-only cards) → `WorldCharacterSheet` at `/worlds/:worldId/campaigns/:campaignId/characters/:id`, which
  renders `CharacterDetail` inside `CampaignOverride` with the character's OWN campaign (never entering it).
- **Reading another campaign's rules:** a sheet needs its campaign's homebrew, so a non-member with a character of
  campaign N SHARED with them may READ N's compendium rows (`_can_read_campaign_content` in `shared/dependencies.py` →
  `can_see_character_in_campaign`). Owning a character there does NOT count (security review: a player removed from N
  would otherwise keep its homebrew while playing elsewhere in the world). It closes when the share is revoked; writes
  are unchanged. It covers every compendium router (bestiary included — so sharing one character opens its campaign's
  whole homebrew, as a member would see it). The world list blanks a campaign's `description` for non-members.
- Not yet: a non-member following the sheet's Encyclopedia links lands on a campaign they cannot enter
  (`docs/backlog.md`).

## Each campaign's own date (T4)

The world has ONE calendar and ONE timeline, but campaigns run at different points in its history, so "today" belongs
to the campaign (`campaigns.current_era_id/current_year/current_month_order/current_day`). The calendar routes take
`scope_campaign_id` beside `scope_world_id`: through a campaign address `GET …/calendar` returns that campaign's date in
`current_*` (null for a player who is not a member of it) and `PUT` writes it; on the world address there is no date
(PUT with a date → 400, and the Calendar and Timeline pages show a note instead of the date editor). Everything else on
the calendar (months, seasons, eras) is shared by every campaign of the world.

## Deleting a campaign or a world

**Nothing is left behind** (Robert, 2026-12-10). The whole teardown is `gm/campaigns/teardown.py`.

- **The rule:** every row reaches its campaign or world through foreign keys the database follows (CASCADE / SET NULL).
  The exceptions are handled in the teardown module: the three strict FKs kept on purpose (`STRICT_FKS`: a campaign's
  characters and members, a world's campaigns), the polymorphic tables (`content_grants`, `location_links`) and the
  uploaded files, which are deleted after the commit. `tests/test_teardown.py` fails on any new table that fits none of
  these, and counts every table's rows before and after deleting a fully loaded campaign or world.
- **Confirmation:** the GM types the exact name. `DELETE …?confirm_name=` checks the same name, trimmed, so a scripted
  or stale request cannot skip it. `GET …/delete-preview` gives the dialog its counts. The frontend dialog is
  `shared/components/TypeNameToConfirmDialog.jsx`, used by Campaign Settings › Danger zone and the world card's Delete World.
- **A campaign** takes its characters, members, invites, session notes, encounters, homebrew (by FK cascade), the grants
  of its campaign-scoped content and the grants made to it, location links to its homebrew, and every file. World
  content stays. Ended campaigns can be deleted.
- **Character versions:** only the version in the deleted campaign goes. A moved copy shares its original's portrait /
  music key, so `rehome_shared_uploads` copies the file into the survivor's own folder first. The same runs on a single
  character delete. The survivor's `superseded_by_id` is cleared and `is_frozen` is left as it was.
- **A player's own grants** in a world are deleted once they are in no campaign of it, whether their last campaign was
  deleted or they were removed from it (`visibility.drop_grants_of_departed_players`). Nobody could see such grants and the
  GM could not revoke them, yet a later invite would have switched them all back on. There is deliberately no "world
  member without a campaign" (see backlog).
- **A world** can be deleted only with zero campaigns (each is deleted first). The database cascades its content.
- **Location links** go with their target from every delete path: an ORM `before_delete` listener per linkable model
  (`locations/links.py`), and `delete_links_to` for the teardown's bulk deletes.
