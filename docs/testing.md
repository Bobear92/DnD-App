# Testing reference

How to write tests for this app — backend pytest and frontend Vitest. **Read this before writing or changing tests.**
The standing rules (tests ship with every feature, never two pytest runs at once, async anchoring, no nested components,
no level labels) stay in CLAUDE.md › Testing. The per-file catalogs are elsewhere: backend in
[backend-tests.md](backend-tests.md), frontend in [frontend-map.md](frontend-map.md).

---

## Backend (pytest)

### Running
```bash
cd backend
source venv/Scripts/activate
pytest                        # run all tests
pytest tests/test_auth.py     # single file
pytest -k "test_gm"           # by name pattern
pytest -v                     # verbose (show each test name)
```

### Test database
Tests run against `dnd_app_test` (never `dnd_app_dev`), derived automatically from `DATABASE_URL` in `backend/.env`.
Tables are created once per session and wiped between tests — no manual setup.

The session fixture does `DROP SCHEMA public CASCADE` + `CREATE SCHEMA public` at **session start** (not just end) so
stale schemas from model changes or interrupted runs never cause `UndefinedColumn` failures. Never change this to
`create_all`-only — it won't pick up new columns on existing tables. (This is also why two concurrent pytest runs destroy
each other — see CLAUDE.md.)

Teardown uses raw `DROP TABLE IF EXISTS ... CASCADE` because the calendar's circular FK can't be topologically sorted;
see [systems/calendar.md](systems/calendar.md).

### Fixtures and helpers (`backend/tests/conftest.py`)
| Helper | Returns | Use for |
|--------|---------|---------|
| `client` (fixture) | `TestClient` | Every test |
| `make_user(client, n)` | `(headers, user_id)` | Regular user; `n` makes distinct users |
| `make_admin(client, n)` | `(headers, user_id)` | Admin user (flips `is_admin` in DB) |
| `make_campaign(client, gm_headers)` | `campaign_id` | Campaign setup |
| `invite_player(client, gm_headers, campaign_id, player_user_id)` | — | Make them a player (invite + accept — the only way to join) |
| `register(client, ...)` | response | Low-level registration |
| `auth_headers(client, ...)` | `{"Authorization": ...}` | Low-level auth header |

### File naming
One file per module: `backend/tests/test_<module>.py`; shared fixtures in `conftest.py`; shared cross-language fixtures in
`backend/tests/fixtures/`. Add every new file to [backend-tests.md](backend-tests.md).

### Required coverage by module type

**Campaign-scoped content** (NPCs, Locations, Session Notes…):
- GM can create / update / delete
- Player cannot create / update / delete (403)
- Non-member gets 403
- Visibility: GM sees all; player sees only `is_visible_to_players=true`
- If the module has `gm_notes`: GM can set and read it; the player response strips it

**System/campaign-owned content** (Encyclopedia, Loot Tables):
- Admin can create/update/delete system content; non-admin gets 403
- GM can create/update/delete campaign content for their campaign; non-GM gets 403
- Non-member cannot access campaign content
- `?campaign_id` list merges campaign entries over system entries (same name → campaign wins)

**Admin-only compendium** (Races, Backgrounds, Feats):
- Admin can create/update/delete; non-admin gets 403
- Any authenticated user can list/get
- `?campaign_id` returns system + campaign entries

**User-owned content** (Characters):
- Owner can create/update/delete; non-owner cannot update/delete
- GM sees all; player sees own + `is_visible_to_players=true`
- Only GM can toggle visibility

Templates: `test_npcs.py` (campaign-scoped), `test_encyclopedia.py` (system/campaign), `test_races_backgrounds_feats.py`
(admin-only), `test_characters.py` (user-owned).

### Patterns
- Group with `pytest` classes (`class TestCreateNPC:`)
- `pytest.mark.parametrize` when the same assertions apply across endpoints (see `test_encyclopedia.py`)
- Do not mock the database — all tests hit `dnd_app_test` via the real ORM
- Each test is self-contained: create all data it needs, assert, done
- Never test only the happy path of a GM-gated action — always add the player and non-member 403 cases

```python
class TestCreateMyThing:
    def test_player_cannot_create(self, client):
        gm_headers, _ = make_user(client, 0)
        player_headers, player_id = make_user(client, 1)
        campaign_id = make_campaign(client, gm_headers)
        invite_player(client, gm_headers, campaign_id, player_id)
        resp = client.post(f"/api/.../campaigns/{campaign_id}/things",
                           json={"name": "Test Thing"}, headers=player_headers)
        assert resp.status_code == 403
```

