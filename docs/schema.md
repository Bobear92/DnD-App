# Database schema (53 tables)

Moved out of CLAUDE.md on 2026-11-23. **This file is the current column listing — update it in the same change as any model/migration.** Why a column is shaped the way it is goes in [schema-notes.md](schema-notes.md).

Columns and the constraints that affect how code is written. **Why** a column is shaped the way it is, the full `character_data` key reference, and seeding history live in [schema-notes.md](schema-notes.md) — put new rationale there and keep this listing to columns plus a one-line note.

```sql
-- Core
users
  id, email (unique), username (unique), password_hash,
  is_admin (boolean, default false), created_at, updated_at,
  password_changed_at (nullable)   ← set by a password reset; login tokens issued before it are rejected (get_current_user)

password_reset_tokens            ← one-time reset links (migration a01182d8bd3b)
  id, user_id (FK→users, CASCADE), token_hash (String(64), unique — SHA-256 of the emailed token; the raw token is never
  stored), expires_at (PASSWORD_RESET_MINUTES, default 60), used_at (nullable — single use), created_at

worlds                          ← a GM's world; owns the shared content and holds many campaigns (migration b7c1d2e3f4a5)
  id, name (String(200)), description, created_by (FK→users — the GM of the world and of every campaign in it),
  created_at, updated_at
  Access is decided ONLY in gm/worlds/access.py: 'gm' = creator, 'player' = member of any campaign in the world.

content_grants                  ← what the GM has shared of world content (migration c8e2f4a6b1d3); read ONLY via gm/worlds/visibility.py
  id, world_id (FK→worlds CASCADE), content_type (String(40) — a REVEALABLE_TYPES key: 'npc' | 'location' | 'map' | 'pin' | 'era' | 'timeline_event' | 'session' | 'character' | 'organization'),
  content_id (no FK — polymorphic; the content's delete calls visibility.delete_grants),
  section (String(40), NULL = the piece itself; else a section key of that type),
  grantee_type ('campaign' | 'user'), grantee_id,
  can_edit (Boolean, default false — migration c7e1a9d3f5b2; only on a piece row to a 'user': that player may edit the
    piece's name + the fields of their shared sections; set_grant refuses it otherwise), created_at
  UNIQUE(content_type, content_id, grantee_type, grantee_id) WHERE section IS NULL, and the same + section WHERE NOT NULL
  (two partial indexes — NULLS NOT DISTINCT needs Postgres 15+)

content_revisions               ← every saved version of editable world content (migration c7e1a9d3f5b2); written ONLY via gm/worlds/revisions.py
  id, world_id (FK→worlds CASCADE), content_type (String(40) — a player-editable REVEALABLE_TYPES key: 'npc' | 'location' |
  'timeline_event' | 'organization'), content_id (no FK — polymorphic, and it OUTLIVES the content: a
  deleted piece's last text stays readable by the GM), editor_user_id (FK→users SET NULL; NULL = the version from
  before history was kept, recorded on the first save), snapshot (JSONB — the whole row after the save), created_at
  INDEX(content_type, content_id). Registered in teardown.POLYMORPHIC_TABLES.

feedback                        ← Feedback-button bug reports + suggestions for the admin (migration 865ce84c5a52; feedback/)
  id, user_id (FK→users), user_name (String(200)), world_id / campaign_id / character_id (FKs SET NULL — a report
  OUTLIVES deletes; registered in teardown.OUTLIVES_DELETES), world_name / campaign_name / character_name (String(200),
  the names at send time, kept as text), kind ('bug' | 'suggestion'), message (Text, ≤ 5,000 — schema), context (JSONB,
  default {} — client-captured route/ids/version/viewport, ≤ 20 KB), snapshot (JSONB, nullable — the on-screen record
  `{type: character|npc|location|session, id, name, data}`, built on the server as the sender reads it, gm_notes /
  personal_notes stripped), screenshots (JSONB list of upload keys, default [] — ≤ 3, uploads/feedback/<id>/, outlive
  world/campaign deletes; migration b7e2c4f19a30), status ('new' | 'seen' | 'done', default 'new'; done = archived), admin_note (Text),
  created_at, updated_at. String columns + pydantic Literals, no PG enums.

campaigns
  id, world_id (FK→worlds, NOT NULL — no ON DELETE: a world is deletable only once it has no campaigns),
  name, description, edition (String(10), default "5e"),
  use_alignment (boolean, default true),                    ← GM toggle; hides alignment field when false
  ability_score_method (String(20), default "standard_spread"), ← "standard_spread" | "point_buy" | "roll"
  allow_reroll_ones (boolean, default false),               ← only applies when ability_score_method="roll"
  leveling_type (String(20), default "milestone"),          ← "milestone" | "experience"
  currency_type (String(20), default "standard"),           ← "standard" (cp/sp/gp/pp) | "full" (adds electrum); drives which coins the character Wallet shows
  starting_equipment (String(20), default "equipment"),     ← "equipment" (grant class+background gear) | "equipment_or_gold" (also allow swapping class gear for class starting gold) | "none" (no starting gear or gold); drives the CharacterCreate Equipment step
  asi_feat_mode (String(20), default "asi_or_feat"),        ← "asi_only" | "asi_or_feat" (RAW 5e choice) | "asi_and_feat"; what a character gets at ASI levels; drives the LevelUpWizard ASI-or-Feat / Feat steps
  campaign_mode (String(20), default "full"),               ← "full" | "worldbuilding"; world-building HIDES (frontend-only, data kept) sheets, encounters, encyclopedia,
                                                              rules settings, NPC combat stats, session Characters Present. Read it ONLY via campaigns/campaignFeatures.js
  status (String(20), default "active"),                    ← "active" | "ended"; ended = read-only (no invites, no character create/edit/delete) but
                                                              members are kept, so what was shared with it stays visible. Gate: gm/campaigns/service.require_campaign_active
  current_era_id (FK→calendar_eras SET NULL, name fk_campaign_current_era),
  current_year, current_month_order, current_day (all nullable)   ← THIS campaign's "today" on its world's one calendar;
                                                              read/written through the campaign address of the calendar (T4)
  created_by (FK→users), created_at, updated_at

campaign_members
  id, campaign_id (FK→campaigns), user_id (FK→users),
  role ('gm' or 'player'), joined_at
  UNIQUE(campaign_id, user_id)

campaign_invites                ← a PENDING invite; the user becomes a campaign_members row only when THEY accept
  id, campaign_id (FK→campaigns, CASCADE), user_id (FK→users, CASCADE), invited_by (FK→users, CASCADE), created_at
  UNIQUE(campaign_id, user_id)  (migration b24c002b0ad5; separate table so no membership check can let an invitee in)

characters
  id, name, race, char_class, level, background, alignment,
  strength, dexterity, constitution, intelligence, wisdom, charisma,
  character_data (JSONB),   ← class-specific MECHANICAL state; shape varies by class. Per-key rationale: docs/schema-notes.md
                              PUT MERGES top-level keys (a missing key is kept); delete with `character_data_remove: [keys]`
      hp_rolls (int)        ← CON-independent max-HP base. Effective max = hp_rolls + level×CON-mod + per-level bonuses, computed
                              at read time (frontend combatBonuses.effectiveMaxHp, backend _effective_max_hp — one shared fixture).
                              Legacy characters stored hp_max (CON baked in) instead.
      current_hp, temp_hp, hit_dice_used, armor_class, inspiration
      currency {cp, sp, ep, gp, pp}
      inventory []          ← SNAPSHOTS of encyclopedia items: {uid, category (REST routing slug), source_id, quantity, equipped,
                              attuned, hand: 'main'|'off'|'both', ...itemFields}. A snapshotted shape that gains a field needs a
                              DATA MIGRATION (never "remove and re-add" — it loses equipped/hand/designations keyed to the uid).
      feats []              ← {id, name, level, effects (snapshot of feats.effects), choices}
      subclass, skill_proficiencies, expertise_skills, race_traits, feat_languages, feat_tool_proficiencies, feat_weapon_proficiencies
      spell_slots {level: {total, used}}, cantrips, known_spells, prepared_locked
      <pool>_used           ← rest counters (second_wind_used, channel_rune_<rune>_used, feat_freecast_<slug>_used, …). Every
                              class/subclass counter needs a row in the backend _REST_RESOURCES table.
      active_effects []     ← keys of effects switched ON (effects/activeEffects.js); a rest never clears it
      Fighter subclasses: maneuvers, ek_spell_slots, bonded_weapon_uids, arcane_shot_options, subclass_cantrips,
                          subclass_save_proficiencies, subclass_languages, runes, rune_items, giants_might_size
      Other: draconic_bloodline, draconic_ancestry, hex_weapon_uid, portent_rolls
  experience_points (integer, default 0),    ← CLAMPED to [0, 355_000] in the SERVICE (MAX_EXPERIENCE_POINTS); frontend mirrors it as MAX_XP
  level_up_pending (boolean, default false), ← XP campaigns RE-DERIVE it on level-up (one award can bank several levels); milestone campaigns clear it
  user_id (FK→users), campaign_id (FK→campaigns),
  notes,                                           ← "public notes" shown to whoever may see the character
  -- no visibility column: who else sees a character is grants (content type 'character', any campaign or player of
  --   its world — they belong to the character and survive a move); `is_visible_to_players` dropped in a2c4e6f8b0d1
  --   (World vs campaign T6)
  is_frozen (boolean, default false),             ← read-only until the GM unfreezes it (b3d5f7a9c1e2, T6)
  superseded_by_id (FK→characters SET NULL, nullable), superseded_at (DateTime tz, nullable)
                                                  ← a MOVE copies the character: the original stays in its campaign,
                                                    frozen, pointing at its newer copy ("older version")
  gm_notes (Text, nullable),                       ← GM only; always stripped from player/owner responses
  backstory (Text, nullable),                      ← markdown prose; owner + all members (read)
  personal_notes (Text, nullable),                 ← owner + GM only; stripped from other player responses
  appearance (JSONB, nullable),                    ← free-text physical description, public to the party; field catalog lives in the
                                                     frontend (appearance/appearanceData.js). NOTHING may ever compute from it.
                                                     Absent from CharacterListItem.
  image_path (String(500), nullable),              ← portrait; served via /uploads/characters/
  theme_music_url (String(500), nullable),         ← pasted URL OR uploaded `uploads/music/...` path
  created_at, updated_at

character_timeline_events                ← junction: timeline event linked to a character (gm/worlds/anchors.py)
  id, character_id (FK→characters CASCADE), event_id (FK→timeline_events CASCADE),
  description,
  created_by_user_id (FK→users SET NULL, nullable),  ← who made the link (migration f4b8d2a6c9e1): a player removes only their own; NULL = made before T4
  created_at
  UNIQUE(character_id, event_id) name="uq_character_timeline_event"

character_npcs                           ← junction: NPC made from / linked to a character (gm/worlds/anchors.py)
  id, character_id (FK→characters CASCADE), npc_id (FK→npcs CASCADE),
  description,
  created_by_user_id (FK→users SET NULL, nullable),  ← who made the link (migration a5c9e3b7d1f4): a player removes only their own; NULL = made before T5
  created_at
  UNIQUE(character_id, npc_id) name="uq_character_npc"

character_locations                      ← junction: location made from / linked to a character (migration d8f2b4c6e1a3;
                                           gm/worlds/anchors.py). Copied to a moved character's copy.
  id, character_id (FK→characters CASCADE), location_id (FK→locations CASCADE),
  description, created_by_user_id (FK→users SET NULL, nullable — who made the link; migration e3a7c9d1f5b8), created_at
  UNIQUE(character_id, location_id) name="uq_character_location"

-- Player Reference Content (system + campaign ownership)
races
  id, name, description, ability_score_increases (JSON), size, speed,
  traits (JSON), languages (JSON), owner_type (ENUM), owner_id, created_at, updated_at

backgrounds
  id, name, description, skill_proficiencies (JSON), tool_proficiencies (JSON),
  languages (JSON), equipment (JSON), feature (JSON), characteristics (JSON),
  owner_type (ENUM), owner_id, created_at, updated_at

feats
  id, name, edition (String(10), default "5e"),    ← "5e" | "5.5e"; one row per edition (like character_classes)
  description, prerequisites (JSON: {} or {"text": "..."}), benefits (JSON),
  effects (JSON, nullable),  ← array of typed mechanical effects: stat_mod, ability_choice, ability_score, attack_mod, action,
                               proficiency, expertise, resource, ac_mod, save_mod, save_advantage, damage_reduction, spell_grant,
                               fighting_style, maneuver_grant, note. NULL/empty = prose-only. Shapes, consumers and authoring:
                               docs/systems/feat-effects.md + the /feat-effects skill. Snapshotted onto character_data.feats[i]
                               at acquisition; re-running seed_feats.py refreshes those snapshots.
  repeatable (boolean), source, owner_type (ENUM), owner_id, created_at, updated_at
  Seeded via seed_feats.py (41 PHB-2014 "5e" + 73 PHB-2024 "5.5e"; idempotent; the file is the source of truth). Coverage is
    CLAUSE-level and a RATCHET GATE: `python report_feat_effects.py --check` against backend/feat_coverage_baseline.json.
    Seeding history, note statuses and current counts: docs/schema-notes.md

character_classes
  id, name (String(100)), edition (String(10)),
  flavor_text (Text), hit_die (Integer), primary_ability (String(100)),
  spellcasting_ability (String(50), nullable),
  saving_throws (JSON), armor_proficiencies (JSON), weapon_proficiencies (JSON),
  tool_proficiencies (JSON), skill_count (Integer), skills_available (JSON),
  owner_type (ENUM: system/campaign), owner_id (nullable),
  created_at, updated_at
  INDEX: ix_character_classes_name

class_features
  id, class_id (FK→character_classes CASCADE),
  level (Integer), feature_name (String(200)), feature_description (Text),
  created_at
  INDEX: ix_class_features_class_id

-- GM Campaign Tools
npcs
  id, world_id (FK→worlds CASCADE),             ← world content: shared by every campaign in the world
  -- Core
  name, race, occupation, alignment,
  status (ENUM: alive/dead/missing/unknown),
  -- Physical
  age, gender, height, weight (all String), appearance (Text), image_path,
  -- Personality & voice
  voice, personality_traits, ideals, bonds, flaws (all Text),
  languages (JSONB),                ← ["Common", "Elvish"]
  -- Narrative (player-visible)
  summary,                          ← short blurb for cards/lists outside the NPC page
  description, backstory,
  -- Location tracking
  last_known_location_id (FK→locations, SET NULL), last_seen_notes,
  -- Media
  theme_music_url,
  -- Combat
  stats (JSONB),
  -- GM only (never returned to players)
  gm_notes,
  created_by_user_id (FK→users SET NULL, nullable),  ← who made it (migration d8f2b4c6e1a3): its creator or the GM may delete it; NULL = the GM / made before T3
  created_at, updated_at
  -- What players see is content_grants (type 'npc'; sections identity/appearance/personality/backstory/whereabouts/stats)

organizations                        ← councils, guilds, cults (migration 1b22e296f434; docs/systems/organizations.md)
  id, world_id (FK→worlds CASCADE), name (String(200)),
  org_type (String(100), free text), status (String(20): active | disbanded | secret | unknown | NULL — checked by the API),
  image_path (the emblem), summary, description, goals, beliefs, methods (Text),
  gm_notes (GM only),
  created_by_user_id (FK→users SET NULL, nullable),  ← the player who made it from their sheet (migration 0253a1527920); NULL = the GM
  created_at, updated_at
  -- What players see is content_grants (type 'organization'; sections details/beliefs/members)

organization_members                 ← who belongs to it (migration 6410e4ffc032); read ONLY via organizations/members.py
  id, organization_id (FK→organizations CASCADE),
  npc_id (FK→npcs CASCADE, nullable), character_id (FK→characters CASCADE, nullable)  ← CHECK: exactly one of the two
  role (String(200), free text), is_secret (Boolean, default false), gm_note (Text, GM only),
  position (Integer — the GM's order; never returned),
  created_by_user_id (FK→users SET NULL, nullable),  ← who added it (migration 0253a1527920)
  created_at, updated_at
  UNIQUE(organization_id, npc_id), UNIQUE(organization_id, character_id)

organization_locations               ← its places (migration 996f9cca72c7); an organization starting point's location link (anchors.py)
  id, organization_id (FK→organizations CASCADE), location_id (FK→locations CASCADE),
  description ("Headquarters"), created_by_user_id (FK→users SET NULL, nullable), created_at
  UNIQUE(organization_id, location_id)

organization_timeline_events         ← the events it was part of (same migration, same path)
  id, organization_id (FK→organizations CASCADE), event_id (FK→timeline_events CASCADE),
  description, created_by_user_id (FK→users SET NULL, nullable), created_at
  UNIQUE(organization_id, event_id)

npc_relationships                    ← NPC-to-NPC named relationships (anchors.py): made from a, listed on BOTH a and b (symmetric)
  id, npc_a_id (FK→npcs CASCADE), npc_b_id (FK→npcs CASCADE),
  relationship_type,                 ← the block's "how it is linked" ("rival"); "" when none was given
  description,                       ← written by the old GM dialog (gone in T5), no longer shown — drop later (contract)
  created_by_user_id (FK→users SET NULL, nullable),  ← who made the link (migration a5c9e3b7d1f4); NULL = before T5
  created_at
  UNIQUE(npc_a_id, npc_b_id)

npc_player_relationships             ← NPC-to-player named relationships, per world (the NPC's); the user must be a player there
  id, npc_id (FK→npcs CASCADE), user_id (FK→users CASCADE),
  relationship_type, description, created_at
  UNIQUE(npc_id, user_id)

location_npcs                        ← junction: NPCs manually linked to a location
  id, location_id (FK→locations), npc_id (FK→npcs),
  description,                      ← NPC's role at this specific location (optional)
  created_by_user_id (FK→users SET NULL, nullable),  ← who made the link: a player removes only their own (gm/worlds/anchors.py)
  created_at
  UNIQUE(location_id, npc_id)

locations
  id, world_id (FK→worlds CASCADE), name,
  description,                      ← player-visible
  gm_notes,                         ← GM only, never returned to players
  location_type, status,
  -- Hierarchy
  parent_location_id (FK→locations, nullable, ondelete SET NULL),
  is_top_level (boolean, default false),   ← exactly one per campaign; service auto-clears old
  is_unknown (boolean, default false),     ← GM marks deliberately; mutually exclusive with top-level/parent
  -- Environment
  weather, plant_life, animal_life, terrain, climate,
  -- Lore & Culture
  history, rumors, government, religion, economy,
  -- Adventure
  threats, available_services, points_of_interest,
  created_by_user_id (FK→users SET NULL, nullable),  ← who made it (migration d8f2b4c6e1a3): its creator or the GM may delete it
  created_at, updated_at                 ← who sees it: content_grants ('location'; migration d4f1a7c9e2b6 dropped the flag)

location_relationships
  id, world_id (FK→worlds CASCADE),
  location_a_id (FK→locations), location_b_id (FK→locations),
  label, direction (ENUM: a_above_b/b_above_a/same_level),
  created_at, updated_at
  UNIQUE(location_a_id, location_b_id)

location_maps
  id, location_id (FK→locations), name, image_path,
  created_at, updated_at                 ← who sees it: content_grants ('map'), and only while its location is visible

map_pins
  id, map_id (FK→location_maps), x_percent, y_percent,
  label, description, linked_location_id (FK→locations, nullable),
  created_at, updated_at                 ← who sees it: content_grants ('pin'), and only while its map is visible

location_links                       ← polymorphic: links a location to any other content type
  id, location_id (FK→locations), content_type (string: npc | loot_table | creature | weapon | armor |
  adventuring_gear | potion | magic_item | food_drink — locations/links.py), content_id, notes, created_at
  ← no FK to the target: an ORM delete listener per linkable model deletes the links with it

-- GM Campaign Calendar System
campaign_calendars                    ← one per WORLD (the table name predates worlds)
  id, world_id (FK→worlds CASCADE, UNIQUE),
  name (default "Campaign Calendar"), days_per_month (default 30),
  use_weeks (boolean, default false),   ← GM must opt in; false = no weekday tracking
  days_per_week (integer, nullable),    ← only meaningful when use_weeks=true
  created_at, updated_at                ← no current date: each campaign keeps its own (campaigns.current_*)

calendar_seasons
  id, calendar_id (FK→campaign_calendars CASCADE),
  name, order_index, created_at, updated_at

calendar_months
  id, calendar_id (FK→campaign_calendars CASCADE),
  season_id (FK→calendar_seasons SET NULL, nullable),
  name (nullable),                      ← optional; display as "Month N" when null
  description,                          ← every member of the world reads it, like the name
  gm_notes (Text, nullable),            ← GM only (migration 7b6296ea5560); stripped in calendar/service.py _calendar_out
  order_index, created_at, updated_at

calendar_weekdays
  id, calendar_id (FK→campaign_calendars CASCADE),
  name, order_index, created_at, updated_at

calendar_eras
  id, calendar_id (FK→campaign_calendars CASCADE),
  name, abbreviation, description,
  direction (ENUM: ascending/descending),
  is_primary (boolean),             ← auto-set on first era; must be ascending
  epoch_offset (int),               ← absolute = era_year + offset (asc) or offset - era_year (desc)
  anchor_era_id (FK→calendar_eras SET NULL, nullable),
  anchor_era_year, anchor_this_year (nullable = transition anchor for descending),
  era_start_absolute, era_end_absolute (nullable = open-ended),
  is_current (boolean), created_at, updated_at
  ← what a player sees: grants, content type 'era' (all-or-nothing). No visibility column.

-- GM Campaign Timeline
timeline_events                       ← one shared world timeline; every campaign in the world edits it
  id, world_id (FK→worlds CASCADE),
  title, description,
  gm_notes (Text, nullable),                ← GM only; never returned to players
  era_id (FK→calendar_eras SET NULL, nullable),
  year, month_order, day (all nullable),
  absolute_year (computed from era + year; used for ORDER BY),
  date_qualifier (String(8), NOT NULL, server default 'on')  ← 'on'|'before'|'after'|'around' (migration e015f75b94cd):
                                            "Before 30,000 BBF" / "c. …"; sorts before / after its year's other events
  position (NOT NULL, default 0),           ← the GM's order among events of exactly the same date (migration f236ceb5481f; PUT …/timeline/order); no history
  -- End date: null = point-in-time event; set = span event (days/weeks/months/years)
  end_era_id (FK→calendar_eras SET NULL, nullable),
  end_year, end_month_order, end_day (all nullable),
  end_absolute_year (computed from end_era + end_year; used for span overlap detection),
  end_description (Text, nullable),         ← how it ended (migration 179942a65702); shared with the end date (section 'end')
  created_by_user_id (FK→users SET NULL, nullable),  ← who made it (migration d8f2b4c6e1a3): its creator or the GM may delete it; NULL = the GM / made before T3
  created_at, updated_at
  ← what a player sees: grants, content type 'timeline_event' (piece + sections 'description', 'start', 'end'; migration 72c7762da20c gave the last two to every existing grant). No visibility column.

timeline_event_npcs                  ← junction: NPC linked to a timeline event (also an NPC starting point's event link)
  id, event_id (FK→timeline_events CASCADE), npc_id (FK→npcs CASCADE),
  description,
  created_by_user_id (FK→users SET NULL, nullable),  ← who made the link (migration f4b8d2a6c9e1); NULL = the GM's route / before T4
  created_at
  UNIQUE(event_id, npc_id)

timeline_event_locations             ← junction: location linked to a timeline event
  id, event_id (FK→timeline_events CASCADE), location_id (FK→locations CASCADE),
  description, created_at
  UNIQUE(event_id, location_id)

-- GM Campaign Session Notes
session_notes
  id, campaign_id (FK→campaigns CASCADE),
  session_number (nullable integer),
  title,
  real_world_date (Date, nullable),           ← real-world date the session was played
  era_id (FK→calendar_eras SET NULL, nullable),
  year, month_order, day (all nullable),      ← in-world start date
  end_year, end_month_order, end_day (all nullable), ← in-world end date; null = point-in-time session
  absolute_year (computed from era + year; used for era_dates display),
  summary,                                     ← short blurb for session list card
  content (Text, nullable),                    ← full Markdown prose ("chapter of a book")
  gm_notes (Text, nullable),                   ← GM only; never returned to players
  music_url (nullable),                        ← pasted URL (Spotify/YouTube/audio) OR uploaded `uploads/music/...` path; played in-browser via MusicPlayer
  music_description (String(500), nullable),   ← label shown over the player
  created_at, updated_at
  -- no visibility column: players see a session through grants (content type 'session', its own campaign or that
  --   campaign's players only); `is_visible_to_players` dropped in f1b3c5d7e9a2 (World vs campaign T5)

session_note_npcs                    ← junction: NPC featured in a session
  id, session_id (FK→session_notes CASCADE), npc_id (FK→npcs CASCADE),
  description, created_at
  UNIQUE(session_id, npc_id)

session_note_locations               ← junction: location visited in a session
  id, session_id (FK→session_notes CASCADE), location_id (FK→locations CASCADE),
  description, created_at
  UNIQUE(session_id, location_id)

session_note_events                  ← junction: timeline event linked to a session
  id, session_id (FK→session_notes CASCADE), event_id (FK→timeline_events CASCADE),
  description, created_at
  UNIQUE(session_id, event_id)

session_note_characters              ← junction: character present in a session
  id, session_id (FK→session_notes CASCADE), character_id (FK→characters CASCADE),
  description, created_at
  UNIQUE(session_id, character_id)

-- GM Combat Encounters (V1: player characters + initiative order only)
encounters
  id, campaign_id (FK→campaigns CASCADE), name, created_at, updated_at

encounter_combatants                 ← junction: a character in an encounter
  id, encounter_id (FK→encounters CASCADE), character_id (FK→characters CASCADE),
  initiative (Integer, nullable),    ← null until rolled/typed; unrolled rows sort LAST (a 2 beats "hasn't rolled")
  created_at, updated_at
  UNIQUE(encounter_id, character_id) name="uq_encounter_combatant"

loot_tables
  id, name, description, owner_type (string: 'system'/'campaign'),
  owner_id, loot_items (JSONB), created_at, updated_at

-- Encyclopedia (system-owned; campaign overrides use same tables with owner_type='campaign')
spells
  id, name, edition (String(10), default "5e"),    ← a spell gets its own 5.5e row ONLY where its 2024 text differs
  level, school, casting_time, range, components (Text),
  duration, description, higher_level (Text, nullable),
  ritual (boolean, default false), concentration (boolean, default false),
  classes, owner_type (ENUM), owner_id, created_at, updated_at
  Identity = name + edition + owner scope (enforced in service.py; no DB UNIQUE constraint).
  EDITION FALLBACK (get_all_spells): `?edition=5e` returns only 5e rows; `?edition=5.5e` returns 5.5e rows SHADOWING 5e rows of
    the same name (campaign beats system; within a tier the exact edition beats the fallback). No filter = every edition listed.
  Seeding (seed_spells.py — 319 SRD 5e spells; seed_artificer_spells.py; seed_phb_spells.py for non-SRD spells): docs/schema-notes.md
  ALL seed scripts UPSERT system rows via shared/seeding.py (the file is the source of truth; campaign rows never touched).
  seed_data.py is DEV ONLY (known-password admin; refuses non-local DBs).

creatures
  id, name, size, type, alignment, challenge_rating, armor_class,
  hit_points, speed, strength/dex/con/int/wis/cha, description,
  owner_type (ENUM), owner_id, created_at, updated_at

weapons
  id, name, damage, damage_type, weight, cost, weapon_category, weapon_type,
  properties (Text: comma-joined property NAMES, e.g. "Ammunition, Heavy, Two-Handed"),
  range_normal (Integer, nullable), range_long (Integer, nullable),
                             ← the distance band as TWO INTEGERS (never a "150/600" string). NULL for a pure melee weapon
                               (its 5 ft is REACH, a different concept); a THROWN melee weapon carries its throw range.
  description, owner_type (ENUM), owner_id, created_at, updated_at

armor
  id, name, armor_type, armor_class, cost, weight,
  strength_requirement, stealth_disadvantage, description,
  owner_type (ENUM), owner_id, created_at, updated_at

adventuring_gear
  id, name, category, cost, weight, description,
  owner_type (ENUM), owner_id, created_at, updated_at

potions
  id, name, rarity, effect, cost, description,
  owner_type (ENUM), owner_id, created_at, updated_at

magic_items
  id, name, item_type, rarity, attunement (boolean), description,
  effects (JSON, nullable — structured mechanics, e.g. [{kind:'weapon_bonus', amount:1}]; authored in
    seed_items.MAGIC_ITEM_EFFECTS; NULL = prose only),
  owner_type (ENUM), owner_id, created_at, updated_at

food_drink
  id, name, category, item_type, cost, weight, description,
  owner_type (ENUM), owner_id, created_at, updated_at

  Item tables are seeded via seed_items.py (idempotent). Row counts and seeding history: docs/schema-notes.md
```

