# API endpoints

Moved out of CLAUDE.md on 2026-11-23. **Update the matching table in the same change as any route.** The cross-cutting API rules (visibility stripping, merge semantics, GM-only reads) stay in CLAUDE.md › API.

Base URL: `http://localhost:8000` | Docs: `http://localhost:8000/docs` (only with `API_DOCS=true` — off by default and in production; liveness is `GET /health`)

`GET /api/characters/campaign/{id}` list items carry `owner_username` (who plays it; never an email).

**Login is throttled:** 10 failed logins for one email from one IP within 15 minutes → `429` with `Retry-After`; a success clears it (`auth/rate_limit.py`, in memory — one instance). **Register** requires a password of 8+ characters (422 otherwise). **Uploads** store a Content-Type and extension taken from the allow-list in `shared/file_storage.py`, never from the client.

**Compendium reads are member-scoped** (races, backgrounds, feats, classes, bestiary, spells, the six item types): a
`?campaign_id=N` list returns 403 unless you are a member of N (`require_campaign_query_member`, attached once to
`COMPENDIUM_ROUTERS` in `main.py`), and a get-by-id of a campaign-owned row returns 403 to non-members
(`check_content_read` in each detail route). **One widening (World vs campaign T7):** a user with a character of
campaign N SHARED with them (owning one is not enough) may READ N's homebrew too — that character's sheet needs its own
campaign's rules. Both checks go through `_can_read_campaign_content` in `shared/dependencies.py`; revoking the share
closes it again. Writes are unchanged (GM only). System rows stay readable by any logged-in user. Campaign member payloads
(`UserInfo`) carry `{id, username}`, no email.

## Auth
| Method | Endpoint | Auth Required |
|--------|----------|---------------|
| GET | /api/auth/signup | No — `{code_required}`: whether registering needs a code (`SIGNUP_CODE` is set); never the code itself |
| POST | /api/auth/register | No — body `{email, username, password, signup_code?}`. With `SIGNUP_CODE` set, a missing or wrong code → 403, checked before the email/username are looked up; 10 wrong codes per IP in 15 min → 429 with `Retry-After`. Also sends a welcome email and an admin notice (ADMIN_NOTIFY_EMAIL), after the response |
| POST | /api/auth/forgot-password | No — body `{email}`; ALWAYS the same 200 reply (no account enumeration); emails a one-time link; 5 per email per IP an hour → 429 |
| POST | /api/auth/reset-password | No — body `{token, new_password}` (8+ chars); 400 if the link is invalid/used/expired; signs out every earlier session |
| POST | /api/auth/login | No |
| GET | /api/auth/me | Yes |
| GET | /api/auth/users/search?q=X | Yes — returns up to 10 `{id, username}` matching the **username only** (from 1 char; never matches or returns emails); excludes requester; used in GM invite flow |

