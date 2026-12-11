# Player-edited legends — ticket worklist

**Goal:** a player can edit the world content the GM grants them — their old character, now a "legend" NPC — and,
from that NPC's page only, create and link the locations and timeline events of its story, with a history of every
save the GM can restore from.

**Why (Robert, 2026-12-10):** for the January session 0 world-building demo. The players' characters from earlier
campaigns in this world are now legends; the players know them better than the GM does, and writing them up gets them
thinking about their new characters. Planned in conversation, grilled GO the same day.

**Source list:** no machine worklist — the units are the three editable content types (`npc`, `location`,
`timeline_event` in `gm/worlds/visibility.py` `REVEALABLE_TYPES`) and the surfaces below.

**Status:** 2/6 done (T1 built 2026-12-10; T2 built and QA'd 2026-12-11; T1 awaiting Robert's in-app QA).

**Decisions (Robert, 2026-12-10):**
- **"Can edit" is granted per item, per player**, on the sharing picker the GM already uses. A campaign share never
  carries it (it would let every player of the campaign edit).
- **A player edits only what they can see:** the piece's name plus the fields of the sections shared with them. Never
  `gm_notes`, the sharing, combat stats, theme music, or deleting the NPC (GM only). **They may upload the legend's
  portrait.** Text only otherwise — no maps, no pins. The SERVER enforces this; the UI hiding controls is not the guard.
- **A player creates only from an NPC they can edit:** locations and timeline events tied to it. No world-level "New"
  button for a player.
  - What they create **copies the NPC's sharing once**, at creation (no live link: sharing the NPC later does not
    share its children). The creator gets "can edit" on it.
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
- `created_by_user_id` on `locations` and `timeline_events` (nullable, SET NULL) — the "only the creator deletes" check.
- Links already exist: `location_npcs` (with a `description` — "born here"), `timeline_event_npcs`, `npc_relationships`.
- Frontend reuses the existing edit dialogs with hidden sections removed — never a second, player-only form.
- **CLAUDE.md business rule changes on purpose:** "Players consume content but cannot create or modify it" gains
  "…except what the GM grants them to edit, and what they create from an NPC they can edit." (Robert's sign-off is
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

## T3 — Create or link a location from the legend's page  ⬜
- deps: T1
- scope: migration (`locations.created_by_user_id`); locations service (player create path: requires can_edit on the
  NPC, copies the NPC's piece + section grants, gives the creator can_edit, adds the `location_npcs` link with its
  description; update via `require_editable` + revision; delete by creator or GM only); link-existing (a visible
  location → `location_npcs` row, no edit rights); NPCDetail "Places" block (create / link / unlink); a "Do you mean …?"
  name match against visible locations on create; location update writes a revision for the GM too.
- guard: security tests (create without can_edit on the NPC → 403; link to an invisible location → 403/404; delete by
  a non-creator → 403; edit of a linked-not-created location → 403); grant-copy test; frontend tests.
- done: the player makes "the village they were born in" from the legend; it appears to whoever sees the legend; the
  GM finds it in Unsorted; the player can edit and delete it, but not a linked GM location.

## T4 — Create or link a timeline event from the legend's page  ⬜
- deps: T3 (same shape — should be nearly data entry; if it is not, stop and re-grill)
- scope: migration (`timeline_events.created_by_user_id`); timeline service player create (era must be shared with
  the player → else 403; copies the NPC's sharing; `timeline_event_npcs` link); update/delete as T3; NPCDetail
  "Events" block; no-eras note instead of the add button.
- guard: as T3, plus an event in an unshared era → 403.
- done: the player adds "born, 12 AR" to the shared timeline from the legend; with no era shared they see the note.

## T5 — Unplaced shared locations show under Unknown Locations for players  ⬜
- deps: T3
- scope: LocationList player view (`asPlayer`): a shown location with no shown parent, not pinned by a shown map, not
  the top level → listed under Unknown Locations instead of as its own root. Check whether the backend's root logic
  needs the same change (it must stay ONE resolution point).
- guard: LocationList tests (player sees it under Unknown; GM view unchanged — still Unsorted; placed → moves into the
  tree).
- done: as a player, a freshly made village sits under Unknown Locations; once the GM places it, it moves into the tree.

## T6 — Link another legend to your own  ⬜
- deps: T1
- scope: npc relationships — a player with can_edit on NPC A may add/remove a relationship A → B where B is visible to
  them; shown on A's page; B is not edited (decide in this ticket whether B's page lists it — default: no).
- guard: security tests (B invisible → 403; no can_edit on A → 403; can't remove a GM-made relationship unless decided
  otherwise).
- done: a player writes "my rival was <other legend>" as a link on their own legend.
