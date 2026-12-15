import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../shared/components/layout/MainLayout', () => ({
  default: ({ children }) => <div data-testid="layout">{children}</div>,
}));
vi.mock('../../campaigns/CampaignContext', () => ({ useCampaign: vi.fn() }));
vi.mock('react-router-dom', async () => ({
  ...await vi.importActual('react-router-dom'),
  useParams: () => ({ campaignId: '42' }),
  useNavigate: () => mockNavigate,
}));
vi.mock('../locationService', () => ({
  default: {
    getLocations: vi.fn(),
    getMaps: vi.fn(),
    getPins: vi.fn(),
    createLocation: vi.fn(),
  },
  mapImageUrl: (p) => `http://localhost:8000/${p}`,
}));

// The top-level location's page (LocationDetail's own tests cover it); here: what the list hands it
vi.mock('./LocationDetail', () => ({
  LocationPanel: ({ locationId, embedded, playerView, onChanged }) => (
    <div data-testid="top-level-panel" data-id={locationId} data-embedded={String(embedded)} data-pv={String(playerView)}>
      <button onClick={() => onChanged?.({})}>panel-changed</button>
    </div>
  ),
}));

// mockNavigate must be defined before the vi.mock factory runs
const mockNavigate = vi.fn();

import { useCampaign } from '../../campaigns/CampaignContext';
import locationService from '../locationService';
import LocationList from './LocationList';

const GM_CAMPAIGN = { id: 42, name: 'Test Campaign', userRole: 'gm', created_by: 1 };
const PLAYER_CAMPAIGN = { id: 42, name: 'Test Campaign', userRole: 'player', created_by: 99 };

const TOP_LOC = {
  id: 1, campaign_id: 42, name: 'The Known World',
  is_top_level: true, is_unknown: false,
  parent_location_id: null, pin_child_ids: [],
  location_type: 'World', status: 'Active',
  is_shared: true, description: 'The world.',
};

const CHILD_LOC = {
  id: 2, campaign_id: 42, name: 'Neverwinter',
  is_top_level: false, is_unknown: false,
  parent_location_id: 1, pin_child_ids: [],
  location_type: 'City', status: null,
  is_shared: false, description: 'A city.',
};

const MAP = {
  id: 10, location_id: 1, name: 'World Map',
  image_path: 'uploads/maps/42/1/world.png',
  is_shared: true,
};

function renderList() {
  return render(<MemoryRouter><LocationList /></MemoryRouter>);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockNavigate.mockClear();
  locationService.getLocations.mockResolvedValue([TOP_LOC, CHILD_LOC]);
  locationService.getMaps.mockResolvedValue([MAP]);
  locationService.getPins.mockResolvedValue([]);
});

describe('LocationList — tree node navigation (campaignId regression)', () => {
  it('the top-level node goes nowhere: its page is the one above the tree', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderList();
    await waitFor(() => expect(screen.getByText('The Known World')).toBeTruthy());
    fireEvent.click(screen.getByText('The Known World'));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('clicking a child tree node navigates with the correct campaignId', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderList();
    await waitFor(() => expect(screen.getByText('Neverwinter')).toBeTruthy());

    const childRow = screen.getByText('Neverwinter').closest('[class*="cursor-pointer"]');
    fireEvent.click(childRow);

    expect(mockNavigate).toHaveBeenCalledWith('/campaigns/42/locations/2');
    expect(mockNavigate).not.toHaveBeenCalledWith(expect.stringContaining('undefined'));
  });
});

describe("LocationList — the top-level location's page is the start of the hierarchy", () => {
  it('embeds the top-level location above the tree', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderList();
    const panel = await screen.findByTestId('top-level-panel');
    expect(panel).toHaveAttribute('data-id', '1');
    expect(panel).toHaveAttribute('data-embedded', 'true');
    expect(panel).toHaveAttribute('data-pv', 'false');
  });

  it("hands the panel the list's Player View", async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderList();
    await screen.findByTestId('top-level-panel');
    fireEvent.click(screen.getByTitle('Preview what players see'));
    expect(screen.getByTestId('top-level-panel')).toHaveAttribute('data-pv', 'true');
  });

  it('an edit in the panel reloads the list (a rename, or it stops being the top level)', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderList();
    await screen.findByTestId('top-level-panel');
    fireEvent.click(screen.getByText('panel-changed'));
    await waitFor(() => expect(locationService.getLocations).toHaveBeenCalledTimes(2));
  });

  it('no panel without a top-level location', async () => {
    // what the server sends: no longer the top level and with no parent, it is placed nowhere (Unsorted)
    locationService.getLocations.mockResolvedValue([{ ...TOP_LOC, is_top_level: false, is_unplaced: true }, CHILD_LOC]);
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderList();
    await screen.findAllByText('The Known World');
    expect(screen.queryByTestId('top-level-panel')).toBeNull();
  });
});