## Feedback (bug reports + suggestions → the admin)
| Method | Endpoint | Auth Required |
|--------|----------|---------------|
| POST | /api/feedback | Yes (any user) — body `{kind: 'bug'\|'suggestion', message (1–5,000), world_id?, campaign_id?, character_id?, npc_id?, location_id?, organization_id?, session_id?, context: {}}` (context ≤ 20 KB). Each id is kept only if the SENDER can see it (character: the GET /api/characters/{id} rule; campaign: member or its world's GM; world: any role) — else dropped silently; a kept campaign sets the world, a lone character fills both. Names stored as text. Returns `{id, kind, created_at}` only. 10 per user an hour → 429 + Retry-After (`rate_limit.FEEDBACK`). **Snapshot (T5):** the ONE record the page shows (npc → location → organization → session → character, first readable wins) is read through that module's own GET as the sender (location and organization in the report's resolved world, session in its resolved campaign), dumped through its response schema, then `gm_notes` / `personal_notes` removed at any depth — none when the sender can't read it |
| POST | /api/feedback/{id}/screenshots | Yes — the report's SENDER only (anyone else 404). Multipart `file`: JPEG/PNG/WebP, ≤ 5 MB (`FEEDBACK_IMAGE`), ≤ 3 per report (400 after). Stored at `uploads/feedback/{id}/`. Returns `{id, screenshots}` |
| GET | /api/admin/feedback?status=new\|seen\|done | Admin (`require_admin`) — newest first; `done` (archived) hidden unless `?status=done`. Rows carry `screenshots` (keys) and `snapshot_summary` `{type, id, name}`, never the snapshot data |
| GET | /api/admin/feedback/{id} | Admin — one report WITH its `snapshot` `{type, id, name, data}` |
| PATCH | /api/admin/feedback/{id} | Admin — `{status?, admin_note?}` |
| DELETE | /api/admin/feedback/{id} | Admin — hard delete, then its `uploads/feedback/{id}/` folder |

Not to the GM on purpose: any user can be a GM. A GM who isn't admin gets 403 like a player.

### Feedback helper (a program, not a person; `docs/tickets/feedback-mcp.md`)
Opened only by the header `X-Feedback-Key` (`feedback/helper_key.py`): no login works here, admin included, and the key works
nowhere else. Missing, wrong or expired key → the same 401. `FEEDBACK_KEY_HASH` / `FEEDBACK_KEY_EXPIRES` blank or unreadable →
404, as if the routes did not exist. The check is on the router, so a route added there is covered.

| Method | Endpoint | Auth Required |
|--------|----------|---------------|
| GET | /api/feedback-helper/reports?status=new\|seen\|done | Feedback key — newest first; `done` hidden unless `?status=done` |
| GET | /api/feedback-helper/reports/{id} | Feedback key — one report, same shape as a list row |
| POST | /api/feedback-helper/reports/{id}/seen | Feedback key — body `{issue_number}` and nothing else (422). `new` → `seen`, and "GitHub issue #N" is added on its own line at the end of `admin_note` (the same number twice adds nothing); a `done` report, or a note that would pass 5,000 characters → 409, unchanged. Returns `{id, status}`. The key's only write |

`HelperReport` = `{id, kind, message, status, created_at, page (no query), app_version, screen_size, window_size, browser,
failed_requests[], script_errors[], record_type, screenshot_count, names: {sender, world, campaign, character, record}}`. The
page details come from the sender's browser, so `service.helper_report` picks known fields, clips text at 500, masks the user id in a `/players/{id}` address and turns a
wrong type into null. **Never sent:** `snapshot.data`, `admin_note`, user ids, screenshot links, `page_title`.

## Worlds
A world holds many campaigns and owns the shared content (NPCs, organizations, locations, calendar, timeline). **The organizations,
locations, calendar and timeline routes are mounted under BOTH prefixes** (`main.py` `WORLD_CONTENT_ROUTERS`): `/api/gm/campaigns/{campaign_id}/…`
(inside a campaign) and `/api/gm/worlds/{world_id}/…` (the GM building a world before any campaign exists). Every path
listed below under `/api/gm/campaigns/{id}/organizations|locations|calendar|timeline` also exists as `/api/gm/worlds/{world_id}/…` with
the same auth. `scope_world_id` (`gm/worlds/access.py`) resolves either to the world; the service then checks the caller's
role in it, so every campaign in a world sees the same content.

**Grants** (what players see of world content; `gm/worlds/visibility.py`, [worlds-and-visibility](systems/worlds-and-visibility.md)).
They live on the world whichever address the content was opened from: the frontend passes the row's own `world_id`.
`{content_type}` is a `REVEALABLE_TYPES` key (`npc` | `organization` | `location` | `map` | `pin` | `era` | `timeline_event`); unknown → 404; content not in that world → 404 (a map or pin is placed in its world through its location, an era through its calendar).

| Method | Endpoint | Auth Required |
|--------|----------|---------------|
| POST | /api/gm/worlds | Yes (any user — becomes the world's GM) — body `{name, description}` |
| GET | /api/gm/worlds | Yes — worlds the caller runs or plays in, each with `campaigns` (GM: all; player: only their own) |
| GET | /api/gm/worlds/{id} | Yes (GM, or member of any campaign in the world) |
| PUT | /api/gm/worlds/{id} | Yes (GM of world) — `{name?, description?}` |
| GET | /api/gm/worlds/{id}/delete-preview | Yes (GM of world) — `{name, campaigns, npcs, locations, maps, organizations, timeline_events}` for the confirm dialog; `campaigns` > 0 means the delete is blocked |
| DELETE | /api/gm/worlds/{id}?confirm_name= | Yes (GM of world) — `confirm_name` (required, 422 without) must be the world's exact name (trimmed, else 400); 400 while it still has campaigns. Deletes all its content and uploaded files (`gm/campaigns/teardown.py`) |
| GET | /api/gm/worlds/{id}/grantees | Yes (GM of world) — `{campaigns: [{id, name, status}], players: [{id, username}]}` (players of any campaign in the world, ended included; never an email). `?content_type=&content_id=` names the piece: for campaign-scoped content (`session`) only its campaign and that campaign's players (a `character` is NOT campaign-scoped: its grants travel with it) |
| GET | /api/gm/worlds/{id}/grants/{content_type}/{content_id} | Yes (GM of world) — `{content_type, content_id, sections: [{key, label}], editable, grants: [{grantee_type, grantee_id, name, campaign_status, piece, sections, can_edit}]}` (`editable`: players can be given edit rights on this type) |
| PUT | /api/gm/worlds/{id}/grants/{content_type}/{content_id} | Yes (GM of world) — `{grantee_type: campaign\|user, grantee_id, piece, sections, can_edit?}` REPLACES (`can_edit` on a campaign, without `piece`, or on a type players cannot edit → 400; omitted = false) that grantee's grants of the piece (`piece:false, sections:[]` removes them); campaign not in the world / user not a player there → 400 (for a `session`: any grantee but its own campaign or that campaign's players → 400); unknown section → 422. Returns the GET shape |
| GET | /api/gm/worlds/{id}/revisions/{content_type}/{content_id} | Yes (GM of world, or a player who can see the piece) — every saved version, newest first: `[{id, editor_user_id, editor_name, created_at, snapshot}]`; a player's snapshots are redacted like the piece (sections, gm_notes, hidden references); the GM also reads a deleted piece's history; a type without history → 404 |
| POST | /api/gm/worlds/{id}/revisions/{content_type}/{content_id}/{revision_id}/restore | Yes (GM of world) — writes that version back (uploaded files are not restored; a reference to a deleted row is cleared), recorded as a new version; returns the history. Deleted piece → 404 |

## Campaigns
| Method | Endpoint | Auth Required |
|--------|----------|---------------|
| POST | /api/gm/campaigns | Yes (any user) — optional `world_id` (you must be that world's GM; 404 if missing); without it a new world named after the campaign is created |
| GET | /api/gm/campaigns | Yes |
| GET | /api/gm/campaigns/{id} | Yes (member) |
| PUT | /api/gm/campaigns/{id} | Yes (GM of campaign) |
| GET | /api/gm/campaigns/{id}/delete-preview | Yes (GM of campaign) — `{name, characters, players, session_notes, encounters, homebrew, player_grants}` for the confirm dialog (`player_grants` = things shared directly with players who would be in no campaign of the world) |
| DELETE | /api/gm/campaigns/{id}?confirm_name= | Yes (GM of campaign; ended campaigns too) — `confirm_name` (required, 422 without) must be the campaign's exact name (trimmed, else 400). Deletes its characters (only the versions in this campaign), members, invites, session notes, encounters, homebrew, their grants and the grants to it, the own grants of players now in no campaign of the world, and every uploaded file. World content stays (`gm/campaigns/teardown.py`) |
| POST | /api/gm/campaigns/{id}/invites | Yes (GM of campaign) — body `{user_id}`; 400 if already a member or invited |
| GET | /api/gm/campaigns/{id}/invites | Yes (GM of campaign) — pending invites |
| DELETE | /api/gm/campaigns/{id}/invites/{invite_id} | Yes (GM of campaign) — withdraw |
| GET | /api/gm/campaigns/invites/mine | Yes — the caller's pending invites (`campaign`, `inviter`) |
| POST | /api/gm/campaigns/invites/{invite_id}/accept | Yes (the invitee only; anyone else 404) — joins as player, returns the campaign |
| POST | /api/gm/campaigns/invites/{invite_id}/decline | Yes (the invitee only; anyone else 404) |
| DELETE | /api/gm/campaigns/{id}/players/{user_id} | Yes (GM of campaign) — when it was the player's last campaign in the world, their own grants there are deleted too |

Campaign creation uses `get_current_user` (any authenticated user). `CampaignResponse` and `CampaignListItem` carry `world_id` + `world_name`. Member management uses `require_campaign_gm`.
**Players join by invite + accept only** — there is no direct add-player route (removed in post-deploy T2). The
`/invites/...` routes are declared before `/{campaign_id}` in `routes.py`.
Campaign PUT accepts all settings fields: `use_alignment`, `ability_score_method`, `allow_reroll_ones`, `leveling_type`, `currency_type`, `starting_equipment`, `asi_feat_mode`, `campaign_mode` (also accepted on POST; unknown value → 422), `status` ("active" | "ended", PUT only; ended = read-only: invites, invite accepts and character create/update/delete → 400 until reopened). `currency_type` ("standard" | "full"), `starting_equipment` ("equipment" | "equipment_or_gold" | "none"), and `asi_feat_mode` ("asi_only" | "asi_or_feat" | "asi_and_feat") are in `CampaignResponse` + `CampaignListItem` so they reach the frontend CampaignContext. (Like the other settings, `asi_feat_mode` is set only via PUT — `create_campaign` relies on the column default.)

## Characters
| Method | Endpoint | Auth Required |
|--------|----------|---------------|
| POST | /api/characters | Yes |
| GET | /api/characters/campaign/{id} | Yes (member) — the characters IN this campaign: all for the GM; for a player their own plus those shared with them (grants). Items carry `world_id` and `is_shared` (GM only) |
| GET | /api/characters/world/{world_id} | Yes (anyone with a role in the world, else 403; 404 for no such world) — World vs campaign T7: `{characters: CharacterListItem[], campaigns: CampaignListItem[]}` — every character of the world the caller may read, across its campaigns (GM: all; player: own + shared with them or any campaign of the world they are in), ordered by campaign; `campaigns` are only the campaigns those characters live in, with the settings a sheet needs (`description` blanked for a campaign the caller is not a member of) |
| GET | /api/characters/{id} | Yes (owner, GM of the world, or anyone it is shared with — through grants, from any campaign of the world, so a moved character is still seen by whoever saw it before) |
| PUT | /api/characters/{id} | Yes (owner or GM); `character_data` is MERGED into the stored blob (top-level, shallow) — `character_data_remove: [keys]` deletes; accepts `appearance` (the physical-description JSONB; a write REPLACES the object, which is what lets a cleared field clear); uses `CharacterGmUpdate` — only GM can set `gm_notes` and `is_frozen` (who may see it is the grants API, content type `character`); a FROZEN character refuses every write (400) except the GM's `is_frozen` / `gm_notes`, and its uploads, NPC/timeline links and an owner's delete — rests skip it and encounters refuse it; GM cannot overwrite `personal_notes`; `experience_points` is clamped to [0, 355_000] |
| DELETE | /api/characters/{id} | Yes (owner or GM) |
| POST | /api/characters/{id}/move | Yes (GM of the world) — `{campaign_id, dry_run}` → `{character_id, from_campaign_id, to_campaign_id, blocked, warnings, moved, new_character_id}`. A move **COPIES** the character into the target (same owner, sheet and NPC/timeline links; shared with nobody) and **freezes** the original in place (`is_frozen`, `superseded_by_id`, its grants kept). Same world only (else 400). **Blocked** (400 when not a dry run): a frozen character, an ended target, a different edition. **Warnings** (moves anyway): the source campaign's homebrew the character uses (race, background, class, feats, spells, inventory items), an owner who is not a player in the target. (The old `PATCH …/visibility` is gone — T6) |
| POST | /api/characters/{id}/image | Yes (owner or GM, multipart) |
| DELETE | /api/characters/{id}/image | Yes (owner or GM) |
| POST | /api/characters/{id}/music | Yes (owner or GM, multipart); stores uploaded audio path into `theme_music_url` |
| DELETE | /api/characters/{id}/music | Yes (owner or GM); clears `theme_music_url` |
| POST | /api/characters/campaign/{id}/rest | Yes (GM of campaign); body `{ rest_type: "short"\|"long"\|"initiative", character_ids: int[], opt_ins?, dry_run? }` (unknown `rest_type` → 422); returns `RestResponse` with per-character `changes`. `dry_run: true` returns the same changes WITHOUT saving (the rest dialog shows it). Every class/subclass pool is ONE ROW in `_REST_RESOURCES`; `initiative` uses `_INITIATIVE_RESOURCES` (modes `regain_when_empty` / `floor` / `opt_in`). A long rest restores HP to the effective max (`_effective_max_hp`). Full behaviour: [docs/systems/rest-and-initiative.md](systems/rest-and-initiative.md) |
| GET | /api/characters/campaign/{id}/initiative-options?character_ids=1,2 | Yes (GM of campaign); read-only. Per character, the initiative features they must CHOOSE to use and whether the charge is still `available`. Characters with no choice are omitted, so an empty list means nobody has one. Exists so the encounter page can offer the opt-in **without** mirroring `_INITIATIVE_RESOURCES` |

## Races / Backgrounds / Feats (same pattern each)
| Method | Endpoint | Auth Required |
|--------|----------|---------------|
| GET | /races | Yes |
| GET | /races/{id} | Yes |
| POST | /races | Yes (admin for system; GM for campaign-scoped) |
| PUT | /races/{id} | Yes (admin for system; GM for campaign-scoped) |
| DELETE | /races/{id} | Yes (admin for system; GM for campaign-scoped) |
*(Replace `/races` with `/backgrounds` or `/feats` for those modules)*

`/feats` GET also accepts `?edition=5e|5.5e` (filters feats by edition) and `?campaign_id=N`. `FeatCreate`/`FeatUpdate`/`FeatResponse`/`FeatListItem` all carry `edition` (default "5e"); `FeatListItem` also exposes `prerequisites` + `source` + `effects` so the encyclopedia detail view + the feat-effects resolvers need no extra fetch. `FeatCreate`/`FeatUpdate`/`FeatResponse`/`FeatListItem` all carry `effects` (nullable list). Seeded by `seed_feats.py`.

## Classes
| Method | Endpoint | Auth Required |
|--------|----------|---------------|
| GET | /api/classes | Yes; accepts `?edition=5e|5.5e`, `?campaign_id=N`, `?name=X` |
| GET | /api/classes/{id} | Yes |
| POST | /api/classes | Yes (admin for system) |
| PUT | /api/classes/{id} | Yes (admin for system) |
| DELETE | /api/classes/{id} | Yes (admin for system) |

Response includes nested `features: List[ClassFeatureResponse]` (all levels 1–20).
When `?campaign_id=N` is provided, campaign-scoped classes with the same `name+edition` shadow system entries (same deduplication pattern as races/backgrounds).
System classes are seeded via `backend/seed_classes.py` (upserts — re-run to apply edits; 25 entries: 12 classes × 2 editions + Artificer 5e only; uses `CLASSES_5E_ONLY = {"Artificer"}` guard to skip 5.5e creation).

## NPCs
NPCs, locations, the calendar and the timeline are WORLD content: "GM" and "member" below mean of the campaign's world
(see Worlds). Responses carry `world_id`, not `campaign_id`. NPC-player relationships are per world.
`POST /api/gm/campaigns/npcs` takes exactly one of `world_id` / `campaign_id` (both or neither → 422).
`GET /api/gm/campaigns/npcs/world/{world_id}` lists a world's NPCs (GM, or a player in any of its campaigns; 404 if missing).
**Players get only NPCs shared with them (grants), with every unshared section's fields null.** Every NPC response carries
`revealed_sections` (all of them for the GM) and `is_shared` (GM only; null for a player). The old
`PATCH …/npcs/{id}/visibility` toggle is gone. NPC relationships, location NPC cards, session/timeline NPC links and
character NPC links all drop NPCs the player cannot see; a location's "last seen here" NPCs also need `whereabouts`.
An NPC is made from a character sheet, and an NPC-to-NPC relationship made, through the starting-point routes
(`/api/anchors/{character|npc}/{id}/npc`, below) — the sheet's `/api/characters/{id}/npcs` routes and the NPC
`/relationships` routes were removed in player legends T5.

| Method | Endpoint | Auth Required |
|--------|----------|---------------|
| POST | /api/gm/campaigns/npcs | Yes (GM of campaign) |
| GET | /api/gm/campaigns/npcs/campaign/{id} | Yes (member) |
| GET | /api/gm/campaigns/npcs/{id} | Yes (member) |
| PUT | /api/gm/campaigns/npcs/{id} | Yes (GM of world, or a player with `can_edit` on it) — a player changes only the name + the fields of their shared sections, never gm_notes/stats/theme music (`visibility.require_editable`; a field equal to what they were shown is ignored, anything else outside the set → 403; a last known location must be one they can see). Every save writes a revision. Responses carry `can_edit` and, for a player, `editable_fields` |
| DELETE | /api/gm/campaigns/npcs/{id} | Yes (GM of world, or the player who made it until someone else has changed it — `npcs/service.py player_delete_refusal`; else 403). Detail / update responses carry `can_delete` |
| POST | /api/gm/campaigns/npcs/{id}/image | Yes (GM, or a player with `can_edit` who sees its Appearance — `visibility.require_upload`; multipart; a revision) |
| DELETE | /api/gm/campaigns/npcs/{id}/image | Yes (as the POST; a revision when there was one) |
| POST | /api/gm/campaigns/npcs/{id}/music | Yes (GM, multipart); stores uploaded audio path into `theme_music_url` |
| DELETE | /api/gm/campaigns/npcs/{id}/music | Yes (GM of campaign); clears `theme_music_url` |
| GET/POST | /api/gm/campaigns/npcs/{id}/player-relationships | Yes (member / GM) |
| DELETE | /api/gm/campaigns/npcs/{id}/player-relationships/{rel_id} | Yes (GM of campaign) |

`gm_notes` is always stripped from NPC responses for players.
`last_known_location_id` NPCs surface in location NPC lists as `source="last_seen"` (deduped against manually linked `source="linked"` NPCs).

## Locations
**Players get only locations, maps and pins shared with them (grants, World vs campaign T3).** A map shows only while its
location is visible, and a pin only while its map is; a pin on a hidden map is never returned (403 on its list). Location
responses carry `revealed_sections` and `is_shared` (GM only), with unshared sections' fields null; map responses carry
`is_shared`; pin responses carry `revealed_sections` (`description`) and `is_shared`. A parent, a pin's
`linked_location_id`, a relationship's other side, an NPC's `last_known_location_id` and session/timeline location links
never name a location the player cannot see. The two `PATCH …/visibility` toggles are gone; share on the world's grant
API (`content_type` `location` | `map` | `pin`). `POST …/locations` takes `share_with_campaign_id` (a campaign of this
world: the new location is shared, all of it, with it — the session link card's box).

| Method | Endpoint | Auth Required |
|--------|----------|---------------|
| POST | /api/gm/campaigns/{id}/locations | Yes (GM) |
| GET | /api/gm/campaigns/{id}/locations | Yes (member) — each item carries `pin_child_ids` and `is_unplaced` (placed nowhere: the GM's Unsorted, a player's Unknown Locations) |
| GET | /api/gm/campaigns/{id}/locations/{lid} | Yes (member; 403 for a player it is not shared with) |
| PUT | /api/gm/campaigns/{id}/locations/{lid} | Yes (GM, or a player with `can_edit`: name + the fields of the sections they see, never `gm_notes` or the tree → 403; `visibility.require_editable`). Every save is a revision |
| DELETE | /api/gm/campaigns/{id}/locations/{lid} | Yes (GM, or the player who made it — `created_by_user_id` — while they still see it and nobody else has changed it: a save by the GM / another player, or a map → 403). A real delete: its history stays |
| GET | /api/gm/campaigns/{id}/locations/{lid}/npcs | Yes (member; a player gets only NPCs shared with them, unshared sections null; `is_shared` for the GM) |
| POST | /api/gm/campaigns/{id}/locations/{lid}/npcs | Yes (GM) |
| DELETE | /api/gm/campaigns/{id}/locations/{lid}/npcs/{ln_id} | Yes (GM) |
| GET/POST | /api/gm/campaigns/{id}/locations/{lid}/relationships | Yes (member / GM) |
| DELETE | /api/gm/campaigns/{id}/locations/{lid}/relationships/{rel_id} | Yes (GM) |
| GET | /api/gm/campaigns/{id}/locations/{lid}/maps | Yes (member; a player gets only shared maps) |
| POST | /api/gm/campaigns/{id}/locations/{lid}/maps | Yes (GM, multipart) |
| DELETE | /api/gm/campaigns/{id}/locations/{lid}/maps/{map_id} | Yes (GM) |
| GET/POST | /api/gm/campaigns/{id}/locations/{lid}/maps/{map_id}/pins | Yes (member — 403 unless the map is visible; only shared pins / GM) |
| PUT/DELETE | /api/gm/campaigns/{id}/locations/{lid}/maps/{map_id}/pins/{pin_id} | Yes (GM) |
| GET/POST/DELETE | /api/gm/campaigns/{id}/locations/{lid}/links | Yes (GM only — links have no player visibility). POST `content_type` is one of `npc`, `loot_table`, `creature`, `weapon`, `armor`, `adventuring_gear`, `potion`, `magic_item`, `food_drink` (else 422 — no ambiguous `item`); the target must exist in this world (else 404). Deleting the target deletes its links |

`gm_notes` is always stripped from location responses for players. The detail and update responses carry `can_edit`,
`editable_fields` (players only; the GM gets null) and `can_delete`.

## Organizations
World content ([organizations](systems/organizations.md)); each path also exists under `/api/gm/worlds/{world_id}/organizations`.
The list and the page return the same fields, with `revealed_sections`, `is_shared` (GM only), `can_edit` and
`editable_fields` (players only). For a player, every unshared section's fields are null and so is `gm_notes`.

| Method | Endpoint | Auth Required |
|--------|----------|---------------|
| GET | /api/gm/campaigns/{id}/organizations | Yes (member; a player gets only those shared with them) |
| POST | /api/gm/campaigns/{id}/organizations | Yes (GM) — `name` required; `status` is `active`, `disbanded`, `secret`, `unknown` or null (else 422); starts shared with no one |
| GET | /api/gm/campaigns/{id}/organizations/{organization_id} | Yes (member; not shared with the player → 403, not in this world → 404) |
| PUT | /api/gm/campaigns/{id}/organizations/{organization_id} | Yes (GM, or a player with `can_edit`: the name + the fields of their shared sections) — a revision |
| DELETE | /api/gm/campaigns/{id}/organizations/{organization_id} | Yes (GM, or the player who made it until someone else has changed it, else 403; `can_delete` on the responses says so) |
| POST/DELETE | /api/gm/campaigns/{id}/organizations/{organization_id}/image | Yes (GM, or a player with `can_edit` who sees its Details; multipart) — the emblem; a revision |
| GET | /api/gm/campaigns/{id}/organizations/{organization_id}/members | Yes (member who sees the organization, else 403) — in the GM's order; a player gets only the memberships they may see |
| GET | /api/gm/campaigns/{id}/organizations/memberships/{npc\|character}/{person_id} | Yes (member who sees that person, else 403; not in this world → 404) — the person's organizations, by name |
| POST | /api/gm/campaigns/{id}/organizations/{organization_id}/members | Yes (GM) — `{person_type, person_id, role?, is_secret?, gm_note?}`; already a member → 409, an older version of a moved character → 400 |
| PUT | /api/gm/campaigns/{id}/organizations/{organization_id}/members/{member_id} | Yes (GM) — any of `role`, `is_secret`, `gm_note` |
| PUT | /api/gm/campaigns/{id}/organizations/{organization_id}/members/order | Yes (GM) — `{member_ids}`, every listed member in the new order; out of date → 409 |
| DELETE | /api/gm/campaigns/{id}/organizations/{organization_id}/members/{member_id} | Yes (GM) |

`GET /api/gm/campaigns/{id}/organizations/linked/{location|timeline_event}/{content_id}` — Yes (member who sees that piece, else
403; not in this world → 404; another type → 422): the organizations linked to it, by name, only those the caller can see:
`{id (the link), description, is_shared (GM only), organization: {id, name, org_type, image_path}}`. Links are made and
removed through `/api/anchors/organization/{id}/…`.

A membership is the same row from both ends: `{id, role, is_secret, gm_note (GM only), organization: {id, name, org_type,
image_path}, person: {type, id, name, image_path, campaign_id}}`.

## Starting points — create and link from a character, an NPC or an organization
`gm/worlds/anchors.py`, [worlds-and-visibility](systems/worlds-and-visibility.md#creating-from-a-starting-point). `{anchor_type}`
is `character` | `npc` | `organization`; `{content_type}` a type in `anchors.CREATABLE` (`location`, `timeline_event`, `npc`, `organization`). An organization takes no `npc` (those are its members), and `organization` is only for `POST /api/anchors/character/{id}/organization` `{name, link_description? (the role, at most 200)}`: the character becomes a member; every other verb or starting point → 404. Unknown
→ 404. Managing a starting point = the GM, a character's owner (not frozen, campaign not ended), or a player with
`can_edit` on the NPC; anyone else → 403. Items: `{id (the link), content_type, content_id, name, summary, description,
can_edit, can_unlink, unlink_deletes, created_at}` — `summary` is a line under the name as the reader may see it (an
event: its date in the eras they see, "12 AR"). (The sheet's old `/api/characters/{id}/timeline-events` routes are gone,
T4: events from a sheet go through here.)

| Method | Endpoint | Auth Required |
|--------|----------|---------------|
| GET | /api/anchors/{anchor_type}/{anchor_id}/{content_type} | Yes (anyone who can read the starting point) — only the linked pieces the caller can see. Events in timeline order (undated, or beginning not shared with the caller, last by title); everything else by name |
| POST | /api/anchors/{anchor_type}/{anchor_id}/{content_type} | Yes (manager) — quick create: a location or an NPC `{name, link_description?}`, an event `{title, era_id, year, link_description?}` (a missing or blank field → 400; an event's era must be shared with a player creator → 403, of this world → 404). The piece is shared, all of it, with everyone who sees the starting point (a character: its owner + its grantees), once; a player creator gets it with `can_edit`; first revision written; link added. 201 |
| POST | /api/anchors/{anchor_type}/{anchor_id}/{content_type}/existing | Yes (manager) — `{content_id, link_description?}`; a piece the caller cannot see → 403, not in the world → 404, already linked → 409. Grants nothing. An NPC relationship goes both ways: it lists from both NPCs (GET), and B → A while A → B exists → 409; DELETE accepts it from either end. A piece linked to itself (an NPC as its own relationship) → 400; "how it is linked" longer than its column (an NPC relationship's label: 100) → 400. 201 |
| DELETE | /api/anchors/{anchor_type}/{anchor_id}/{content_type}/{link_id} | Yes (manager). The GM: removes the link, the piece stays. A player: only their own link to a piece purely theirs (made by them, edited by nobody else) — and that DELETES the piece; anything else → 403 "This link stays…". 204 |

## Loot Tables
| Method | Endpoint | Auth Required |
|--------|----------|---------------|
| POST | /api/gm/tools/loot-tables | Yes (admin for system; GM for campaign-scoped) |
| GET | /api/gm/tools/loot-tables | Yes |
| GET | /api/gm/tools/loot-tables/{id} | Yes |
| PUT | /api/gm/tools/loot-tables/{id} | Yes (admin for system; GM for campaign-scoped) |
| DELETE | /api/gm/tools/loot-tables/{id} | Yes (admin for system; GM for campaign-scoped) |

## Encyclopedia (Bestiary, Spells — same pattern; Items below)
| Method | Endpoint | Auth Required |
|--------|----------|---------------|
| GET | /api/encyclopedia/bestiary | Yes |
| GET | /api/encyclopedia/bestiary/{id} | Yes |
| POST | /api/encyclopedia/bestiary | Yes (admin for system; GM for campaign override) |
| PUT | /api/encyclopedia/bestiary/{id} | Yes (admin for system; GM for campaign override) |
| DELETE | /api/encyclopedia/bestiary/{id} | Yes (admin for system; GM for campaign override) |
*(Replace `/bestiary` with `/spells` for spells)*

`GET /api/encyclopedia/spells` also accepts `?edition=5e|5.5e` (alongside `?campaign_id=N`). `5.5e`
falls back to 5e text per spell name — see the `spells` schema note. `SpellCreate`/`SpellUpdate`/
`SpellResponse` all carry `edition` (default `"5e"`).

## Encyclopedia Items (same 5-method pattern for each)
- `/api/encyclopedia/items/weapons`
- `/api/encyclopedia/items/armor`
- `/api/encyclopedia/items/adventuring-gear`
- `/api/encyclopedia/items/potions`
- `/api/encyclopedia/items/magic-items`
- `/api/encyclopedia/items/food-drink`

## Calendar (one per world)
| Method | Endpoint | Auth Required |
|--------|----------|---------------|
| POST | /api/gm/campaigns/{id}/calendar | Yes (GM) |
| GET | /api/gm/campaigns/{id}/calendar | Yes (member); `current_*` = THIS campaign's date (null for a player not in that campaign, and on the world address); a player gets only the eras shared with them |
| PUT | /api/gm/campaigns/{id}/calendar | Yes (GM); `current_*` set the campaign's date (400 on the world address; `current_era_id` must be this calendar's, else 404) |
| POST | /api/gm/campaigns/{id}/calendar/seasons | Yes (GM) |
| PUT | /api/gm/campaigns/{id}/calendar/seasons/{season_id} | Yes (GM) |
| DELETE | /api/gm/campaigns/{id}/calendar/seasons/{season_id} | Yes (GM) |
| POST | /api/gm/campaigns/{id}/calendar/months | Yes (GM) |
| PUT | /api/gm/campaigns/{id}/calendar/months/{month_id} | Yes (GM) |
| DELETE | /api/gm/campaigns/{id}/calendar/months/{month_id} | Yes (GM) |
| POST | /api/gm/campaigns/{id}/calendar/eras | Yes (GM) |
| PUT | /api/gm/campaigns/{id}/calendar/eras/{era_id} | Yes (GM) |
| DELETE | /api/gm/campaigns/{id}/calendar/eras/{era_id} | Yes (GM) |
| POST | /api/gm/campaigns/{id}/calendar/weekdays | Yes (GM) |
| PUT | /api/gm/campaigns/{id}/calendar/weekdays/{weekday_id} | Yes (GM) |
| DELETE | /api/gm/campaigns/{id}/calendar/weekdays/{weekday_id} | Yes (GM) |

GET calendar response includes nested `seasons`, `months` (`description` for everyone, `gm_notes` null for a player), `eras`, `weekdays` lists; each era carries `is_shared` for
the GM (null for a player). Eras are shared with grants (type `era`); the old `PATCH …/eras/{id}/visibility` is gone.
First era created is automatically `is_primary=True` and must be ascending.
Non-primary eras require `anchor_era_id` + `anchor_era_year` for epoch offset math.

## Timeline (one per world)
| Method | Endpoint | Auth Required |
|--------|----------|---------------|
| POST | /api/gm/campaigns/{id}/timeline | Yes (GM); optional `share_with_campaign_id` (a campaign of this world, else 400) shares it, all of it, with that campaign |
| GET | /api/gm/campaigns/{id}/timeline | Yes (member; players see only events shared with them, sections `description` / `start` / `end` redacted; the GM also gets `shared_sections`); `?location_id=N` / `?npc_id=N` filter to events linking it — `[]` for a player who cannot see that NPC/location (no oracle) |
| GET | /api/gm/campaigns/{id}/timeline/{event_id} | Yes (member; 403 for a player it is not shared with) |
| PUT | /api/gm/campaigns/{id}/timeline/{event_id} | Yes (GM, or a player with `can_edit`: only title, date and the sections they see — `visibility.require_editable`; a date only in an era shared with them, and never re-dating inside a hidden era → 403). Every save is a revision |
| PUT | /api/gm/campaigns/{id}/timeline/order | Yes (GM) — `{event_ids}`: every event of ONE date in its new order → the event list; 409 when the list is not exactly that date's events, 400 for an undated event |
| DELETE | /api/gm/campaigns/{id}/timeline/{event_id} | Yes (GM, or its creator until someone else has changed it → else 403 "ask the GM"). A real delete; its history stays. 204 |
| GET/POST | /api/gm/campaigns/{id}/timeline/{event_id}/npcs | Yes (member / GM) |
| DELETE | /api/gm/campaigns/{id}/timeline/{event_id}/npcs/{link_id} | Yes (GM) |
| GET/POST | /api/gm/campaigns/{id}/timeline/{event_id}/locations | Yes (member / GM) |
| DELETE | /api/gm/campaigns/{id}/timeline/{event_id}/locations/{link_id} | Yes (GM) |

Events sorted by `absolute_year ASC NULLS FIRST, month_order ASC, day ASC`.
Each event response includes `era_dates: List[EraDate]` — the event's date expressed in every era whose range covers the event's `absolute_year`. Hidden eras are excluded for players.
Span events: `end_era_id`, `end_year`, `end_month_order`, `end_day`, `end_absolute_year` are all nullable; null = point-in-time event. Spans can cross era boundaries (start and end era may differ). `end_absolute_year` is computed from `end_era_id + end_year` using the same math as `absolute_year`.

## Session Notes (per-campaign)
| Method | Endpoint | Auth Required |
|--------|----------|---------------|
| POST | /api/gm/campaigns/{id}/sessions | Yes (GM); `share_with_campaign: true` shares all of it with this campaign (else it starts hidden) |
| GET | /api/gm/campaigns/{id}/sessions | Yes (member; a player sees only sessions shared with them or this campaign, unshared sections blanked; the GM gets `is_shared`); accepts `?npc_id=N`, `?location_id=N`, `?event_id=N` (`[]` to a player who cannot see that piece) |
| GET | /api/gm/campaigns/{id}/sessions/{session_id} | Yes (member; 403 for a player it is not shared with); carries `world_id` and `revealed_sections` |
| PUT | /api/gm/campaigns/{id}/sessions/{session_id} | Yes (GM) |
| DELETE | /api/gm/campaigns/{id}/sessions/{session_id} | Yes (GM) |
| POST | /api/gm/campaigns/{id}/sessions/{session_id}/images | Yes (GM, multipart) — an image for the note's rich text; returns `{image_url}` (`uploads/sessions/...`), which the editor embeds by its absolute URL |
| DELETE | /api/gm/campaigns/{id}/sessions/{session_id}/images/{filename} | Yes (GM) |
| POST | /api/gm/campaigns/{id}/sessions/{session_id}/music | Yes (GM, multipart); stores uploaded audio path into `music_url`, returns full session |
| DELETE | /api/gm/campaigns/{id}/sessions/{session_id}/music | Yes (GM); clears `music_url` |
| GET/POST | /api/gm/campaigns/{id}/sessions/{session_id}/npcs | Yes (member / GM) |
| DELETE | /api/gm/campaigns/{id}/sessions/{session_id}/npcs/{link_id} | Yes (GM) |
| GET/POST | /api/gm/campaigns/{id}/sessions/{session_id}/locations | Yes (member / GM) |
| DELETE | /api/gm/campaigns/{id}/sessions/{session_id}/locations/{link_id} | Yes (GM) |
| GET/POST | /api/gm/campaigns/{id}/sessions/{session_id}/timeline-events | Yes (member / GM) |
| DELETE | /api/gm/campaigns/{id}/sessions/{session_id}/timeline-events/{link_id} | Yes (GM) |
| GET/POST | /api/gm/campaigns/{id}/sessions/{session_id}/characters | Yes (member / GM) |
| DELETE | /api/gm/campaigns/{id}/sessions/{session_id}/characters/{link_id} | Yes (GM) |

Sessions ordered by `session_number ASC NULLS LAST, real_world_date ASC, id ASC`.
Each session response includes `era_dates: List[EraDate]` (same pattern as timeline events).
`gm_notes` and `content` are excluded from `SessionNoteListItem` (not just nulled) — list view is lightweight.
`gm_notes` is always stripped from session responses for players.
Image upload (`/images`) stores to `uploads/sessions/{campaign_id}/{session_id}/uuid.ext`, served via StaticFiles.

## Encounters (per-campaign) — GM combat/initiative tool
| Method | Endpoint | Auth Required |
|--------|----------|---------------|
| POST | /api/gm/campaigns/{id}/encounters | Yes (GM); body `{name, character_ids: int[]}` — ids are de-duped and must belong to this campaign (404 otherwise) |
| GET | /api/gm/campaigns/{id}/encounters | Yes (GM); `EncounterListItem` incl. `combatant_count` |
| GET | /api/gm/campaigns/{id}/encounters/{encounter_id} | Yes (GM) |
| PUT | /api/gm/campaigns/{id}/encounters/{encounter_id} | Yes (GM); renames |
| DELETE | /api/gm/campaigns/{id}/encounters/{encounter_id} | Yes (GM); cascades to combatants, not to characters |
| POST | /api/gm/campaigns/{id}/encounters/{encounter_id}/combatants | Yes (GM); 400 if that character is already in the encounter |
| PUT | /api/gm/campaigns/{id}/encounters/{encounter_id}/combatants/{combatant_id} | Yes (GM); sets/clears `initiative`, returns the whole re-sorted encounter |
| DELETE | /api/gm/campaigns/{id}/encounters/{encounter_id}/combatants/{combatant_id} | Yes (GM) |

**GM-only including READS** — there is no player surface and no `is_visible_to_players` flag; a player
gets 403 on GET as well as on writes. Give players a view later by adding the flag, not by loosening this.
Combatants are returned in initiative order by the service (highest first, unrolled LAST — a 2 beats
"hasn't rolled" — ties broken by name so the order is stable between requests), so no caller re-sorts.
`CombatantResponse` denormalises `character_name`/`char_class`/`level` so the page needs no per-row fetch.
V1 holds player characters only: monsters wait for the Bestiary, and turn/round tracking is out of scope.