**Campaign homebrew `owner_id`** (races, backgrounds, feats, character_classes, spells, creatures, the six item tables,
loot_tables — every model using `shared/ownership.py CampaignOwned`) is a nullable **FK→campaigns ON DELETE CASCADE**
(`fk_<table>_owner_campaign`, indexed; migration `2d13cfb80752`): NULL for system rows, and a campaign's homebrew is
deleted with it. **Deleting a campaign or world leaves no orphans** — see `gm/campaigns/teardown.py` and
[systems/worlds-and-visibility.md](systems/worlds-and-visibility.md#deleting-a-campaign-or-a-world).

**Note:** Encyclopedia tables (spells, creatures, all item tables) DO have `owner_type`/`owner_id` and
carry **no DB-level `UNIQUE(name)`** constraint (verified against `dnd_app_dev` July 2026 — an earlier
note here claiming otherwise was stale). Campaign overrides work today. Uniqueness is enforced in each
module's `service.py` (spells: name + edition + owner scope), which is what lets one spell exist once
per edition.

## Upload key layout

Every upload goes through `shared/file_storage.py` (its `UploadKind` rows are the source of truth), under a key
`uploads/<folder>/<ids...>/<uuid><ext>` — local disk in dev, R2 in production:

```
uploads/characters/{character_id}/uuid.ext          ← character portraits
uploads/maps/{world_id}/{location_id}/uuid.ext      ← location map images (migrated worlds kept their campaign's id)
uploads/npcs/{world_id}/{npc_id}/uuid.ext           ← NPC portraits
uploads/organizations/{world_id}/{organization_id}/uuid.ext ← organization emblems
uploads/sessions/{campaign_id}/{session_id}/uuid.ext ← session images
uploads/music/{characters/<id> | npcs/<world_id>/<id> | sessions/<campaign_id>/<id>}/uuid.ext ← uploaded theme audio
```