describe("LocationList — a real player gets the same page as the GM's Player View (T3)", () => {
  it('a player gets the top-level page too', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    renderList();
    expect(await screen.findByTestId('top-level-panel')).toHaveAttribute('data-id', '1');
  });

  it('gives the player the Hierarchy / A–Z toggle and no GM chrome', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    renderList();
    await screen.findByTestId('top-level-panel');
    expect(screen.getByText('A–Z')).toBeInTheDocument();
    expect(screen.queryByTitle('Preview what players see')).toBeNull();
    expect(screen.queryByText(/Previewing as player/)).toBeNull();
    expect(screen.queryByText('New Location')).toBeNull();
  });

  it('the A–Z toggle works for a player', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    renderList();
    await screen.findByTestId('top-level-panel');
    fireEvent.click(screen.getByText('A–Z'));
    expect(await screen.findByText('Neverwinter')).toBeInTheDocument();
    expect(screen.queryByTestId('top-level-panel')).toBeNull(); // it belongs to the hierarchy view
  });

  it('the GM still has the Player View preview with its banner', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderList();
    await screen.findByTestId('top-level-panel');
    expect(screen.queryByText('A–Z')).toBeNull();
    fireEvent.click(screen.getByTitle('Preview what players see'));
    expect(screen.getByText(/Previewing as player/)).toBeInTheDocument();
    expect(screen.getByText('A–Z')).toBeInTheDocument();
  });
});

