# Session log tag list

The controlled vocabulary for the `tags:` and `issues:` fields in session logs. `/log` picks from
this list. **When a session needs a tag that isn't here, add it to the right section in the same
change** — don't invent a synonym for one that exists. INDEX.md flags any tag a log uses that is
missing from this file.

Format: lowercase kebab-case, singular. One line per tag: `` - `tag` — what it means ``.
The hook reads the backticked tag at the start of each line, so keep that shape.

## Issues (the `issues:` field only)

What went wrong in the session. Counted in INDEX.md per issue and per class/subclass, so a retro
can see whether a problem is shrinking. Mark one only when it actually happened.

- `raw-correction` — stored rules text (a feature blurb, pool option or feat) was wrong and had to be corrected
- `wrong-surface` — a feature was placed on one surface and then moved to another
- `computed-not-shown` — a value was computed correctly but nothing displayed it (or a field had no reader)
- `mechanism-extended` — an existing shared table/mechanism needed a new field mid-build
- `prose-to-mechanic` — a clause left as prose turned out to be buildable and was built
- `rework` — files built earlier in the same feature had to be re-edited
- `presentation` — a correct number or card read wrong at the table (doubled damage, a "+2" beside a total)

## Kind of work

- `build` — new mechanics or features
- `qa` — a QA pass (Robert drives the app; fixes follow)
- `bugfix` — fixing a defect outside a QA pass
- `consolidation` — merging duplicated code/tables into a shared mechanism
- `docs` — documentation, CLAUDE.md, retros, plans
- `tooling` — hooks, skills, commands, scripts, CI
- `parallel-agents` — tickets run by subagents in separate git worktrees, orchestrated and shipped from one session

## Mechanisms (shared tables and modules)

- `attack-riders` — `ATTACK_RIDERS` (riders on weapon attack cards)
- `entry-riders` — `ENTRY_RIDERS` (riders on one named entry)
- `attached-features` — `ATTACHED_FEATURES` / `attachedAs` (limited-use features riding on an attack)
- `subclass-grants` — `subclassGrants.js` (subclass choices at level-up)
- `subclass-spells` — `subclassSpells.js` (fixed subclass spell grants)
- `subclass-proficiencies` — fixed subclass proficiency grants (`SUBCLASS_PROF_GRANTS_5E`)
- `level-choices` — `levelChoicesData.js` (learn-N-from-a-pool)
- `rest-resources` — config `restResources` / `RestResourceControl` / rest trackers
- `active-effects` — `effects/activeEffects.js`
- `defenses` — `defenses/defenses.js` (resistances, immunities, damage reduction)
- `save-features` — `skills/saveFeatures.js`
- `skill-advantage` — `skills/skillAdvantage.js`
- `senses` — `senses/senses.js`
- `companions` — `companions/companionData.js`
- `equipment-features` — `inventory/equipmentFeatures.js` (features an item unlocks)
- `feat-effects` — feat `effects` model (`featEffects.js` + `seed_feats.py`)
- `class-config` — data-driven class configs (`ClassSheet`)
- `initiative` — `initiativeData.js` + `_INITIATIVE_RESOURCES`
- `skill-bonuses` — `skills/skillBonuses.js` (permanent flat bonus to one skill)
- `save-proficiencies` — `skills/saveProficiencies.js` (feature-granted save proficiency, `CLASS_SAVE_PROFS`)
- `auto-effects` — `leveling/levelUpAutoEffects.js` (derived effects announced in the level-up wizard)
- `feat-acquisition` — `feats/featAcquisition.js` + `FeatChoiceFields` (the one flow for taking a feat)
- `feature-gate` — `shared/featureGate.js` (`matchesGate`, `normEdition`, `isEdition2024`)
- `character-context` — `shared/characterContext.js` (`sheetCtx` in CharacterDetail)
- `ability-math` — `shared/abilityMath.js` (ability modifier, proficiency bonus, signed printers)
- `max-hp` — effective max HP (`effectiveMaxHp` / backend `_effective_max_hp`, `hp_rolls`)
- `responsive-guard` — the static responsive ratchet (`scripts/responsive-guard.mjs`, `responsiveGuard.test.js` + baseline)
- `hover-reveal` — `shared/hoverReveal.js` (`HOVER_REVEAL`: hover-revealed controls, always shown on touch)

## Systems and surfaces

- `action-economy` — the Action Economy tab
- `items-tab` — Items tab / inventory
- `stats-tab` — Stats tab (identity, abilities & skills, HP & movement)
- `spells-tab` — Spells tab
- `features-tab` — Features tab (class features, feats)
- `narrative-tab` — Narrative tab
- `level-up-wizard` — LevelUpWizard
- `character-create` — CharacterCreate
- `character-list` — CharacterList (party list, GM rest dialog)
- `encyclopedia` — encyclopedia pages and tabs
- `mechanics-page` — an encyclopedia Mechanics reference page
- `encounters` — the GM encounters / initiative page
- `campaign-tools` — NPCs, locations, calendar, timeline, sessions
- `session-logs` — the session-log system itself
- `theme` — app theming / Tailwind colours (index.css, the `dark` class, palette choices)
- `campaign-settings` — the Campaign Settings page and sidebar/nav structure
- `search-select` — the shared `SearchSelect` picker (choose one existing item from a list that can grow)
- `responsive` — layout on phone/tablet/laptop/monitor widths (`docs/tickets/responsive-design.md`)
- `e2e-sweep` — the Playwright viewport sweep and its stack (`frontend/e2e/`, `seed_e2e.py`, `scripts/e2e-up.sh`)
- `ci` — the GitHub Actions workflow (`.github/workflows/ci.yml`) and its jobs/gates
- `app-shell` — the layout every page sits in: `MainLayout`, `Sidebar` (and its phone drawer), `Header`

