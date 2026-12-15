# Player-edited legends — ticket worklist

**Goal:** a player can edit the world content the GM grants them — their old character, now a "legend" NPC — and can
create and link the NPCs, locations and timeline events of a story from a **starting point** they own: their own
character sheet, or a legend NPC they can edit. Every save goes into a history the GM can restore from.

**Why (Robert, 2026-12-10):** for the January session 0 world-building demo. The players' characters from earlier
campaigns in this world are now legends; the players know them better than the GM does, and writing them up gets them
thinking about their new characters. Planned in conversation, grilled GO the same day.
**Widened (Robert, 2026-12-11):** a player also creates from their own character sheet, not only from a legend. The
sheet already created NPCs and events, as two hand-copied paths with no edit rights for the creator, so the plan was
re-grilled (GO): ONE create path from a starting point, and the sheet's two paths are moved onto it.

**Source list:** no machine worklist — the units are the three editable content types (`npc`, `location`,
`timeline_event` in `gm/worlds/visibility.py` `REVEALABLE_TYPES`) and the surfaces below.

**Status:** 6/6 built (T6 built 2026-12-15, in-app QA pending; T5 built 2026-12-12, QA'd 2026-12-15; T1 built 2026-12-10; T2 built and QA'd 2026-12-11; T3 built 2026-12-11, in-app QA pending; T4 built 2026-12-11, in-app QA pending; T1 awaiting Robert's in-app QA). T3–T6 re-planned 2026-12-11.

**Decisions (Robert, 2026-12-10):**
- **"Can edit" is granted per item, per player**, on the sharing picker the GM already uses. A campaign share never
  carries it (it would let every player of the campaign edit).
- **A player edits only what they can see:** the piece's name plus the fields of the sections shared with them. Never
  `gm_notes`, the sharing, combat stats, theme music, or deleting the NPC (GM only). **They may upload the legend's
  portrait.** Text only otherwise — no maps, no pins. The SERVER enforces this; the UI hiding controls is not the guard.
- **A player creates only from a starting point** (2026-12-11): **their own character** (they own it, it is not a
  frozen moved copy) or **an NPC they can edit**. From either they create an NPC, a location or a timeline event, linked
  to it. There is no world-level "New" button for a player.
  - What they create **copies the starting point's sharing once**, at creation: every grantee who sees the character or
    the NPC sees all of the new piece. It is not a live link: sharing the starting point later does not share the new
    piece. Edit rights are never copied. The creator always sees it and gets "can edit" on it. The sheet's "share with
    campaign" checkbox goes.
  - **Quick create, then edit:** the form asks only for the name (an event: title + date) and how it is linked ("born
    here"). The rest is filled in on the piece's own page with the T1 edit form. There is never a second create form
    per type.
  - Only its creator (or the GM) edits and deletes it. **A delete is real** (no soft delete); its last text stays in
    the history, readable by the GM. Links to it are lost.
  - A timeline event can be dated only in eras shared with the player; with none shared there is no add button, only a
    note saying why.
- **Linking** an existing location, event, or another player's legend to their NPC grants no edit rights. If two
  players should both edit one thing, they ask the GM, who ticks "can edit" for both.
- **Placement:** a player-made location has no parent. The GM sees it in **Unsorted** (exists) and places it, or moves
  it to Unknown Locations. **A player sees an unplaced shared location under Unknown Locations** until it is placed
  (option B) — not as a stray root of its own tree.
- **History:** every save by anyone (GM included) on an NPC, location or event is recorded — who, when, the text.
  Players may read an item's history; only the GM restores.

**Architecture (the grill's GO condition — build it ONCE, not per type):**
- `content_grants.can_edit` (bool, default false) — valid only on a piece grant (`section IS NULL`) to a `user`.
- **Editable fields are DERIVED from the registry:** `REVEALABLE_TYPES[type].sections` already maps sections → fields.
  Add a per-type `player_never_edits` tuple (gm_notes, stats, theme_music_url, …). One `require_editable(view, id,
  payload)` in `visibility.py` rejects (403) any field outside "name + visible sections − never". This is also what
  stops a redacted (blanked) hidden section from being written back as empty.
- **One polymorphic `content_revisions` table** (world_id FK cascade, content_type, content_id, editor_user_id,
  snapshot JSONB, created_at) — keyed like `content_grants`. Written by one helper from each type's update. It must
  survive the content's delete (the deleted text stays readable), so it is NOT deleted by `delete_grants`; it goes
  with its world (FK cascade) — `tests/test_teardown.py` must pass.
- `created_by_user_id` on `npcs`, `locations` and `timeline_events` (nullable, SET NULL) — the "only the creator
  deletes" check. Production holds no player data (Robert, 2026-12-11), so no backfill.
- **ONE create path (re-grill 2026-12-11):** `create_from_anchor(anchor_type, anchor_id, content_type, fields,
  link_description)` in one backend module, driven by an `ANCHORS` table with one row per starting point (`character`,
  `npc`). Each row gives who may create from it, how its sharing is read, and the link model per content type. It
  records the creator, grants the creator can_edit, copies the sharing, checks the era for an event, writes the first
  revision and adds the link. No service hand-rolls a player create; the sheet's `create_character_npc` and
  `create_character_timeline_event` become calls to it.
- **Link tables, starting point × type:** character → `character_npcs`, `character_locations` (NEW, with
  `description`), `character_timeline_events`; npc → `npc_relationships`, `location_npcs`, `timeline_event_npcs`.
- **ONE frontend block** (`LinkedContentBlock`: list, Link existing, Create new, Unlink) used on both the character
  sheet and NPCDetail. The inline NPC/event forms in CharacterDetail go.
- Frontend reuses the existing edit dialogs with hidden sections removed — never a second, player-only form.
- **CLAUDE.md business rule changes on purpose:** "Players consume content but cannot create or modify it" gains
  "…except what the GM grants them to edit, and what they create from their character or an NPC they can edit." (Robert's sign-off is
  part of T1.)

---

## T1 — Vertical slice: a player edits their legend NPC, with history  ✅ (built; in-app QA pending)
- deps: none
- scope:
  - backend: migration (`content_grants.can_edit`, `content_revisions`); `gm/worlds/models.py`, `visibility.py`
    (`require_editable`, `player_never_edits`, `record_revision`), `gm/worlds/service.py` + schemas (grant PUT carries
    `can_edit`; refuses it on a campaign grantee or a section grant → 400), `npcs/service.py` (`update_npc`: GM OR
    a `can_edit` grantee through `require_editable`; writes a revision; the response tells the player `can_edit`),
    history routes (`GET …/revisions/{type}/{id}` for anyone who can see it; `POST …/restore` GM only),
    `gm/campaigns/teardown.py` if needed.
  - frontend: `RevealControl` "Can edit" checkbox on a user grantee row; NPCDetail shows the player an Edit button when
    `can_edit`, opening the existing edit dialogs limited to their sections; a History panel (list, view a version,
    GM Restore).
  - docs: schema.md, api.md, `docs/systems/worlds-and-visibility.md`, frontend-map.md, the CLAUDE.md business-rule line.
- guard: `tests/test_content_grants.py` (can_edit on a user piece grant; 400 on campaign/section),
  `tests/test_security_leaks.py` `TestLeakNpcEdit` (no can_edit → 403; hidden-section field → 403; gm_notes /
  stats → 403; delete → 403; another world's NPC → 403), a registry test that every editable type resolves its field
  set, `test_teardown.py` (content_revisions), revision written on GM AND player saves, restore GM-only; frontend
  tests for the checkbox, the player Edit button (absent without can_edit) and the History panel. No ratchet.
- done: in the app — the GM ticks "Can edit" for a player on a legend; logged in as that player, Edit appears, only
  the shared sections are editable, saving works; the GM sees the change in History and restores the old version;
  a section hidden from the player keeps its text after the player's save.

## T2 — The player uploads their legend's portrait  ✅ (QA'd 2026-12-11)
- deps: T1
- scope: `npcs/service.py` `upload_npc_image` / `delete_npc_image` (GM or can_edit grantee who can see the
  `appearance` section); NPCDetail image controls for that player; revision on change.
- guard: security tests (no can_edit → 403; appearance hidden → 403); frontend test.
- done: the player replaces the portrait; music upload stays GM-only.
- built as: `image_path` left `player_never_edits` (so it is in `editable_fields` when Appearance is shared) and
  `require_editable` refuses every `file_fields` key; the new `visibility.require_upload(view, id, field)` is the one
  upload guard. T3/T4 have no files; a future player upload is a `require_upload` call, nothing more.

## T3 — The shared create path, proven on locations from both starting points  ✅ (built; in-app QA pending)
- deps: T1
- scope:
  - backend: migration (`created_by_user_id` on npcs / locations / timeline_events; `character_locations` table);
    the `ANCHORS` table + `create_from_anchor`, link-existing and unlink, in one module; the character and NPC create
    routes for a location; location update by a can_edit player through `require_editable` + a revision (the GM's
    saves too); delete by its creator or the GM only (a real delete; the history keeps the last text); `teardown.py`
    if `character_locations` needs it.
  - frontend: `LinkedContentBlock` (list / Link existing / Create new / Unlink) for locations on CharacterDetail and
    NPCDetail; quick create (name + how it's linked); a "Do you mean …?" match against locations the player can see;
    the player edits the location on its own page (LocationDetail with `editable_fields`, as NPCDetail did in T1).
  - docs: schema.md, api.md, worlds-and-visibility.md, frontend-map.md, the CLAUDE.md business-rule line.
- guard: ONE parametrised test over `ANCHORS` × content types, filled in as each type lands (here: location × both).
  Each case: no right on the starting point → 403; a frozen character → 403; the creator gets can_edit; the starting
  point's grantees see it, and no one else does; the link exists; a revision is written. Also: link to an invisible
  location → 403; delete by a non-creator → 403; edit of a linked-but-not-created location → 403. A registry test checks
  every editable type has a link model for every starting point. `test_teardown.py` (character_locations). Frontend
  tests for the block on both pages.
- done: from their sheet, the player makes "the village I was born in". It appears on the sheet and for whoever sees
  their character; they edit it on its page. From their legend NPC the same works, shared like the legend. The GM finds
  both in Unsorted. The player can edit and delete what they made, but not a linked GM location.

- built as: `gm/worlds/anchors.py` (`ANCHORS` / `CREATABLE` / `LinkSpec`), routes `/api/anchors/{anchor}/{id}/{type}`
  (GET, POST, POST `/existing`, DELETE `/{link_id}`). Decisions made while building: a character's sharing = its OWNER +
  its grantees (so the owner sees what the GM made from their sheet); `location_npcs` gained `created_by_user_id` so on
  an NPC a player unlinks only links they made (T5's relationships need the same); a character in an ENDED campaign is
  refused like a frozen one; the existing GM create paths (location create, NPCDetail's location create) also write a
  first revision. For T4/T5: the onboarding is a `CREATABLE` row, a `LinkSpec` per `ANCHORS` row, a `LINKED_TYPES` row
  in `LinkedContentBlock`, and the type's `_piece_url` / `_create_url` / `QUICK` entries in `tests/test_anchors.py`.
- **Robert's rulings on those (2026-12-11):** (1) the owner seeing GM-made pieces is fine as long as GM-only text
  (gm_notes) stays hidden; (2) on an NPC a player never removes a link the GM or another player made; (3) only active
  characters in active campaigns add to the world; (4) **a player's delete is blocked once someone else (the GM or another
  player) has changed the piece** — `revisions.edited_by_others` + (locations) a map. T4/T5 reuse the same rule for
  events and NPCs.
- **Unlink (Robert, 2026-12-11, option 3):** the GM's unlink keeps the piece. A player removes only their OWN link to a
  piece that is purely theirs, and that deletes the piece; every other link stays. `character_locations` gained
  `created_by_user_id` (migration e3a7c9d1f5b8). **T4/T5: `character_timeline_events` and `character_npcs` (and
  `timeline_event_npcs` / `npc_relationships`) need the same column** — the registry test fails a `LinkSpec` without one.

## T4 — Timeline events onto the shared path  ✅ (built; in-app QA pending)
- deps: T3 (should be data entry: an `ANCHORS` row entry + the block's type config. If not, stop and re-grill)
- scope: timeline events from both starting points through `create_from_anchor`; the era must be visible to the player
  (else 403; with no era shared, a note instead of the add button); `create_character_timeline_event` becomes a call to
  it; event update by a can_edit player + revision; creator/GM delete; the sheet's inline event form and NPCDetail's
  GM create-event form are replaced by the block.
- guard: the parametrised matrix gains event × both, plus an event in an unshared era → 403.
- done: the player adds "born, 12 AR" from their sheet and from their legend; with no era shared they see the note.

- built as: a `CREATABLE["timeline_event"]` row (quick fields title + era_id + year) and a `LinkSpec` per `ANCHORS` row
  (`character_timeline_events`, `timeline_event_npcs`, both given `created_by_user_id` — migration f4b8d2a6c9e1). **Not
  pure data entry:** `CreatableType` gained two generic hooks, `prepare` (the era must be shared with a player; computes
  `absolute_year`) and `summary` (the date under the name in the list), and `LINKED_TYPES` gained `type: 'select'`
  fields, `loadOptions` and `blockedReason` (the no-era note). No event-specific branch in anchors.py or the block.
  The sheet's `/api/characters/{id}/timeline-events` routes are DELETED (not wrapped): the block is the one path.
  Events have no page of their own: the block links to `…/timeline?event=<id>`, which opens it; TimelinePage shows a
  player Edit / Delete from `can_edit` / `can_delete` (now on `EventListItem` too) and its dialog only their
  `editable_fields`. The date fields are player-editable piece fields; `timeline/service.py` refuses re-dating inside
  an era hidden from the player. The GM's own event create now writes a first revision.
- **For T5:** NPC quick create needs only `name`, so no `prepare`; `character_npcs` and `npc_relationships` still need
  `created_by_user_id`.

## T5 — NPCs onto the shared path  ✅ (QA'd 2026-12-15)
- deps: T3
- scope: NPCs from both starting points (from an NPC, the link is an `npc_relationships` row: this absorbs the old
  "link another legend" ticket). `create_character_npc` becomes a call to it, so the sheet's NPCs now give their creator
  can_edit and copy the character's sharing; the sheet's "share with campaign" checkbox goes. NPC delete by its
  creator or the GM. Link an existing visible NPC grants no edit rights. Decide here whether B's page lists a
  relationship A → B made by a player (default: no).
- guard: the matrix gains npc × both; B invisible → 403; no can_edit on A → 403; a player cannot remove a GM-made
  relationship.
- done: from their sheet the player makes "my old mentor" and edits it later; from their legend they write "my rival
  was <other legend>" as a link.

- built as (2026-12-12): a `CREATABLE["npc"]` row (quick field `name`; `prepare` sets the required `race` to ""; `summary`
  = race · occupation as the reader may see them) and a `LinkSpec` per `ANCHORS` row (`character_npcs`,
  `npc_relationships` with `description_col="relationship_type"`; both given `created_by_user_id` — migration
  a5c9e3b7d1f4). Two generic changes in anchors.py, no NPC branch: a NOT NULL link-text column gets "" when none was
  given and a bounded one refuses longer text (400), and a piece is never linked to itself (400). NPC delete is open to
  its creator until someone else has edited it (`can_delete` on the NPC response; a player Delete on NPCDetail).
  **Removed, not wrapped:** the sheet's `/api/characters/{id}/npcs` routes and the NPC `/relationships` GET/POST/DELETE
  routes — the block is the one path. NPCDetail's Relationships tab is now two blocks (NPCs, locations). A character
  move now copies every link table of the `character` row from the registry (it was three hand-copied loops).
  **QA (Robert, 2026-12-12):** a relationship goes both ways — B's page lists A → B too (`LinkSpec.symmetric`; B → A
  is then 409; either end's manager may remove it). And "Do you mean …?" now names a match that is already linked
  ("Already linked") instead of silently hiding it — that hidden case read as a broken check in both T3's and T5's QA. The old relationships' free-text
  `description` is no longer shown (the block's label is `relationship_type`); the column is left for a later contract.

## T6 — Unplaced shared locations show under Unknown Locations for players  ✅ (built 2026-12-15; in-app QA pending)
- deps: T3
- scope: LocationList player view (`asPlayer`): a shown location with no shown parent, not pinned by a shown map, not
  the top level → listed under Unknown Locations instead of as its own root. Check whether the backend's root logic
  needs the same change (it must stay ONE resolution point).
- guard: LocationList tests (player sees it under Unknown; GM view unchanged — still Unsorted; placed → moves into the
  tree).
- done: as a player, a freshly made village sits under Unknown Locations; once the GM places it, it moves into the tree.
- **Built:** the backend IS the one resolution point — the frontend could not do it, because a hidden parent is blanked
  to null, so "parent hidden" (a root, Robert 2026-12-08) and "placed nowhere" looked the same. `LocationListItem.
  is_unplaced` (`get_locations`: no parent, not top level, not unknown, pinned on no map in the world) feeds BOTH the
  GM's Unsorted and the player's Unknown Locations, and player roots skip it.