describe('LocationList — sharing is by grants, not a toggle (World vs campaign T3)', () => {
  it('the GM sees a read-only shared marker per location, with no toggle to click', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderList();
    fireEvent.click(await screen.findByText('Neverwinter')); // wait for the tree
    const shared = screen.getAllByTestId('location-shared-1')[0];
    const unshared = screen.getAllByTestId('location-shared-2')[0];
    expect(shared).toHaveAttribute('title', 'Shared with players');
    expect(unshared).toHaveAttribute('title', 'Not shared with anyone');
    expect(shared.tagName).toBe('SPAN');
    expect(locationService).not.toHaveProperty('toggleLocationVisibility');
  });

  it("the GM's player preview hides a location shared with no one", async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderList();
    await screen.findByText('Neverwinter');
    fireEvent.click(screen.getByTitle('Preview what players see'));
    fireEvent.click(screen.getByText('A–Z'));
    await waitFor(() => expect(screen.queryByText('Neverwinter')).toBeNull());
  });

  it('a real player sees every location the backend returns (it already filtered them)', async () => {
    locationService.getLocations.mockResolvedValue([
      { ...TOP_LOC, is_shared: null }, { ...CHILD_LOC, is_shared: null },
    ]);
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    renderList();
    await screen.findByTestId('top-level-panel');
    fireEvent.click(screen.getByText('A–Z'));
    expect(await screen.findByText('Neverwinter')).toBeInTheDocument();
    expect(screen.queryByTestId('location-shared-2')).toBeNull();
  });

  it('the create dialog has no visibility box and never sends the retired flag', async () => {
    locationService.createLocation.mockResolvedValue({ id: 3, name: 'Docks' });
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderList();
    await screen.findByText('Neverwinter');
    fireEvent.click(screen.getByText('New Location'));
    expect(await screen.findByTestId('create-starts-unshared')).toBeInTheDocument();
    expect(screen.queryByLabelText('Visible to players')).toBeNull();
    fireEvent.change(screen.getByPlaceholderText(/The Underdark/), { target: { value: 'Docks' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Location' }));
    await waitFor(() => expect(locationService.createLocation).toHaveBeenCalled());
    expect(locationService.createLocation.mock.calls[0][1]).not.toHaveProperty('is_visible_to_players');
  });
});

describe("LocationList — a player's hierarchy starts at the uppermost place they can see", () => {
  const TOWN = { ...CHILD_LOC, parent_location_id: null, is_shared: null };
  const INN = {
    id: 3, campaign_id: 42, name: 'The Yawning Portal', is_top_level: false, is_unknown: false,
    parent_location_id: 2, pin_child_ids: [], location_type: 'Inn', status: null, is_shared: null,
  };

  it('without the world, the town they can see is the start: its page above, its children in the tree', async () => {
    locationService.getLocations.mockResolvedValue([TOWN, INN]);
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    renderList();
    expect(await screen.findByTestId('top-level-panel')).toHaveAttribute('data-id', '2');
    expect(screen.getByText('The Yawning Portal')).toBeInTheDocument();
    expect(screen.queryByText('No hierarchy configured yet.')).toBeNull();
  });

  it("the GM's Player View does the same when the top level is shared with no one", async () => {
    locationService.getLocations.mockResolvedValue([
      { ...TOP_LOC, is_shared: false }, { ...CHILD_LOC, is_shared: true }, { ...INN, is_shared: true },
    ]);
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderList();
    await screen.findByTestId('top-level-panel');
    fireEvent.click(screen.getByTitle('Preview what players see'));
    await waitFor(() => expect(screen.getByTestId('top-level-panel')).toHaveAttribute('data-id', '2'));
  });

  it('two places with no visible parent are both roots, and no single page is embedded', async () => {
    locationService.getLocations.mockResolvedValue([TOWN, { ...INN, parent_location_id: null }]);
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    renderList();
    expect(await screen.findByText('The Yawning Portal')).toBeInTheDocument();
    expect(screen.getByText('Neverwinter')).toBeInTheDocument();
    expect(screen.queryByTestId('top-level-panel')).toBeNull();
    fireEvent.click(screen.getByText('Neverwinter'));
    expect(mockNavigate).toHaveBeenCalledWith('/campaigns/42/locations/2');
  });

  it('the start of the hierarchy does not navigate from the tree', async () => {
    locationService.getLocations.mockResolvedValue([TOWN, INN]);
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    renderList();
    await screen.findByTestId('top-level-panel');
    fireEvent.click(screen.getByText('Neverwinter'));
    expect(mockNavigate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('The Yawning Portal'));
    expect(mockNavigate).toHaveBeenCalledWith('/campaigns/42/locations/3');
  });
});

describe('LocationList — a location placed nowhere yet: Unsorted for the GM, Unknown Locations for a player (T6)', () => {
  const VILLAGE = {
    id: 5, campaign_id: 42, name: 'Thornfield', is_top_level: false, is_unknown: false, is_unplaced: true,
    parent_location_id: null, pin_child_ids: [], location_type: 'Village', status: null, is_shared: null,
  };
  const sectionOf = (name) => screen.getByText(name).closest('div.space-y-6 > div');

  it('a player sees a fresh unplaced village under Unknown Locations, not as a root of its own tree', async () => {
    locationService.getLocations.mockResolvedValue([{ ...TOP_LOC, is_shared: null }, VILLAGE]);
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    renderList();
    expect(await screen.findByText('Thornfield')).toBeInTheDocument();
    expect(sectionOf('Thornfield')).toHaveTextContent('Unknown Locations');
    expect(screen.queryByText('Unsorted')).toBeNull();
  });

  it('with no top level shown, the unplaced village is still not a root (the placed town is)', async () => {
    const TOWN = { ...CHILD_LOC, parent_location_id: null, is_shared: null }; // hidden parent: placed
    locationService.getLocations.mockResolvedValue([TOWN, VILLAGE]);
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    renderList();
    expect(await screen.findByTestId('top-level-panel')).toHaveAttribute('data-id', '2');
    expect(sectionOf('Thornfield')).toHaveTextContent('Unknown Locations');
  });

  it('once the GM places it, it moves into the tree', async () => {
    locationService.getLocations.mockResolvedValue([
      { ...TOP_LOC, is_shared: null }, { ...VILLAGE, is_unplaced: false, parent_location_id: 1 },
    ]);
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    renderList();
    expect(await screen.findByText('Thornfield')).toBeInTheDocument();
    expect(screen.queryByText('Unknown Locations')).toBeNull();
    expect(sectionOf('Thornfield')).toHaveTextContent('World Hierarchy');
  });

  it('the GM still sees it under Unsorted, not Unknown', async () => {
    locationService.getLocations.mockResolvedValue([TOP_LOC, { ...VILLAGE, is_shared: true }]);
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderList();
    expect(await screen.findByText('Thornfield')).toBeInTheDocument();
    expect(sectionOf('Thornfield')).toHaveTextContent('Unsorted');
    expect(screen.queryByText('Unknown Locations')).toBeNull();
  });

  it("the GM's Player View shows it where a player would: under Unknown Locations", async () => {
    locationService.getLocations.mockResolvedValue([TOP_LOC, { ...VILLAGE, is_shared: true }]);
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderList();
    await screen.findByText('Thornfield');
    fireEvent.click(screen.getByTitle('Preview what players see'));
    await waitFor(() => expect(sectionOf('Thornfield')).toHaveTextContent('Unknown Locations'));
    expect(screen.queryByText('Unsorted')).toBeNull();
  });
});

describe('LocationList — an unplaced location is the root of its own small tree (QA 2026-12-15)', () => {
  // Millhaven was put under Stormkeep, which is not placed yet: it showed nowhere, because Unsorted was a flat list.
  const STORMKEEP = {
    id: 20, campaign_id: 42, name: 'Stormkeep', is_top_level: false, is_unknown: false, is_unplaced: true,
    parent_location_id: null, pin_child_ids: [], location_type: 'Fortress', status: null, is_shared: true,
  };
  const MILLHAVEN = { ...STORMKEEP, id: 21, name: 'Millhaven', is_unplaced: false, parent_location_id: 20, location_type: 'Town' };
  const sectionOf = (name) => screen.getByText(name).closest('div.space-y-6 > div');

  it('the GM sees Stormkeep in Unsorted with Millhaven under it, apart from the main tree', async () => {
    locationService.getLocations.mockResolvedValue([TOP_LOC, CHILD_LOC, STORMKEEP, MILLHAVEN]);
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderList();
    expect(await screen.findByText('Millhaven')).toBeInTheDocument();
    expect(sectionOf('Millhaven')).toHaveTextContent('Unsorted');
    expect(sectionOf('Stormkeep')).toHaveTextContent('Unsorted');
    expect(sectionOf('Neverwinter')).toHaveTextContent('World Hierarchy');
    fireEvent.click(screen.getByText('Millhaven'));
    expect(mockNavigate).toHaveBeenCalledWith('/campaigns/42/locations/21');
  });

  it('once Stormkeep is placed, the whole branch joins the main tree', async () => {
    locationService.getLocations.mockResolvedValue([
      TOP_LOC, CHILD_LOC, { ...STORMKEEP, is_unplaced: false, parent_location_id: 1 }, MILLHAVEN,
    ]);
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderList();
    expect(await screen.findByText('Millhaven')).toBeInTheDocument();
    expect(screen.queryByText('Unsorted')).toBeNull();
    expect(sectionOf('Millhaven')).toHaveTextContent('World Hierarchy');
  });

  it('a player sees the branch under Unknown Locations', async () => {
    locationService.getLocations.mockResolvedValue([
      { ...TOP_LOC, is_shared: null }, { ...STORMKEEP, is_shared: null }, { ...MILLHAVEN, is_shared: null },
    ]);
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    renderList();
    expect(await screen.findByText('Millhaven')).toBeInTheDocument();
    expect(sectionOf('Millhaven')).toHaveTextContent('Unknown Locations');
  });

  it("an Unknown location's children show under it too", async () => {
    locationService.getLocations.mockResolvedValue([
      TOP_LOC, { ...STORMKEEP, is_unplaced: false, is_unknown: true }, MILLHAVEN,
    ]);
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderList();
    expect(await screen.findByText('Millhaven')).toBeInTheDocument();
    expect(sectionOf('Millhaven')).toHaveTextContent('Unknown Locations');
  });
});

describe("LocationList — with the world shown, a place whose parent a player can't see is its own tree", () => {
  it('the world keeps its page and tree; the town with a hidden parent is drawn beside it, not lost', async () => {
    const TOWN = { ...CHILD_LOC, id: 30, name: 'Jam', parent_location_id: null, is_shared: null }; // parent hidden
    locationService.getLocations.mockResolvedValue([{ ...TOP_LOC, is_shared: null }, TOWN]);
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    renderList();
    expect(await screen.findByTestId('top-level-panel')).toHaveAttribute('data-id', '1');
    expect(screen.getByText('Jam')).toBeInTheDocument();
    expect(screen.queryByText('Unknown Locations')).toBeNull();
  });
});
