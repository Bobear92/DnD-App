---
description: Scaffold a new frontend page (component + service + route)
---

Scaffold a new frontend page for this D&D app. The argument is: `<PageName> <url_path> <description>`

Example: `CharacterCreate /campaigns/:campaignId/characters/create Form page for creating a new character`

## Stack rules (non-negotiable)
- **Tailwind CSS v4 + shadcn/ui only** — never write a `.css` file for new pages
- Use `cn()` from `@/lib/utils` for conditional classes
- Import shadcn components from `@/components/ui/<component>`
- Icons from `lucide-react`
- HTTP calls only through a service built on `createApiClient` (see service pattern below) — never raw `fetch`, `axios.create` or an inline API call in a component
- **`<SelectItem value="">` is forbidden** — use the sentinel `"__none__"` and convert back to `null`/`''` in `onValueChange` (an empty string crashes the React 19 tree)
- **Dark-only app:** prefer theme tokens (`primary`, `foreground`, `muted-foreground`, `card`, `border`, `muted`); never a solid light palette like `bg-amber-50`. A GM-private card uses a faint amber border + tint (`border-amber-500/30 bg-amber-50/5`, as NPCDetail does), labelled "Private"
- **Never declare a component inside a component** — module scope only (`noNestedComponents.test.js`)

## What to build

### 1. `frontend/src/<feature>/pages/<PageName>.jsx`
- Functional component with hooks (`useState`, `useEffect`, `useMemo`)
- Get campaign context and route params:
  ```js
  import { useParams, useNavigate } from 'react-router-dom';
  import { useCampaign } from '../../campaigns/CampaignContext';

  const { campaignId } = useParams();
  const navigate = useNavigate();
  const { campaign } = useCampaign();
  const isGm = campaign?.userRole === 'gm';

  useEffect(() => {
    if (!campaignId) { navigate('/campaigns'); return; }
    loadData();
  }, [campaignId]);
  ```
- GM check: **always** `campaign?.userRole === 'gm'` — never `user.is_admin`
- Wrap all content in `<MainLayout>` from `../../shared/components/layout/MainLayout`
- Include loading state (`<Loader2 className="animate-spin" />`) and inline error state
- All layout via Tailwind utility classes; all interactive elements via shadcn/ui components

### 2. `frontend/src/<feature>/<featureName>Service.js`
Only create if a service file doesn't already exist for this feature. Build the client with the shared factory
(token + expired-session redirect; `singleApiClient.test.js` fails the build on `axios.create`, interceptors, raw
`fetch` or a hand-built Bearer header anywhere else):
```js
import { API_BASE } from '@/lib/api';
import { createApiClient } from '@/lib/apiClient';

const BASE_URL = `${API_BASE}/gm/campaigns`;
const api = createApiClient(BASE_URL);

const myService = {
  getAll: async (campaignId) => {
    const res = await api.get(`/${campaignId}/items`);
    return res.data;
  },
  // ...
};

export default myService;
```

### 3. Register the route in `frontend/src/App.jsx` (a page that needs D&D rules goes in `frontend/src/rulesRoutes.jsx`)
- Import the new component at the top with the other page imports
- Add inside `<Routes>`, wrapped in `<ProtectedRoute>`:
  ```jsx
  <Route path="/campaigns/:campaignId/your-path" element={<ProtectedRoute><YourPage /></ProtectedRoute>} />
  ```
- **A D&D-rules feature** (not world-building lore) gets a `feature` key: add the key to `campaigns/campaignFeatures.js` and wrap the route in `<FeatureRoute feature="...">` so world-building campaigns hide it. Never compare `campaign.campaign_mode` directly.

### 4. Add the nav link in `frontend/src/shared/components/layout/Sidebar.jsx`
- GM-only items in the GM list, player + GM items in both; a `lucide-react` icon and a label matching the page title
- Give it the same `feature` key as the route if it is a rules feature

### 5. Write tests — `frontend/src/<feature>/pages/<PageName>.test.jsx`
Co-locate the test file next to the component. Full patterns (boilerplate, GM/player re-mocking, async anchoring) are in
`docs/testing.md`. Required coverage:
- **Service calls:** the right API method is called with the right arguments
- **Context interaction:** the component reads/writes context (not raw localStorage)
- **Navigation:** `navigate()` is called with the correct path on success
- **Error states:** API failures show an error; navigation and context writes do NOT happen
- **GM gating:** GM-only UI is hidden in player view

Mocking pattern:
```js
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => ({
  ...await vi.importActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));
vi.mock('../../campaigns/CampaignContext', () => ({
  useCampaign: () => ({ campaign: { id: 1, name: 'Test', userRole: 'gm' } }),
}));
vi.mock('../myService', () => ({ default: { getAll: vi.fn() } }));
```

Run tests with `npm test` from `frontend/`.

### 6. Update the docs
The route's row + description, the component/service entries, per-page behaviour and the test catalog go to
`docs/frontend-map.md`; what is still missing goes to `docs/backlog.md`. CLAUDE.md gets nothing unless it is a new
standing rule.

## Reference implementations
- **List page pattern:** `src/npcs/pages/NPCList.jsx` / `src/npcs/pages/NPCList.test.jsx`
- **Detail page with tabs + section editing:** `src/npcs/pages/NPCDetail.jsx`
- **Auth flow tests:** `src/auth/pages/Login.test.jsx` (mocking context hooks)
- **Service pattern:** `src/npcs/npcService.js` or `src/locations/locationService.js`

## Arguments
$ARGUMENTS