### `gm_notes` stripping
```python
class TestMyThingGmNotes:
    def test_gm_notes_stripped_from_player_response(self, client):
        # GM creates with gm_notes="secret", invites a player, player reads the detail:
        detail = client.get(f"/api/.../things/{item_id}", headers=player_headers).json()
        assert detail.get("gm_notes") is None
```

### List/detail round-trip (REQUIRED for every module with a `*ListItem` schema)
FastAPI's `response_model` silently strips any field that is in `*Response` but missing from `*ListItem`. The field is
saved correctly and the detail endpoint passes, so the regression is invisible without this class. Each test writes a
value (POST or PUT) and reads it back from the **list** endpoint:

```python
class TestWidgetListFieldRoundTrip:
    def _list(self, client, campaign_id, headers):
        return client.get(f"/api/.../widgets", headers=headers).json()

    def test_description_in_list_after_create(self, client):
        # POST with description → GET list → assert description present
        ...

    def test_description_in_list_after_update(self, client):
        # PUT with description → GET list → assert description updated
        ...
```

Covered: `timeline_events`, `locations`, `characters`, `session_notes`. NPCs are exempt (they use `NPCResponse` for both).
A new field on spells or other encyclopedia content gets the same treatment: defaults correctly, round-trips on create,
present in the list response.

---

## Frontend (Vitest + React Testing Library + jsdom)

### Running
```bash
cd frontend
npm test              # run all tests once
npm run test:watch    # watch mode
SLOW_MOCKS=1 npm test # surface async-anchoring flakes (defers every mockResolvedValue by 50ms)
```
Run from PowerShell if every suite fails with "reading config" — that is a lowercase `c:/` drive-letter cwd, not code.

### Setup
- Config in `vite.config.js` under `test` (`environment: 'jsdom'`, `globals: true`)
- Global setup `src/test/setup.js`: jest-dom matchers; `scrollIntoView` stub (Radix Select calls it, jsdom lacks it);
  the `SLOW_MOCKS` harness

### File naming
Co-locate: `Foo.jsx` → `Foo.test.jsx`. Add each new file to the catalog in [frontend-map.md](frontend-map.md).

### What to test for each page/component
- **Service calls:** the right API method with the right arguments (e.g. the `campaignId`)
- **Loading and error states:** loading renders; an API failure surfaces a message, and navigation/context updates do NOT happen
- **Context:** reads/writes go through context, not raw localStorage
- **Navigation:** `navigate()` called with the correct path on success
- **GM gating:** GM-only elements hidden in player view
- **Nullable `<Select>` fields:** render with the field `null` and assert no crash (guards the `<SelectItem value="">` crash)

### Mocking patterns
```js
// A service module
vi.mock('../npcService', () => ({ default: { getNpcs: vi.fn() } }));

// useNavigate
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => ({
  ...await vi.importActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

// A context hook (single role)
vi.mock('../../campaigns/CampaignContext', () => ({
  useCampaign: () => ({ campaign: { id: 1, name: 'Test', userRole: 'gm' } }),
}));

// Both GM and player in one file: auto-mock, then set per test
vi.mock('../../campaigns/CampaignContext');
import { useCampaign } from '../../campaigns/CampaignContext';
vi.mocked(useCampaign).mockReturnValue({ campaign: { id: 1, userRole: 'player' } });
```

Render a routed page with `MemoryRouter` + `Routes` so `useParams` resolves:
```jsx
render(
  <MemoryRouter initialEntries={[`/campaigns/42/my-route`]}>
    <Routes><Route path="/campaigns/:campaignId/my-route" element={<MyPage />} /></Routes>
  </MemoryRouter>
);
```

### Queries
- Assert on fetched content with `await screen.findByText(...)` (see the async-anchoring rule in CLAUDE.md)
- Don't use `getByText` when several elements share the text — use `getAllByText` or a `data-testid`
- Assert against what is actually rendered (a true minus sign, CSS `capitalize`, read-only text)
- Static-data tabs (e.g. `encyclopedia/data/skillsData.js` → `SkillsTab`) need no service mocks: render, click, and check
  the data array's length/integrity plus one detail panel

## Running the backend suite faster

`bash scripts/test-backend.sh` runs every backend test in 10 parts at once (`SHARDS=4` for fewer). Each part has its own
database, `dnd_app_test_1` and up, created when missing. Plain `pytest` is unchanged and uses `dnd_app_test`. Do not start
the script twice at once, and do not restart the backend while it runs: that stops every Python process.
