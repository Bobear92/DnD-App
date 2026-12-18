# Backend test catalog

What each backend test file covers, with counts. Moved out of CLAUDE.md on 2026-11-14; **add new test files here.** Conventions (fixtures, required coverage per module type, the list/detail round-trip rule) stay in CLAUDE.md › Testing (Backend).

```
backend/tests/
├── conftest.py                     # shared fixtures + helpers
├── test_auth.py                    # auth module + TestTokenLifetime (exp matches ACCESS_TOKEN_EXPIRE_MINUTES; env var overrides;
                                    #   default 30; expired token → 401; unexpired works). Deploy ticket T5
├── test_file_storage.py            # 32 tests: shared/file_storage.py — key shape is backend-independent; per-kind type/size validation;
                                    #   LocalStorage save/delete/delete-folder + root escape refused; delete_upload_file rejects "/", "\\",
                                    #   ".." filenames; R2Storage against a fake S3 client (put key/content-type/cache header, delete reports
                                    #   existence, folder delete paginates and spares "1/20" when deleting "1/2", non-404 errors raised);
                                    #   backend selection (tests on local temp storage, r2 fails fast naming missing creds). Deploy ticket T4;
                                    #   TestCopyUpload (copy_upload into a new owner's folder on local + R2, nothing to copy → None)
├── test_magic_item_effects.py     # 3 tests: items deep dive T2 — magic_items.effects round-trips through list + detail and
                                    #   update (null by default); seed_items authors weapon_bonus for "Weapon, +1/+2/+3", null otherwise
├── test_potions_move.py           # 4 tests: items deep dive T1 — seed_items sends API potions to Potions (curated name skipped,
                                    #   re-run settles); migration ebff797e3878 moves system potion rows, re-points owned potions
                                    #   (uid/qty kept), leaves real magic items + campaign homebrew alone, re-run is a no-op
├── test_password_reset.py         # 16 tests: post-deploy T4 — forgot-password reply identical for known/unknown emails, link
                                    #   to FRONTEND_URL, only the hash stored, case-insensitive, newer link revokes older, throttle
                                    #   (also for unknown emails); reset works once, expired/garbage fail, 8-char min (refusal doesn't
                                    #   spend the link), earlier sessions signed out; welcome + admin notice (no email in it), failing
                                    #   email never fails a request; postmark config fail-fast + request shape
├── test_hardening.py               # 16 tests: post-deploy T2 slice 3 — upload Content-Type/extension come from the allow-list
                                    #   (music by ext, images by validated type; a client text/html or .html never stored); login
                                    #   throttle (11th try 429 + Retry-After even with the right password, case-insensitive email,
                                    #   other accounts unaffected, success clears, unknown emails count, sliding window); 8-char
                                    #   password minimum; API docs off by default (docs_routes on/off, real app follows the setting)
├── test_campaign_invites.py        # 16 tests: post-deploy T2 slice 2 — invite → accept is the only way in (invitee is not a
                                    #   member until accepting; decline/cancel; nobody else can accept/decline; no direct add route;
                                    #   duplicate/member/unknown-user invites refused; campaign delete clears invites); is_admin is not
                                    #   GM over characters; campaign classes + features writable by that campaign's GM only
├── test_security_leaks.py          # 58 tests: post-deploy T2 slice 1 — all 12 compendium modules refuse a non-member the
                                    #   ?campaign_id list and a campaign row's detail (members + system rows still read); no emails in
                                    #   user search or member payloads; players can't list a hidden location's maps/NPCs/relationships/
                                    #   links or a hidden map's pins; location links are GM-only even on a visible location; timeline/session/character events refuse another campaign's era
                                    #   + TestLeakNpc (grants, T2): an unshared NPC is never named through NPC relationships, session or
                                    #   timeline links (list + detail), location cards or character NPC links; a shared NPC's unshared
                                    #   sections are blanked on location/character cards; "last seen here" needs whereabouts
                                    #   + TestLeakLocation (T3): not listed/readable; never named as a parent, a pin's link, a
                                    #   pin_child_id, a session/timeline link or an NPC's last_known_location; unshared sections blanked
                                    #   + TestLeakMap: two players see different maps of one location; a hidden map's (shared) pins
                                    #   403; a shared map of a hidden location stays hidden; GM marker; grant API finds a map's world
                                    #   + TestLeakPin: hidden pin never returned; description is a section; a hidden pin places no child
                                    #   + TestLeakEra (T4): a hidden era is not in the calendar, an event's dates or era_id, a session's
                                    #   or a character event's dates, nor a session's own era_id; grant API finds an era's world;
                                    #   deleting an era takes its grants
                                    #   + TestLeakTimelineEvent (T4): hidden event not listed/readable (detail, npcs, locations 403);
                                    #   description is a section; not named through session links; ?event_id= on sessions and
                                    #   ?npc_id= / ?location_id= on the timeline are no oracle for a hidden piece; share_with_campaign_id
                                    #   of another world 400; deleting an event takes its grants
                                    #   + TestLeakSession (T5): hidden session not listed/readable (detail + all 4 link lists 403);
                                    #   all or nothing (a section → 422), gm_notes never, the GM's reads untouched; linked NPCs/locations/events
                                    #   the player cannot see stay hidden inside a visible session; ?npc_id= / ?location_id= no
                                    #   oracle; shared only inside its own campaign (other campaign / its player → 400, grantees
                                    #   narrowed); ended campaign keeps its grants; deleting a session or its campaign takes its grants
                                    #   + TestLeakCharacter (T6): unshared character not listed/readable (detail, NPCs, timeline 403;
                                    #   owner + GM always); all or nothing (a section → 422), gm_notes + personal_notes never, the
                                    #   row untouched; shared with one player only; another world's player 403; a session never names
                                    #   a hidden character (detail + link list); delete takes its grants
                                    #   TestLeakNpcEdit (player legend editing): no can_edit 403, a campaign share never edits,
                                    #   hidden-section field / gm_notes / stats / music 403, nothing written when one field is
                                    #   refused, delete 403, another world 403, unshared piece loses edit, hidden NPC's history 403
                                    #   TestLeakNpcPortrait (T2): upload/delete without can_edit 403, Appearance hidden 403,
                                    #   hidden NPC 403, music upload/delete 403, image_path through an update never written
                                    #   TestLeakLocationEdit (player legends T3): no can_edit 403; hidden section, gm_notes,
                                    #   is_top_level / is_unknown 403; a save sending the blanked hidden section keeps its text;
                                    #   delete of a GM location 403 even with can_edit; another world's location 404
├── test_anchors.py                 # gm/worlds/anchors.py (player legends T3, events T4, NPCs T5) — TestRegistry (every ANCHORS row links every (each LinkSpec records its creator, each type has a delete)
                                    #   CREATABLE type; each is player-editable with created_by_user_id); TestCreateMatrix over
                                    #   every starting point × type — location, timeline_event and npc; the world has a shared
                                    #   and a hidden era (no right 403; creator gets can_edit + can_delete; shared like
                                    #   the starting point and no one else, edit rights not copied; sharing copied once; link
                                    #   listed; first revision; GM creates with no grant; blank or missing quick field 400; invisible piece
                                    #   403; link-existing grants nothing + 409 twice; delete by creator/GM only, history kept;
                                    #   a GM unlink keeps the piece; a player's unlink of their untouched piece deletes it; once
                                    #   someone else edits it, or to someone else's piece, the link stays (403)); TestStartingPointRules (frozen / ended 403; the owner sees what
                                    #   the GM made from their sheet; a player never removes a GM-made link (sheet or NPC); the NPC link is
                                    #   the location_npcs row; unknown 404; a moved copy keeps its location links);
                                    #   TestLocationEditHistory (the tree is the GM's; every save a revision, GM's too; GM
                                    #   create starts history; an unplaced player location is Unsorted for the GM);
                                    #   TestPlayerDeleteIsBlockedOnceSomeoneElseEdits (own saves don't block; a GM save,
                                    #   another player's save, a GM map or a GM restore → can_delete false + 403, GM still
                                    #   deletes); TestOwnerSeesNoGmOnlyText (GM-made piece from the sheet: gm_notes hidden,
                                    #   also in history); TestEventDating (T4: a player's quick create in an unshared era 403
                                    #   from both starting points; another world's era 404; the list summary names only shared
                                    #   eras, the GM's all; a GM-dated hidden era is never named to the player; the creator
                                    #   re-dates only into a shared era, absolute year recomputed, gm_notes 403; an editor never
                                    #   re-dates inside a hidden era but edits the rest; every event save a revision; the NPC
                                    #   link is the timeline_event_npcs row; the timeline LIST carries can_edit / can_delete /
                                    #   editable_fields — the EventListItem round-trip); TestNpcs (T5: "my old mentor" from a sheet
                                    #   edited later, can_delete, summary race · occupation; the summary only from shared sections;
                                    #   "my rival was <other legend>" grants nothing and its editor can't manage yours; no
                                    #   self-relationship 400; a relationship lists on both legends — the far editor cannot remove p1's link, a legend it does not touch 404; the sheet's NPC routes are gone). The GM-made-link rule runs over
                                    #   every pair. A move copies every link table of the character row.
├── test_content_grants.py          # Grants (World vs campaign T2): nothing shared by default; campaign grant reaches its players, not
                                    #   campaign B's; player grant reaches only them; revoking the campaign grant keeps a player grant;
                                    #   ended campaigns' grants still apply; a removed player loses the campaign grant; piece without
                                    #   sections = name only; a section hidden while the piece shows (detail + list); a section grant
                                    #   without the piece shows nothing; T2's done scenario; GM sees all + is_shared. Grant API: GET shape,
                                    #   PUT replaces, grantees (no emails), players 403, bad section 422 / foreign campaign or user 400 /
                                    #   unknown type 404, content of another world 404, NPC delete deletes grants. Player-created NPC
                                    #   (creator sees it; share_with_campaign), NPC created shared. Guards: every REVEALABLE_TYPES type
                                    #   has a TestLeak<Type> in test_security_leaks.py; no field in two sections; gm_notes in none;
                                    #   every player-editable type's fields are columns. TestCanEditGrant: can_edit on a player piece
                                    #   grant, re-saving without it removes it, 400 on a campaign / section-only / non-editable type
├── test_content_revisions.py       # Player-edited legends T1: the response's can_edit + editable_fields; a can-edit player saves
                                    #   TestPlayerPortrait (T2): Appearance shared → image_path editable (music never); the player
                                    #   uploads, replaces, removes it; every change a version by its editor; removing none = no version;
                                    #   their shared sections; a whole-form save keeps hidden sections' text; last known location only
                                    #   a visible one (and a hidden one survives their save). History: create + every save by its
                                    #   editor; no-op save = no version; pre-history content gets its old version on first save; the
                                    #   player's history is redacted; GM restore (a new version); player restore 403; restore clears a
                                    #   deleted location; history outlives the NPC (restore 404); a type without history 404
├── test_world_player_view.py       # World vs campaign T7 — a player sees the WORLD: GET /api/characters/world/{id} (GM all
                                    #   + campaigns; player own + shared across campaigns, a campaign grant reaches its players
                                    #   wherever the character lives, private notes never listed, ended campaign still counts,
                                    #   stranger 403 / missing 404, other world never listed); reading another campaign's
                                    #   homebrew opens only while one of its characters is SHARED (revoke → 403; writes stay
                                    #   403; stranger 403; a removed owner → 403 until shared); description only to members; the world address serves a player the union (NPCs by world incl. an
                                    #   ended campaign's grants and a personal one; locations, timeline; stranger 403) (14 tests)
├── test_character_move.py          # World vs campaign T6 — POST /api/characters/{id}/move COPIES: the original stays in A
                                    #   frozen + superseded_by_id, the copy in B (same owner/sheet/story links, live, edits don't
                                    #   touch the original); dry run changes nothing; only the GM; same world only; stranger GM 403;
                                    #   BLOCKED: edition, ended target, a frozen character; WARNINGS: homebrew race (none / base /
                                    #   own version), feats + spells + items, owner not in the target; the original stays in its
                                    #   encounters. TestFrozen: no edits/links/uploads/owner delete, GM notes allowed, GM unfreezes
                                    #   and re-freezes, GM deletes, no rest and no encounter, deleting the copy's portrait keeps the
                                    #   original's file. Sharing: the original keeps its grants, the copy starts with none; the
                                    #   done scenario (end A, move, the player still sees every NPC they knew)
├── test_security_review.py         # 15 tests: deploy-T10 security review regressions — a GM of campaign B can't reach A's
                                    #   maps/pins/NPC links/relationships/links by id under B's URL, nor share A's location/map/pin, nor link a pin to A's location;
                                    #   a music field pointed at another upload never deletes it (character/NPC/session); players
                                    #   get no hidden eras (current_era_id cleared on a copy, DB untouched); hidden NPCs' relationships
                                    #   403 for players and hidden NPCs are filtered from the other side. All fail on the pre-fix code
├── test_seeding.py                 # 22 tests: seed scripts UPSERT system rows (deploy T5b) and never fail silently (T8: fetch_json retries
                                    #   then raises; a failed list stops seed_items/seed_spells; a failed record is `failed`, exits non-zero,
                                    #   the rest saved) — upsert_system_row (create/update/
                                    #   unchanged; never matches a campaign row; owns=False leaves it); seed_spells (re-run fixes text,
                                    #   no duplicate; Artificer tag applied and stable — fake API); seed_phb_spells; seed_classes
                                    #   (restores columns + rebuilds features in place, clean re-run changes nothing); seed_items
                                    #   (equipment updated in place via fake API; a name the API lists twice settles, first record wins; curated idempotent); seed_starting_items (SRD-owned
                                    #   rows untouched, own rows restored); seed_data refuses non-local databases
├── test_schema_ownership.py        # 6 tests (1 CI-only): alembic owns the schema — main.py has no create_all; env.py imports main
                                    #   (so `alembic check` sees every model) and escapes "%" in DATABASE_URL; start.sh migrates before
                                    #   uvicorn with set -euo pipefail and no --reload; requirements.txt has no pytest but keeps httpx;
                                    #   .python-version matches CI's python-version. Deploy ticket T3
├── test_character_data_merge.py    # 13 tests: PUT merges character_data (a save missing keys keeps them — the T5a bug; sent keys overwrite;
                                    #   shallow: nested values replaced whole; null stored as null; full-blob round trip; GM saves merge) +
                                    #   character_data_remove (deletes listed keys, works alone, missing key harmless, wins over a sent value,
                                    #   not echoed, 403 for non-owner, must be a list → 422). Deploy ticket T5a
├── test_cors.py                    # 9 tests: CORS origins come from settings (ALLOWED_ORIGINS) — TestCorsMiddleware (each configured
                                    #   origin passes a preflight with credentials; an unlisted origin gets 400 and no allow-origin header;
                                    #   never "*") + TestAllowedOriginsParsing (dev default, comma/space/trailing-slash parsing, read from env,
                                    #   debug defaults off). Deploy ticket T2
├── test_campaigns.py               # campaign CRUD + member management (remove) + TestUserSearch (username only — never matches or returns email, excludes self, works from 1 char, empty query 422, at most 10, auth required, response shape) + TestCampaignCurrency (currency_type defaults to "standard", GM can set "full", present in list response) + TestCampaignStartingEquipment (defaults to "equipment", GM can set equipment_or_gold/none, present in list) + TestCampaignAsiFeatMode (defaults to "asi_or_feat", GM can set asi_only/asi_and_feat, present in list) + TestCampaignMode (defaults to "full", create in world-building, toggle back and forth, toggle preserves rules settings, unknown mode → 422, player → 403, present in list) + TestCampaignStatus (defaults to "active" in detail + list, ended round-trips through the list, unknown → 422, player → 403, ended blocks invites / invite accepts / character create-update-delete with 400 while reads work, reopening allows changes)
├── test_calendar_timeline.py       # calendar, eras, timeline events (+ TestEventDateQualifier: default on, round-trip, 422, before/after sort), links, location filter + (T4) per-campaign dates and
                                    #   character-event grants. TestCalendarCRUD, TestSeasons, TestMonths, TestMonthOptionalName,
                                    #   TestWeekdays, TestEras (era is_shared follows grants; PATCH visibility gone), TestTimelineEvents
                                    #   (incl. gm_notes, a hidden era is never named to a player), TestEventListFieldRoundTrip (is_shared
                                    #   + revealed_sections in the list), TestEventLinks, TestLocationFilter, TestCampaignDates (7: two
                                    #   campaigns show different "today" on one calendar; calendar edits shared, date not; each player
                                    #   sees only their campaign's date; a world has no date (PUT 400); era must be this calendar's;
                                    #   player 403; deleting the era clears it). (Events made from a character sheet are tested in
                                    #   test_anchors.py — T4 removed the sheet's own event routes.)
├── test_characters.py              # character CRUD + sharing via grants (the toggle route is gone, players can't share, is_shared + world_id in the list), list round-trip incl. owner_username (T3), TestGmNotes (gm_can_set/get, stripped_from_owner, player_cannot_set), TestGmDelete (gm_can_delete, other_player_cannot), TestCampaignEdition (defaults_to_5e, create/update/list), TestCharacterListFieldRoundTrip incl. character_data, TestExperiencePointCap (7 — an over-award clamps to 355,000, exactly-at and below the cap untouched, the reported level-19 over-award case, negative XP floored at 0, the clamp is stored not just displayed, an update omitting XP leaves it alone), TestApplyRest (GM can short/long rest, player 403, non-member 403, cross-campaign filter, Warlock pact slots, Wizard HP+slots, hit dice recovery (half total rounded down min 1 — even + odd level), response shape, Dragonborn Breath Weapon short-rest reset, Relentless Endurance long-rest-only, Drow darkness level-gated, Portent cleared on long rest, Portent untouched on short rest, Battle Master Superiority Dice reset on short + long rest, non-Battle-Master Fighter unaffected, feat resource pools — Lucky+Martial Adept reset on long rest, only short-recharge feat resource resets on a short rest), TestCharacterMusic (owner/GM upload, non-owner player 403, disallowed extension 400, delete clears url), **TestCharacterAppearance** (10 — the physical-description JSONB: null by default, EVERY one of the 23 catalog keys round-trips (multi-line and quoted text included), settable at CREATION (the create path silently dropped it until this test caught it), owner and GM can both write it, a write REPLACES the object so a cleared field really clears, an update that omits it leaves it alone (saving another section must not wipe a description), an arbitrary field set is accepted since the catalog lives in the frontend and is meant to grow, it can be cleared to {}, and another player in the campaign can READ it once the character is visible — unlike gm_notes/personal_notes it is public to the party, being what the other characters see just by looking), feat spell-grant free cast (long rest resets feat_freecast_<slug>_used, short rest leaves it), Eldritch Knight spell slots (long rest resets spell_slots, short rest doesn't, Champion Fighter untouched), **TestInitiativeRest** (64 — `rest_type:"initiative"`: GM applies, player 403, non-member 403, cross-campaign filter, unknown rest_type 422; Ever-Ready Shot regains 1 only when the pool is EMPTY, never exceeds it, level-gated, other subclass/class untouched; it is not a rest — Second Wind/Action Surge/HP/spell slots left alone; Battle Master Relentless in BOTH editions incl. **the Martial Adept 7th die** (6 spent is not empty for that character — the case a flat pool size would get wrong); Bard Superior Inspiration with the pool following CHA (empty at CHA 18, not at CHA 20, minimum of one); Monk Perfect Self regaining **4**; Perfect Focus's `floor` shape (tops up to PB, no-op at or above it, **never reduces** a fuller pool, 2024-only, level-gated); Uncanny Metabolism's `opt_in` shape (does nothing unchosen, regains PB when chosen, never overfills, refuses once its charge is spent, doesn't burn the charge on a full pool, charge returns on a long rest, applies only to the character who chose); the initiative-options endpoint (lists an available opt-in, marks a spent one unavailable, omits characters with no choice, level-gated, player 403, cross-campaign filter, empty id list); Samurai Fighting Spirit (resets on a long rest, survives a short one, other subclasses untouched) + Tireless Spirit; and one call applying all of them across a party); Cavalier pools (both reset on a long rest with named changes, both survive a short one, Warding Maneuver neither reset nor promised below L7, another subclass untouched), Echo Knight pools (all three reset on a long rest with named changes, a L5 Echo Knight is promised only Unleash Incarnation, a short rest recovers Shadow Martyr ALONE and leaves the long-rest two, Shadow Martyr untouched below L10, another subclass untouched) + Legion of One (regains a use when empty, does nothing with a use left, **sizes "empty" by Constitution** — 3 spent is empty at CON 16, level-gated at 18, and is not a rest), Rune Knight pools (both reset on a long rest with named changes, a L5 is promised only Giant's Might, both survive a short rest, a long rest does NOT switch off a running Giant's Might, and another subclass is untouched), Psi Warrior pools (all five reset on a long rest with named changes, a L5 is promised only the Psionic Energy dice, and a short rest recovers the two once-per-rest CHARGES — the die regain + Telekinetic Movement — while leaving the POOL and both long-rest free uses alone, which is the split the subclass exists to test; another subclass untouched), Samurai Strength Before Death (resets on a long rest with a named change, survives a short rest, never promised below L18), Rune Knight Channel Rune (resets on a SHORT rest with a named change — the only Rune Knight pool that does — resets on a long rest alongside Giant's Might, a short rest returns it while leaving both long-rest pools spent, every one of the six counters is zeroed rather than only the carved ones (which runes are carved is frontend state, so a rune moved between rests can't keep a stale count), and another subclass is untouched) (160 tests)
├── test_encyclopedia.py            # bestiary + spells + 6 item types (parametrized); TestSpellFields: ritual/concentration/higher_level defaults, round-trips, survive update, appear in list; TestSpellEdition (10): edition defaults to 5e, round-trips in detail + list, same name in BOTH editions is two rows, duplicate name in the same edition rejected, ?edition returns that edition's text, a 5e query never returns a 5.5e-only spell, **2024 falls back to 5e text when no 5.5e row exists**, a 5.5e row shadows (not duplicates) the 5e fallback, campaign override shadows system within an edition, campaign override beats a 5e fallback row (138 tests total)
├── test_report_feat_effects.py    # the CLAUSE-level feat coverage report (no DB): note statuses (pending/surfaced/unmodelable), feat status (one wired effect no longer hides a pending clause; complete only when every note is surfaced or signed off), counts, the ratchet (a new pending note FAILS, losing a complete feat fails, building a clause is an improvement) + per-note authoring guards over both effect tables (at most one status tag; a tag must say where / what model)
├── test_feat_seed_data.py         # authored-feat GUARDS (no DB): a feat whose text grants a reaction authors a reaction action; an Attack-action bonus action authors the combo trigger; guard self-tests; Shield Master's Interpose Shield in both editions + sync_character_feat_snapshots (refreshes a stale snapshot keeping choices, no-op when current) (8 tests)
├── test_rest_resources.py          # the `_REST_RESOURCES` row table, the long-rest HP restore and the dry-run preview: TestEffectiveMaxHp (shared fixture `fixtures/max_hp_cases.json`, also run by the frontend — hp_rolls ± CON, Tough, Dwarven Toughness, Draconic Resilience under both subclass names, stacking, legacy hp_max, no stored HP; plus a missing CON score, a bare-name feat, a boolean hp_rolls), TestLongRestRestoresHp (8 — **a character storing only hp_rolls IS healed**, each per-level bonus, legacy hp_max, no stored HP left alone, a short rest never touches HP, temp HP cleared), TestRestDryRun (8 — long/short/initiative dry runs save nothing, the preview equals what the real rest then reports, defaults off, player + non-member 403, lists every selected character), TestFighterCoreLevelGates (4 — Second Wind at 1, Action Surge at 2, Indomitable at 9 and long-rest only, a long rest also recovers short pools), TestClassRowsRecover / TestClassRowsStayPut (parametrized over every non-Fighter class row and its negatives — edition-only features, long-only pools on a short rest, Font of Inspiration below 5th, prepare-casters only), TestRowMechanics (the Monk pool named per edition, a two-row resource reported once, only_if_spent silence, Portent for both edition subclass names, cleared lists not shared between characters, a subclass pool never reaching another class, the nothing-to-recover message), TestRestTable (row shape, no duplicate rows, racial rows, the committed frontend contract is current) (84 tests)
├── test_encounters.py              # GM combat/initiative tool: TestCreateEncounter (6 — create, create-with-combatants, dedupe, player 403, non-member 403, cross-campaign character 404), TestListAndGetEncounter (6 — list + combatant_count, campaign scoping, player 403 on list AND on get, 404s), TestUpdateAndDeleteEncounter (5 — rename, player 403, delete, player 403, cascade leaves the character), TestCombatants (9 — add + denormalised name/class/level, player 403, duplicate 400, cross-campaign 404, set/clear initiative, player 403, remove, player 403), TestInitiativeOrder (4 — highest first, unrolled sink last, name tie-break, negatives above unrolled), TestEncounterListFieldRoundTrip (3) = 33 tests
├── test_locations.py               # locations, maps, pins, location NPCs, hierarchy, pin→parent persistence; sharing (T3): toggle
                                    #   routes gone, is_shared marker, a section hidden while the piece shows, share_with_campaign_id on
                                    #   create (and must be this world's), location/map delete takes its maps' + pins' grants; `is_unplaced` (T6: a hidden
                                    #   parent or a pin on a hidden map still counts as placed) (82 tests)
├── test_loot_tables.py             # loot tables (system/campaign ownership)
├── test_feedback.py                # Feedback button T1: TestSubmit (round trip with names resolved server-side; receipt has no admin fields; a lone character fills campaign + world; links an outsider / an unshared player / missing ids name are DROPPED; the world comes from the campaign, not the client; logged-out refused), TestValidation (5,000 limit, empty, unknown kind, 20 KB context — all 422), TestThrottle (11th in an hour 429 per user; a 422 doesn't count), TestAdminOnly (non-admin GM + player 403 on list/patch/delete, nothing changed; logged-out refused), TestTriage (newest first, done hidden unless ?status=done, status filter, note alone keeps status, bad status 422, delete + 404 after), TestOutlivesDeletes (campaign then world deleted → links NULL, names intact), TestFeedbackListFieldRoundTrip; T4 TestScreenshots (3 then 400, non-image/gif 400, > 5 MB 400, only the sender — GM/admin/missing 404, logged-out refused; Delete removes the folder; files survive campaign + world delete); T5 TestSnapshot (character snapshot has no gm_notes/personal_notes at any depth even for the GM; none for a character the sender can't see; NPC only once shared, GM's has no gm_notes; location read in the report's world, none for an outsider; session; the page record beats the character; list carries snapshot_summary not data; GET one admin-only + 404)
├── test_teardown.py                # 36 tests: gm/campaigns/teardown.py — TestOrphanGuard (every non-cascading FK is to users or in STRICT_FKS; every loose _id column is in a registered polymorphic table; every owner_type table is CampaignOwned (13); every OUTLIVES_DELETES table (feedback) has only SET NULL FKs; link types = the schema Literal; deleting any linkable row via the ORM takes its links); TestCampaignDeleteLeavesNothing (EVERY table's row count + every upload file back to the baseline after deleting a fully loaded campaign; world content survives; ended deletable; another campaign untouched); TestWorldDeleteLeavesNothing (a built world; last campaign then world); TestMovedCharacterVersions (deleting either campaign keeps the other version with its own portrait/music; deleting the original character too); TestPlayerGrants (dropped when their only campaign goes or they are removed from it, kept while in another); TestConfirmName (422 missing, 400 wrong/case, trimmed ok — campaign + world); TestDeletePreview; TestDeleteAuth (player/stranger 403); TestSingleDeletesTakeTheirFiles (character, NPC + its links, session music); TestLocationLinkTypes (unknown/'item' 422, missing 404, other world 404, a service delete takes the link)
├── test_worlds.py                  # TestWorldCRUD (any user creates, name required, auth, GM rename, player 403 on update/delete, outsider 403, 404, delete empty / 400 with campaigns) + TestCampaignsInWorlds (no world_id starts one, add to own world, not someone else's 403, missing 404, world survives its campaign) + TestListWorlds (GM sees all campaigns, player only theirs, outsider none, campaign items carry world fields) + TestCampaignListWorldFieldRoundTrip + TestSharedWorldContent (NPCs/locations/calendar/timeline shared across a world's campaigns, players of two campaigns see the same NPC, other worlds not shared, sessions stay per campaign, a session links a world NPC made in another campaign, NPC-player relationship per world) + TestWorldLevelAddresses (every world-content route exists under both prefixes, GM builds a world with no campaigns, a later campaign sees it, same roles via the world address, player sees only visible rows, missing world 404, NPC create needs exactly one scope) (37 tests)
├── test_npcs.py                    # NPC CRUD, sharing (is_shared follows grants, old visibility toggle gone, player can't share), gm_notes stripping, image, relationships, player-relationships, last_known_location, TestNPCMusic (GM upload, player 403, delete clears url); TestNPCRelationships now goes through the anchor routes (label lands in relationship_type, B's page lists it too and B → A is 409, unlink from either end keeps the NPC, label optional and ≤100, no self-link, duplicate 409, a player without edit rights 403)
├── test_session_notes.py           # session CRUD (10), list (4), TestSessionSharing (starts hidden unless shared with the campaign, GM shares through the grant API, player cannot share, the visibility PATCH is gone) (4), gm_notes (3), fields (2, incl. music_description on create), list-field round-trip (3), filters (?npc_id/?location_id/?event_id) (3), NPC links (5), location links (3), event links (3), character links (4), TestSessionMusic (GM upload, player 403, delete clears url) (3) = 47 tests
└── test_races_backgrounds_feats.py # admin-only compendium (parametrized) + TestFeatEdition (edition defaults to 5e, round-trips in detail + list, ?edition filter, no-filter returns all, update edition) (6) + TestFeatEffects (effects default to null, round-trip in detail + list, survive update) (4)
```

Modules covered by `TestXxxListFieldRoundTrip`: `timeline_events`, `locations`, `characters`, `session_notes`. NPCs exempt (use same response schema for list + detail).