## Risk and backend

- `migration` — an Alembic migration
- `seed-data` — seed scripts (`seed_feats.py`, `seed_items.py`, …)
- `rest-endpoint` — the rest / initiative endpoint (`_compute_rest_patch`, `_INITIATIVE_RESOURCES`)
- `snapshot-backfill` — fixing data snapshotted onto stored characters
- `deployment` — production hosting, releases, rollback, environments (`docs/deployment.md`)
- `data-safety` — protecting stored user data across deploys (migrations, backups, whole-blob writes)
- `security` — authorization, visibility leaks, XSS, upload safety (security-reviewer findings and their fixes)
- `auth` — login, registration, password reset, sessions/tokens, account emails
- `flaky-test` — a test that passed locally but failed under CI load (async anchoring; `SLOW_MOCKS=1`)
- `5e` — the session was specifically about 2014 rules
- `2024` — the session was specifically about 2024 rules

## Decisions

- `user-rule` — Robert set a standing rule
- `prose-signoff` — Robert ruled on prose-only items
- `guard-test` — a QA finding became a guard test
- `retro` — a retrospective was written

## Subject — classes and subclasses

Open-ended: add each class and subclass the first time a session touches it. Always tag BOTH the
class and the subclass. Counted against issues in INDEX.md.

- `fighter`
- `champion`
- `battle-master`
- `eldritch-knight`
- `arcane-archer`
- `cavalier`
- `echo-knight`
- `psi-warrior`
- `rune-knight`
- `samurai`
- `barbarian`
- `bard`
- `cleric`
- `druid`
- `monk`
- `paladin`
- `ranger`
- `rogue`
- `sorcerer`
- `warlock`
- `wizard`
- `artificer`

## Subject — feats, features, options and other subjects

Open-ended: add a feat, named feature or pool option when a session does real work on it.

- `claude-md` — CLAUDE.md content
- `ai-workflow` — how the AI work is organized: agents vs. skills vs. docs, context size
- `worldbuilding-demo` — the January 2027 world-building demo for Robert's players
- `grappler`
- `sharpshooter`
- `great-weapon-master`
- `shield-master`
- `sentinel`
- `polearm-master`
- `tavern-brawler`
- `giants-might`
- `channel-rune`
- `rune-carving`
- `bonus-proficiencies`
- `grapple`
- `runic-juggernaut` — Rune Knight L18 (Huge size option + reach)
- `runic-shield` — Rune Knight Runic Shield
- `great-stature` — Rune Knight Great Stature
- `fire-rune` — Rune Knight Fire Rune (passive tool doubling, Channel Rune)
- `weapon-reach` — weapon/creature reach (`weaponReach`, `WeaponReachBadge`)
- `tool-checks` — tool-check proficiency (`inventory/toolChecks.js`)
- `surprise` — the (unmodelled) surprised condition
- `fighting-spirit` — Samurai Fighting Spirit (active effect, temp HP, attack advantage)
- `elegant-courtier` — Samurai Elegant Courtier (Persuasion +WIS, WIS save, INT/CHA fallback)
- `rapid-strike` — Samurai Rapid Strike
- `strength-before-death` — Samurai Strength Before Death
- `tireless-spirit` — Samurai Tireless Spirit (initiative regain)
- `starting-equipment` — character-creation starting equipment / weapon picker
- `campaign-mode` — world-building-only mode (`campaign_mode`, `campaignFeatures.js`, `FeatureRoute`)
- `worlds` — the World → Campaign structure (a GM's World holds several campaigns; `docs/tickets/world-vs-campaign.md`)
- `visibility` — what players can see: `content_grants`, campaign/player grants, revealable sections, `<RevealControl>`
- `player-editing` — players editing world content the GM granted them (`can_edit`, `require_editable`, `content_revisions` history)
- `starting-points` — creating/linking world content from a character or NPC (`gm/worlds/anchors.py`, `LinkedContentBlock`)
- `rich-text` — the shared `RichTextEditor` (tiptap) and rich-text fields (session notes, NPC backstory)
- `race-traits` — racial traits and where they surface (`raceTraitsData.js`)
- `organizations` — the Organizations pages, members and links (`organizations/`, `docs/tickets/organizations.md`)
- `feedback` — the Feedback button: bug reports/suggestions, the admin inbox (`feedback/`, `docs/tickets/feedback-button.md`)
- `feedback-mcp` — the feedback helper, an MCP server for sorting reports into GitHub issues (`feedback-mcp/`, `docs/tickets/feedback-mcp.md`)
- `location-maps` — the location map viewer: maps, pins, zoom/pan, Explore (`locations/pages/LocationDetail.jsx` Maps tab)
