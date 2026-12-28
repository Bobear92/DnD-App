import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../shared/components/layout/MainLayout', () => ({
  default: ({ children }) => <div data-testid="layout">{children}</div>,
}));

// Render all tab panels unconditionally so tests can find content without clicking tabs
// (Tabs reports its active value, and a trigger switches it, so the page's own tab logic stays testable.)
vi.mock('@/components/ui/tabs', async () => {
  const React = await vi.importActual('react');
  const SetTab = React.createContext(null);
  return {
  Tabs: ({ value, onValueChange, children }) => (
    <SetTab.Provider value={onValueChange}><div data-testid="tabs" data-active={value}>{children}</div></SetTab.Provider>
  ),
  TabsList: ({ children }) => <div>{children}</div>,
  TabsTrigger: function TabsTrigger({ value, children }) {
    const setTab = React.useContext(SetTab);
    return <button data-value={value} onClick={() => setTab?.(value)}>{children}</button>;
  },
  TabsContent: ({ children }) => <div>{children}</div>,
};
});
vi.mock('../../campaigns/CampaignContext', () => ({ useCampaign: vi.fn() }));
vi.mock('react-router-dom', async () => ({
  ...await vi.importActual('react-router-dom'),
  useParams: () => ({ campaignId: '42', locationId: '7' }),
  useNavigate: () => mockNavigate,
}));
const mockNavigate = vi.fn();
vi.mock('../locationService', () => ({
  default: {
    getLocation: vi.fn(),
    getMaps: vi.fn(),
    getLocations: vi.fn(),
    getLocationNpcs: vi.fn(),
    uploadMap: vi.fn(),
    getPins: vi.fn().mockResolvedValue([]),
    createPin: vi.fn(),
    updateLocation: vi.fn(),
    deleteLocation: vi.fn(),
  },
  mapImageUrl: (p) => `http://localhost:8000/${p}`,
}));
vi.mock('../../npcs/npcService', () => ({
  default: {},
  mapNpcImageUrl: () => null,
}));
vi.mock('../../settings/settingsService', () => ({
  default: {
    getEventsForLocation: vi.fn(), getEvents: vi.fn(), getEventLocations: vi.fn(), removeEventLocation: vi.fn(),
  },
}));
vi.mock('../../sessions/sessionService', () => ({
  default: { listSessions: vi.fn() },
}));
vi.mock('@/organizations/organizationService', () => ({
  default: { getLinkedOrganizations: vi.fn(), getOrganizations: vi.fn() },
  mapEmblemUrl: (p) => p,
}));
// The "Shared with" picker has its own tests; here we only check which piece each one is given.
vi.mock('@/shared/components/RevealControl', () => ({
  default: ({ worldId, contentType, contentId, childPieces = [] }) => (
    <div
      data-testid={`reveal-${contentType}-${contentId}`}
      data-world={worldId}
      data-children={childPieces.map(c => `${c.contentType}:${c.contentId}:${c.label}`).join('|')}
    />
  ),
}));

vi.mock('@/shared/components/RevisionHistory', () => ({
  default: ({ contentType, contentId, isGm }) => (
    <div data-testid={`history-${contentType}-${contentId}`} data-gm={String(isGm)} />
  ),
}));

import { useCampaign } from '../../campaigns/CampaignContext';
import locationService from '../locationService';
import settingsService from '../../settings/settingsService';
import sessionService from '../../sessions/sessionService';
import organizationService from '@/organizations/organizationService';
import LocationDetail, { LocationPanel } from './LocationDetail';

const GM_CAMPAIGN = { id: 42, name: 'Test Campaign', userRole: 'gm', created_by: 1 };
const PLAYER_CAMPAIGN = { id: 42, name: 'Test Campaign', userRole: 'player', created_by: 99 };

const BASE_LOCATION = {
  id: 7, world_id: 3, name: 'Olissipo',
  description: 'A great port city.', gm_notes: '',
  location_type: 'City', status: 'Active',
  is_shared: true, revealed_sections: ['details', 'lore', 'environment', 'adventure'],
  parent_location_id: null, is_top_level: false, is_unknown: false,
  weather: '', plant_life: '', animal_life: '', terrain: '', climate: '',
  history: '', rumors: '', government: '', religion: '', economy: '',
  threats: '', available_services: '', points_of_interest: '',
};

const SAMPLE_EVENT = {
  id: 1,
  title: 'Battle of Olissipo',
  description: 'A fierce battle.',
  is_shared: true,
  era_dates: [{ era_id: 1, era_name: 'Age of Kings', abbreviation: 'AK', year: 300, is_shared: true }],
};

const HIDDEN_EVENT = {
  id: 2,
  title: 'Secret Council',
  description: null,
  is_shared: false,
  era_dates: [{ era_id: 1, era_name: 'Age of Kings', abbreviation: 'AK', year: 301, is_shared: true }],
};

const UNDATED_EVENT = {
  id: 3,
  title: 'Lost in Time',
  description: null,
  is_shared: true,
  era_dates: [],
};

function renderDetail() {
  return render(<MemoryRouter><LocationDetail /></MemoryRouter>);
}

beforeEach(() => {
  vi.clearAllMocks();
  locationService.getLocation.mockResolvedValue(BASE_LOCATION);
  locationService.getMaps.mockResolvedValue([]);
  locationService.getLocations.mockResolvedValue([BASE_LOCATION]);
  locationService.getLocationNpcs.mockResolvedValue([]);
  settingsService.getEventsForLocation.mockResolvedValue([]);
  sessionService.listSessions.mockResolvedValue([]);
  organizationService.getLinkedOrganizations.mockResolvedValue([]);
  organizationService.getOrganizations.mockResolvedValue([]);
  settingsService.getEvents.mockResolvedValue([]);
});

describe('LocationDetail — Organizations', () => {
  const ORGS = [
    { id: 1, description: 'Headquarters', is_shared: true, organization: { id: 5, name: 'The Ashen Hand' } },
    { id: 2, description: null, is_shared: false, organization: { id: 6, name: 'The Quiet Ones' } },
  ];

  it('lists the linked ones for the GM; Player View leaves out those shared with no one', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    organizationService.getLinkedOrganizations.mockResolvedValue(ORGS);
    renderDetail();
    expect(await screen.findByRole('link', { name: 'The Ashen Hand' })).toHaveAttribute('href', '/campaigns/42/organizations/5');
    expect(organizationService.getLinkedOrganizations).toHaveBeenCalledWith('42', 'location', '7');
    expect(screen.getByText('Headquarters')).toBeInTheDocument();
    expect(screen.getByText('The Quiet Ones')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unlink The Ashen Hand' })).toBeInTheDocument();
    fireEvent.click(screen.getByTitle('Preview what players see'));
    expect(screen.getByText('The Ashen Hand')).toBeInTheDocument();
    expect(screen.queryByText('The Quiet Ones')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Unlink The Ashen Hand' })).toBeNull();
  });

  it('with none there is no tab, and a failed load does not break the page', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    organizationService.getLinkedOrganizations.mockRejectedValue(new Error('x'));
    renderDetail();
    await screen.findByRole('heading', { name: 'Olissipo' });
    expect(screen.queryByTestId('tab-organizations')).toBeNull();
  });
});

describe('LocationDetail — Timeline Events (GM view)', () => {
  beforeEach(() => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
  });

  it('shows "No timeline events linked" when none exist', async () => {
    renderDetail();
    await waitFor(() => expect(screen.getByText('No timeline events linked to this location.')).toBeTruthy());
  });

  it('shows event title when an event is linked', async () => {
    settingsService.getEventsForLocation.mockResolvedValue([SAMPLE_EVENT]);
    renderDetail();
    await waitFor(() => expect(screen.getByText('Battle of Olissipo')).toBeTruthy());
  });

  it('shows era date abbreviation and year for a dated event', async () => {
    settingsService.getEventsForLocation.mockResolvedValue([SAMPLE_EVENT]);
    renderDetail();
    await waitFor(() => expect(screen.getByText(/300 AK/)).toBeTruthy());
  });

  it('shows "Unknown date" italic for an undated event', async () => {
    settingsService.getEventsForLocation.mockResolvedValue([UNDATED_EVENT]);
    renderDetail();
    await waitFor(() => expect(screen.getByText('Unknown date')).toBeTruthy());
  });

  it('shows Not shared badge for events shared with no one', async () => {
    settingsService.getEventsForLocation.mockResolvedValue([HIDDEN_EVENT]);
    renderDetail();
    await waitFor(() => expect(screen.getByText('Secret Council')).toBeTruthy());
    expect(screen.getByText('Not shared')).toBeTruthy();
  });

  it('unlinks an event through its own location link', async () => {
    settingsService.getEventsForLocation.mockResolvedValueOnce([SAMPLE_EVENT]).mockResolvedValue([]);
    settingsService.getEventLocations.mockResolvedValue([{ id: 8, location_id: 99 }, { id: 9, location_id: 7 }]);
    renderDetail();
    fireEvent.click(await screen.findByRole('button', { name: 'Unlink Battle of Olissipo' }));
    await waitFor(() => expect(screen.queryByText('Battle of Olissipo')).toBeNull());
    expect(settingsService.removeEventLocation).toHaveBeenCalledWith('42', 1, 9);
  });

  it('fetches events using the correct campaignId and locationId', async () => {
    renderDetail();
    await waitFor(() => expect(settingsService.getEventsForLocation).toHaveBeenCalledWith('42', '7'));
  });
});

describe('LocationDetail — Timeline Events (player preview mode)', () => {
  // playerView is a toggle in the header. When active, only visible content is shown
  // and the read-only player layout is used. Click the toggle to enter player preview.
  beforeEach(() => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
  });

  async function enterPlayerView() {
    await waitFor(() => expect(screen.getByTitle('Preview what players see')).toBeTruthy());
    fireEvent.click(screen.getByTitle('Preview what players see'));
  }

  it('hides the Timeline Events card when no events exist in player preview', async () => {
    renderDetail();
    await enterPlayerView();
    await waitFor(() => expect(screen.getByText(/Previewing as player/i)).toBeTruthy());
    expect(screen.queryByText('Timeline Events')).toBeNull();
  });

  it('shows event title in player preview when visible events exist', async () => {
    settingsService.getEventsForLocation.mockResolvedValue([SAMPLE_EVENT]);
    renderDetail();
    await enterPlayerView();
    await waitFor(() => expect(screen.getByText('Battle of Olissipo')).toBeTruthy());
  });

  it('shows "Unknown date" in player preview for undated visible events', async () => {
    settingsService.getEventsForLocation.mockResolvedValue([UNDATED_EVENT]);
    renderDetail();
    await enterPlayerView();
    await waitFor(() => expect(screen.getByText('Lost in Time')).toBeTruthy());
    expect(screen.getAllByText('Unknown date').length).toBeGreaterThan(0);
  });
});

describe('LocationDetail — Sessions card (GM view)', () => {
  beforeEach(() => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
  });

  it('shows "No session notes linked" when no sessions', async () => {
    renderDetail();
    await waitFor(() => expect(screen.getByText('No session notes linked to this location.')).toBeTruthy());
  });

  it('shows session title when a session is linked', async () => {
    sessionService.listSessions.mockResolvedValue([
      { id: 10, session_number: 18, title: 'Orc Princeling', is_shared: true, real_world_date: '2024-01-21' },
    ]);
    renderDetail();
    await waitFor(() => expect(screen.getByText(/Orc Princeling/)).toBeTruthy());
  });

  it('shows a Not shared badge on a session shared with no one', async () => {
    sessionService.listSessions.mockResolvedValue([
      { id: 11, session_number: null, title: 'Hidden Session', is_shared: false, real_world_date: null },
    ]);
    renderDetail();
    await waitFor(() => expect(screen.getByText('Hidden Session')).toBeTruthy());
    expect(within(screen.getByText('Hidden Session').closest('div')).getByText('Not shared')).toBeTruthy();
  });

  it('fetches sessions using correct campaignId and location_id param', async () => {
    renderDetail();
    await waitFor(() => expect(sessionService.listSessions).toHaveBeenCalledWith('42', { location_id: '7' }));
  });
});

describe('LocationDetail — Sessions card (player preview)', () => {
  beforeEach(() => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
  });

  async function enterPlayerView() {
    await waitFor(() => expect(screen.getByTitle('Preview what players see')).toBeTruthy());
    fireEvent.click(screen.getByTitle('Preview what players see'));
  }

  it('hides Sessions card in player preview when no sessions', async () => {
    renderDetail();
    await enterPlayerView();
    await waitFor(() => expect(screen.getByText(/Previewing as player/i)).toBeTruthy());
    expect(screen.queryByText('Sessions')).toBeNull();
  });

  it('shows Sessions card in player preview when sessions exist', async () => {
    sessionService.listSessions.mockResolvedValue([
      { id: 10, session_number: null, title: 'The Arrival', is_shared: true, real_world_date: null },
    ]);
    renderDetail();
    await enterPlayerView();
    await waitFor(() => expect(screen.getByText('The Arrival')).toBeTruthy());
  });
});

describe('LocationDetail — maps for a real player vs the GM (T3)', () => {
  const MAP = { id: 30, location_id: 7, name: 'Harbour', image_path: 'uploads/maps/42/7/h.png', is_shared: false };

  it("a real player sees 'No visible maps.' — never the GM's upload prompt", async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    renderDetail();
    expect(await screen.findByText('No visible maps.')).toBeInTheDocument();
    expect(screen.queryByText(/Upload one to get started/)).toBeNull();
  });

  it('a real player gets no GM chrome (preview button, banner, Visible/Hidden badge, upload)', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    renderDetail();
    await screen.findByText('No visible maps.');
    expect(screen.queryByTitle('Preview what players see')).toBeNull();
    expect(screen.queryByText(/Previewing as player/)).toBeNull();
    expect(screen.queryByText('Upload Map')).toBeNull();
    expect(screen.queryByText('Visible')).toBeNull();
  });

  it('the GM sees a persistent "Not shared" badge on an unshared map', async () => {
    locationService.getMaps.mockResolvedValue([MAP]);
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    expect(await screen.findByTestId('map-hidden-badge-30')).toHaveTextContent('Not shared');
  });

  it('no badge once the map is shared', async () => {
    locationService.getMaps.mockResolvedValue([{ ...MAP, is_shared: true }]);
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    await screen.findAllByAltText('Harbour');
    expect(screen.queryByTestId('map-hidden-badge-30')).toBeNull();
  });

  it("the GM's empty Maps tab still invites an upload", async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    expect(await screen.findByText('No maps yet. Upload one to get started.')).toBeInTheDocument();
  });
});

describe('LocationDetail — upload failures stay in the Upload dialog (T4 banner bug)', () => {
  const NEW_MAP = { id: 40, location_id: 7, name: 'Docks', image_path: 'uploads/maps/42/7/d.png', is_shared: false };

  beforeEach(() => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    URL.createObjectURL = vi.fn(() => 'blob:preview');
  });

  async function openAndFill() {
    renderDetail();
    fireEvent.click(await screen.findByRole('button', { name: /upload map/i }));
    fireEvent.change(screen.getByPlaceholderText(/City Overview/), { target: { value: 'Docks' } });
    const file = new File(['x'], 'docks.png', { type: 'image/png' });
    fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [file] } });
  }
  const submit = () => fireEvent.click(screen.getByRole('button', { name: /^upload$/i }));

  it('a failed upload shows its message inside the dialog, not as the page banner', async () => {
    locationService.uploadMap.mockRejectedValue({ response: { data: { detail: 'File too large' } } });
    await openAndFill();
    submit();
    expect(await screen.findByTestId('upload-failure')).toHaveTextContent('File too large');
    // the Upload button stays usable so the GM can simply retry
    expect(screen.getByRole('button', { name: /^upload$/i })).not.toBeDisabled();
  });

  it('a retry that succeeds clears the failure and leaves no banner behind', async () => {
    locationService.uploadMap
      .mockRejectedValueOnce({ response: { data: { detail: 'Network hiccup' } } })
      .mockResolvedValueOnce(NEW_MAP);
    await openAndFill();
    submit();
    await screen.findByTestId('upload-failure');
    submit();
    await waitFor(() => expect(locationService.uploadMap).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByTestId('upload-failure')).toBeNull());
    expect(screen.queryByText('Network hiccup')).toBeNull();
    expect(screen.queryByText('Upload failed')).toBeNull();
  });

  it('closing and reopening the dialog starts clean', async () => {
    locationService.uploadMap.mockRejectedValue({ response: { data: { detail: 'Nope' } } });
    await openAndFill();
    submit();
    await screen.findByTestId('upload-failure');
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    fireEvent.click(await screen.findByRole('button', { name: /upload map/i }));
    expect(screen.queryByTestId('upload-failure')).toBeNull();
  });
});

describe('LocationDetail — sharing by grants (World vs campaign T3)', () => {
  const MAP = { id: 30, location_id: 7, name: 'Harbour', image_path: 'uploads/maps/42/7/h.png', is_shared: true };
  const PIN = { id: 50, map_id: 30, x_percent: 10, y_percent: 10, label: 'Old Mill', description: 'Haunted',
    linked_location_id: null, is_shared: false, revealed_sections: ['description'] };

  it("the GM's Sharing tab holds the location's picker, on the location's own world", async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    const picker = await screen.findByTestId('reveal-location-7');
    expect(picker).toHaveAttribute('data-world', '3');
    expect(screen.getByRole('button', { name: 'Sharing' })).toBeInTheDocument();
    expect(screen.getByTestId('location-shared')).toHaveTextContent('Shared');
  });

  it('a real player gets no Sharing tab, no pickers and no shared badge', async () => {
    locationService.getMaps.mockResolvedValue([{ ...MAP, is_shared: null }]);
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    renderDetail();
    await screen.findAllByAltText('Harbour');
    expect(screen.queryByRole('button', { name: 'Sharing' })).toBeNull();
    expect(screen.queryByTestId('reveal-location-7')).toBeNull();
    expect(screen.queryByTestId('share-map-30')).toBeNull();
    expect(screen.queryByTestId('location-shared')).toBeNull();
  });

  it("the location's maps are chips on its own Sharing picker, with no separate map dialog", async () => {
    locationService.getMaps.mockResolvedValue([MAP]);
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    await screen.findAllByAltText('Harbour');
    expect(screen.getByTestId('reveal-location-7')).toHaveAttribute('data-children', 'map:30:Map: Harbour');
    expect(screen.queryByTestId('share-map-30')).toBeNull();
    expect(screen.queryByTestId('reveal-map-30')).toBeNull();
  });

  it("editing a pin shows the pin's picker; a new pin says it starts unshared", async () => {
    locationService.getMaps.mockResolvedValue([MAP]);
    locationService.getPins.mockResolvedValue([PIN]);
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    fireEvent.click((await screen.findAllByText('Old Mill'))[0]);
    fireEvent.click(await screen.findByRole('button', { name: /edit/i }));
    expect(await screen.findByTestId('reveal-pin-50')).toHaveAttribute('data-world', '3');
    expect(screen.queryByLabelText('Visible to players')).toBeNull();
  });

  it("the GM's player preview hides unshared pins and maps", async () => {
    locationService.getMaps.mockResolvedValue([MAP, { ...MAP, id: 31, name: 'Sewers', is_shared: false }]);
    locationService.getPins.mockResolvedValue([PIN, { ...PIN, id: 51, label: 'Dock', is_shared: true }]);
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    await screen.findAllByText('Old Mill');
    fireEvent.click(screen.getByTitle('Preview what players see'));
    await waitFor(() => expect(screen.queryByText('Old Mill')).toBeNull());
    expect(screen.getAllByText('Dock').length).toBeGreaterThan(0);
    expect(screen.queryByAltText('Sewers')).toBeNull();
  });

  it('a real player sees only the info cards of the sections shared with them', async () => {
    locationService.getLocation.mockResolvedValue({
      ...BASE_LOCATION, is_shared: null, revealed_sections: ['lore'],
      description: null, location_type: null, status: null, history: 'Founded by pirates',
    });
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    renderDetail();
    expect(await screen.findByText('Founded by pirates')).toBeInTheDocument();
    expect(screen.getByText('Lore & Culture')).toBeInTheDocument();
    expect(screen.queryByText('Details')).toBeNull();
  });
});

describe("LocationDetail — the top-level location has no page of its own (it is the Locations page)", () => {
  it("opening the top-level location's address goes to the Locations page", async () => {
    locationService.getLocation.mockResolvedValue({ ...BASE_LOCATION, is_top_level: true });
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/campaigns/42/locations', { replace: true }));
  });

  it('any other location keeps its page', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    await screen.findByText(BASE_LOCATION.name);
    expect(mockNavigate).not.toHaveBeenCalledWith('/campaigns/42/locations', { replace: true });
  });

  it('embedded, the top-level location renders with no back button and no Player View toggle of its own', async () => {
    locationService.getLocation.mockResolvedValue({ ...BASE_LOCATION, is_top_level: true });
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    render(<MemoryRouter><LocationPanel locationId={7} embedded /></MemoryRouter>);
    expect(await screen.findByTestId('top-level-location')).toBeInTheDocument();
    expect(screen.queryByTestId('layout')).toBeNull();
    expect(screen.queryByRole('button', { name: /Locations/ })).toBeNull();
    expect(screen.queryByTitle('Preview what players see')).toBeNull();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sharing' })).toBeInTheDocument();
  });

  it("embedded, the host's Player View hides the GM-only Sharing tab", async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    render(<MemoryRouter><LocationPanel locationId={7} embedded playerView /></MemoryRouter>);
    await screen.findByTestId('top-level-location');
    expect(screen.queryByRole('button', { name: 'Sharing' })).toBeNull();
  });
});


describe('LocationDetail — a player edits a location they may edit (player legends T3)', () => {
  // Made from their sheet: they see Details + Lore, and may change the name and those sections' fields.
  const MINE = {
    ...BASE_LOCATION, is_shared: null, revealed_sections: ['details', 'lore'], weather: null,
    can_edit: true, can_delete: true,
    editable_fields: ['description', 'economy', 'government', 'history', 'location_type', 'name', 'religion',
      'rumors', 'status'],
  };

  beforeEach(() => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    locationService.getLocation.mockResolvedValue(MINE);
    locationService.getLocations.mockResolvedValue([MINE]);
  });

  it('shows no Edit, Delete or History without edit rights', async () => {
    locationService.getLocation.mockResolvedValue({ ...MINE, can_edit: false, can_delete: false, editable_fields: [] });
    renderDetail();
    await screen.findByText('Olissipo');
    expect(screen.queryByTestId('location-edit-toggle')).toBeNull();
    expect(screen.queryByTestId('location-delete')).toBeNull();
    expect(screen.queryByTestId('history-tab')).toBeNull();
  });

  it('Edit opens only the cards of what they may change — never GM notes, the tree or another section', async () => {
    renderDetail();
    fireEvent.click(await screen.findByTestId('location-edit-toggle'));
    expect(screen.getByText('Lore & Culture')).toBeInTheDocument();
    expect(screen.getByDisplayValue('A great port city.')).toBeInTheDocument();
    expect(screen.queryByText('GM Notes')).toBeNull();
    expect(screen.queryByText('Environment')).toBeNull();
    expect(screen.queryByText('Adventure')).toBeNull();
    expect(screen.queryByText('Top Level')).toBeNull();
    expect(screen.getByTestId('history-location-7')).toHaveAttribute('data-gm', 'false');
  });

  it('a save sends only their editable fields', async () => {
    locationService.updateLocation.mockResolvedValue({ ...MINE, history: 'Founded by elves' });
    renderDetail();
    fireEvent.click(await screen.findByTestId('location-edit-toggle'));
    fireEvent.change(screen.getByPlaceholderText("The location's backstory and lore…"),
      { target: { value: 'Founded by elves' } });
    fireEvent.click(screen.getAllByRole('button', { name: /save/i })[1]);
    await waitFor(() => expect(locationService.updateLocation).toHaveBeenCalled());
    const payload = locationService.updateLocation.mock.calls[0][2];
    expect(Object.keys(payload).sort()).toEqual([...MINE.editable_fields].sort());
    expect(payload.history).toBe('Founded by elves');
  });

  it('its creator deletes it and goes back to the Locations page', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    locationService.deleteLocation.mockResolvedValue();
    renderDetail();
    fireEvent.click(await screen.findByTestId('location-delete'));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/campaigns/42/locations'));
    expect(locationService.deleteLocation).toHaveBeenCalledWith('42', '7');
  });

  it('the GM gets the History tab and no player Delete button', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    locationService.getLocation.mockResolvedValue({ ...BASE_LOCATION, can_edit: true, can_delete: true });
    renderDetail();
    expect(await screen.findByTestId('history-location-7')).toHaveAttribute('data-gm', 'true');
    expect(screen.queryByTestId('location-delete')).toBeNull();
    expect(screen.queryByTestId('location-edit-toggle')).toBeNull();
  });
});

describe('LocationDetail — Hierarchy: choosing a parent unticks Unknown (QA 2026-12-15)', () => {
  // The bug: picking a parent cleared only Top Level, so the save sent parent + is_unknown:true and the backend (an
  // Unknown location has no parent) silently dropped the parent.
  it('a parent picked for an Unknown location is saved, and Unknown goes off', async () => {
    const UNKNOWN = { ...BASE_LOCATION, is_unknown: true };
    const PORT = { ...BASE_LOCATION, id: 8, name: 'Lusitania', is_unknown: false };
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    locationService.getLocation.mockResolvedValue(UNKNOWN);
    locationService.getLocations.mockResolvedValue([UNKNOWN, PORT]);
    locationService.updateLocation.mockResolvedValue({ ...UNKNOWN, is_unknown: false, parent_location_id: 8 });
    renderDetail();
    const unknownBox = await screen.findByLabelText('Mark as Unknown Location');
    expect(unknownBox).toBeChecked();
    const select = screen.getByDisplayValue('— No parent —');
    await screen.findByRole('option', { name: 'Lusitania' });
    fireEvent.change(select, { target: { value: '8' } });
    expect(unknownBox).not.toBeChecked();
    fireEvent.click(screen.getAllByRole('button', { name: /save/i })[0]); // the GM's save sends the whole form
    await waitFor(() => expect(locationService.updateLocation).toHaveBeenCalled());
    const payload = locationService.updateLocation.mock.calls[0][2];
    expect(payload.parent_location_id).toBe(8);
    expect(payload.is_unknown).toBe(false);
  });
});

describe('LocationDetail — one short tab per topic, not one long Info page (Robert, 2026-12-15)', () => {
  const triggers = (container) => [...container.querySelectorAll('button[data-value]')].map(b => b.dataset.value);
  const FULL = {
    ...BASE_LOCATION, history: 'Old', weather: 'Rain', threats: 'Pirates',
  };

  it('the GM gets every topic tab, Hierarchy included, and the page opens on the maps', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    const { container } = renderDetail();
    await screen.findByText('Olissipo');
    expect(triggers(container)).toEqual(['maps', 'details', 'lore', 'environment', 'adventure', 'hierarchy', 'npcs', 'organizations',
      'timeline', 'sessions', 'sharing', 'history']);
    expect(screen.getByTestId('tabs')).toHaveAttribute('data-active', 'maps');
    expect(screen.queryByText('Info')).toBeNull();
  });

  it('a player gets only the tabs with something shared in them — never Hierarchy', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    locationService.getLocation.mockResolvedValue({ ...FULL, is_shared: null, revealed_sections: ['details', 'lore'] });
    const { container } = renderDetail();
    await screen.findByText('Olissipo');
    expect(triggers(container)).toEqual(['maps', 'details', 'lore']);
  });

  it('a shared section with nothing written in it gets no tab', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    locationService.getLocation.mockResolvedValue({ ...BASE_LOCATION, is_shared: null });
    const { container } = renderDetail();
    await screen.findByText('Olissipo');
    expect(triggers(container)).toEqual(['maps', 'details']);
  });

  it('a player who may edit gets the tabs of what they may change while editing, even when empty', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    locationService.getLocation.mockResolvedValue({
      ...BASE_LOCATION, is_shared: null, revealed_sections: ['details', 'lore'], can_edit: true,
      editable_fields: ['name', 'description', 'history', 'rumors'],
    });
    const { container } = renderDetail();
    fireEvent.click(await screen.findByTestId('location-edit-toggle'));
    expect(triggers(container)).toEqual(['maps', 'details', 'lore', 'history']);
  });

  it('Player View leaves out a topic shared with no one (Robert, 2026-12-28)', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    locationService.getLocation.mockResolvedValue({
      ...FULL, is_shared: true, shared_sections: ['details'],
      section_fields: { details: ['location_type', 'status', 'description'], lore: ['history'], environment: ['weather'], adventure: ['threats'] },
    });
    const { container } = renderDetail();
    await screen.findByTitle('Preview what players see');
    fireEvent.click(screen.getByTitle('Preview what players see'));
    expect(triggers(container)).toEqual(['maps', 'details']);
  });

  it("switching on Player View while on Hierarchy falls back to the maps", async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    const { container } = renderDetail();
    await screen.findByText('Olissipo');
    fireEvent.click(container.querySelector('button[data-value="hierarchy"]'));
    expect(screen.getByTestId('tabs')).toHaveAttribute('data-active', 'hierarchy');
    fireEvent.click(screen.getByTitle('Preview what players see'));
    expect(screen.getByTestId('tabs')).toHaveAttribute('data-active', 'maps');
    expect(container.querySelector('button[data-value="hierarchy"]')).toBeNull();
  });
});

describe('LocationDetail — a new map is named after its location, not its file (Robert, 2026-12-15)', () => {
  it('the name starts as the location name and choosing a file does not replace it', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    locationService.uploadMap.mockResolvedValue({ id: 40, location_id: 7, name: 'Olissipo', image_path: 'x.png', is_shared: false });
    renderDetail();
    fireEvent.click(await screen.findByRole('button', { name: /upload map/i }));
    const nameBox = screen.getByPlaceholderText(/City Overview/);
    expect(nameBox).toHaveValue('Olissipo');
    fireEvent.change(document.querySelector('input[type="file"]'),
      { target: { files: [new File(['x'], '9_1_22.png', { type: 'image/png' })] } });
    expect(nameBox).toHaveValue('Olissipo');
    fireEvent.click(screen.getByRole('button', { name: /^upload$/i }));
    await waitFor(() => expect(locationService.uploadMap).toHaveBeenCalled());
    expect(locationService.uploadMap.mock.calls[0][2]).toBe('Olissipo');
  });

  it('the GM can still type a different name', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    fireEvent.click(await screen.findByRole('button', { name: /upload map/i }));
    fireEvent.change(screen.getByPlaceholderText(/City Overview/), { target: { value: 'Harbour District' } });
    expect(screen.getByPlaceholderText(/City Overview/)).toHaveValue('Harbour District');
  });
});

describe('LocationDetail — map zoom goes past 100% (Robert, 2026-12-17)', () => {
  const MAP = { id: 30, location_id: 7, name: 'Harbour', image_path: 'uploads/maps/42/7/h.png', is_shared: true };

  it('zooming in widens the map past its container and it may not shrink back', async () => {
    locationService.getMaps.mockResolvedValue([MAP]);
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    const canvas = await screen.findByTestId('map-canvas');
    fireEvent.click(screen.getByTitle('Zoom in'));
    fireEvent.click(screen.getByTitle('Zoom in'));
    expect(screen.getByTitle('Reset zoom')).toHaveTextContent('150%');
    expect(canvas.style.width).toBe('150%');
    // jsdom has no layout: the class is the guard. Without shrink-0 the flex parent squeezed
    // every zoom above 100% back to 100% (the bug).
    expect(canvas).toHaveClass('shrink-0');
  });
});

describe('LocationDetail — Explore Map + drag to pan (Robert, 2026-12-17)', () => {
  const MAP = { id: 30, location_id: 7, name: 'Harbour', image_path: 'uploads/maps/42/7/h.png', is_shared: true };

  beforeEach(() => {
    locationService.getMaps.mockResolvedValue([MAP]);
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
  });

  it('Explore Map hides the map list; Exit Explore and Esc bring it back', async () => {
    renderDetail();
    await screen.findByTestId('map-canvas');
    const strip = screen.getByRole('button', { name: /upload map/i }).parentElement;
    expect(strip).not.toHaveClass('hidden');
    fireEvent.click(screen.getByRole('button', { name: /explore map/i }));
    expect(strip).toHaveClass('hidden');
    fireEvent.click(screen.getByRole('button', { name: /exit explore/i }));
    expect(strip).not.toHaveClass('hidden');
    fireEvent.click(screen.getByRole('button', { name: /explore map/i }));
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(strip).not.toHaveClass('hidden'));
  });

  it('the viewport shows a hand cursor, and a crosshair while placing a pin', async () => {
    renderDetail();
    const viewport = await screen.findByTestId('map-viewport');
    expect(viewport).toHaveClass('cursor-grab');
    fireEvent.click(screen.getByRole('button', { name: /add pin/i }));
    expect(viewport).toHaveClass('cursor-crosshair');
  });

  it('a drag does not drop a pin; a plain click still does', async () => {
    renderDetail();
    const canvas = await screen.findByTestId('map-canvas');
    fireEvent.click(screen.getByRole('button', { name: /add pin/i }));

    fireEvent.pointerDown(canvas, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { buttons: 1, clientX: 160, clientY: 130 });
    fireEvent.pointerUp(window, { clientX: 160, clientY: 130 });
    fireEvent.click(canvas, { clientX: 160, clientY: 130 });
    expect(screen.queryByText(/^Add Pin$/, { selector: 'h2' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.pointerDown(canvas, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(window, { clientX: 100, clientY: 100 });
    fireEvent.click(canvas, { clientX: 100, clientY: 100 });
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('a drag released off the map does not swallow the next click', async () => {
    renderDetail();
    const canvas = await screen.findByTestId('map-canvas');
    fireEvent.click(screen.getByRole('button', { name: /add pin/i }));
    fireEvent.pointerDown(canvas, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { buttons: 1, clientX: 900, clientY: 100 });
    fireEvent.pointerUp(window, { clientX: 900, clientY: 100 }); // no click lands on the map
    fireEvent.pointerDown(canvas, { button: 0, clientX: 50, clientY: 50 });
    fireEvent.pointerUp(window, { clientX: 50, clientY: 50 });
    fireEvent.click(canvas, { clientX: 50, clientY: 50 });
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});

describe('LocationDetail — the map on a phone and on touch (responsive T10)', () => {
  const MAP = { id: 30, location_id: 7, name: 'Harbour', image_path: 'uploads/maps/42/7/h.png', is_shared: true };
  const pin = (id, x, label) => ({ id, map_id: 30, x_percent: x, y_percent: 50, label, description: '',
    linked_location_id: null, is_shared: true, revealed_sections: [] });

  beforeEach(() => {
    locationService.getMaps.mockResolvedValue([MAP]);
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
  });

  it('on a phone the thumbnails are a row above a full-width map; md puts them beside it', async () => {
    renderDetail();
    await screen.findByTestId('map-canvas');
    const layout = screen.getByTestId('maps-layout');
    expect(layout).toHaveClass('flex-col', 'md:flex-row');
    const strip = screen.getByTestId('map-strip');
    // The fixed-width column squeezed the map to ~100px on a phone (Robert's phone check)
    expect(strip).toHaveClass('flex-row', 'overflow-x-auto', 'md:flex-col', 'md:w-48');
    expect(strip).not.toHaveClass('w-48');
    expect(layout.className).not.toMatch(/(^|\s)h-\[calc\(100vh/);
  });

  it('the browser leaves gestures on the map to the map (no page pinch-zoom, no native scroll)', async () => {
    renderDetail();
    expect(await screen.findByTestId('map-viewport')).toHaveClass('touch-none');
  });

  it('a two-finger pinch zooms the map, and never drops a pin', async () => {
    renderDetail();
    const canvas = await screen.findByTestId('map-canvas');
    fireEvent.click(screen.getByRole('button', { name: /add pin/i }));
    const touch = { button: 0, buttons: 1, pointerType: 'touch' };
    fireEvent.pointerDown(canvas, { ...touch, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerDown(canvas, { ...touch, pointerId: 2, clientX: 200, clientY: 100 });
    fireEvent.pointerMove(window, { ...touch, pointerId: 2, clientX: 300, clientY: 100 }); // fingers 2× apart
    await waitFor(() => expect(screen.getByTitle('Reset zoom')).toHaveTextContent('200%'));
    expect(canvas.style.width).toBe('200%');
    fireEvent.pointerUp(window, { ...touch, pointerId: 2, clientX: 300, clientY: 100 });
    fireEvent.pointerUp(window, { ...touch, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.click(canvas, { clientX: 100, clientY: 100 });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a pinch stops at the largest zoom', async () => {
    renderDetail();
    const canvas = await screen.findByTestId('map-canvas');
    const touch = { button: 0, buttons: 1, pointerType: 'touch' };
    fireEvent.pointerDown(canvas, { ...touch, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerDown(canvas, { ...touch, pointerId: 2, clientX: 110, clientY: 100 });
    fireEvent.pointerMove(window, { ...touch, pointerId: 2, clientX: 900, clientY: 100 });
    await waitFor(() => expect(screen.getByTitle('Reset zoom')).toHaveTextContent('400%'));
    fireEvent.pointerUp(window, { ...touch, pointerId: 2 });
    fireEvent.pointerUp(window, { ...touch, pointerId: 1 });
  });

  it('a one-finger tap places a pin, and a one-finger drag does not', async () => {
    renderDetail();
    const canvas = await screen.findByTestId('map-canvas');
    fireEvent.click(screen.getByRole('button', { name: /add pin/i }));
    const touch = { button: 0, buttons: 1, pointerType: 'touch', pointerId: 7 };
    fireEvent.pointerDown(canvas, { ...touch, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { ...touch, clientX: 140, clientY: 160 });
    fireEvent.pointerUp(window, { ...touch, buttons: 0, clientX: 140, clientY: 160 });
    fireEvent.click(canvas, { clientX: 140, clientY: 160 });
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.pointerDown(canvas, { ...touch, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(window, { ...touch, buttons: 0, clientX: 101, clientY: 100 });
    fireEvent.click(canvas, { clientX: 101, clientY: 100 });
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it("a pin's popup opens toward the middle of the map, so an edge pin's popup stays on screen", async () => {
    locationService.getPins.mockResolvedValue([pin(1, 5, 'West Gate'), pin(2, 50, 'Square'), pin(3, 95, 'East Gate')]);
    renderDetail();
    const canvas = await screen.findByTestId('map-canvas');
    await within(canvas).findByText('West Gate');
    for (const [id, label, cls] of [[1, 'West Gate', 'left-0'], [2, 'Square', '-translate-x-1/2'], [3, 'East Gate', 'right-0']]) {
      fireEvent.click(within(canvas).getByText(label));
      expect(screen.getByTestId(`pin-popup-${id}`)).toHaveClass(cls);
    }
  });
});

describe('LocationDetail — a map opens filling a phone screen (Robert, 2026-12-22: "on a phone that would be tiny")', () => {
  const MAP = { id: 30, location_id: 7, name: 'Harbour', image_path: 'uploads/maps/42/7/h.png', is_shared: true };
  const realMatchMedia = window.matchMedia;

  // A 300×100 map in a 324×424 box (300×400 inside its 12px padding): fit-to-width is 300×100,
  // filling the height needs 4× (400 / 100).
  const layOut = (viewport, img) => {
    Object.defineProperty(viewport, 'clientWidth', { configurable: true, value: 324 });
    Object.defineProperty(viewport, 'clientHeight', { configurable: true, value: 424 });
    Object.defineProperty(img, 'naturalWidth', { configurable: true, value: 1200 });
    Object.defineProperty(img, 'naturalHeight', { configurable: true, value: 400 });
  };
  const setPhone = (phone) => { window.matchMedia = vi.fn().mockReturnValue({ matches: phone }); };

  beforeEach(() => {
    locationService.getMaps.mockResolvedValue([MAP]);
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
  });
  afterEach(() => { window.matchMedia = realMatchMedia; });

  it('on a phone a wide map opens filling the box height, and Reset returns there', async () => {
    setPhone(true);
    renderDetail();
    const viewport = await screen.findByTestId('map-viewport');
    const img = within(screen.getByTestId('map-canvas')).getByAltText('Harbour');
    layOut(viewport, img);
    fireEvent.load(img);
    await waitFor(() => expect(screen.getByTitle('Reset zoom')).toHaveTextContent('400%'));
    fireEvent.click(screen.getByTitle('Zoom out'));
    expect(screen.getByTitle('Reset zoom')).toHaveTextContent('375%');
    fireEvent.click(screen.getByTitle('Reset zoom'));
    await waitFor(() => expect(screen.getByTitle('Reset zoom')).toHaveTextContent('400%'));
  });

  it('on a wider screen the map still opens at 100%', async () => {
    setPhone(false);
    renderDetail();
    const viewport = await screen.findByTestId('map-viewport');
    const img = within(screen.getByTestId('map-canvas')).getByAltText('Harbour');
    layOut(viewport, img);
    fireEvent.load(img);
    expect(screen.getByTitle('Reset zoom')).toHaveTextContent('100%');
  });
});

it('the map viewport is a marked sideways-scroll box, so the responsive sweep accepts a zoomed map panning inside it', async () => {
  locationService.getMaps.mockResolvedValue([{ id: 30, location_id: 7, name: 'Harbour', image_path: 'uploads/maps/42/7/h.png', is_shared: true }]);
  useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
  renderDetail();
  expect(await screen.findByTestId('map-viewport')).toHaveAttribute('data-scroll-x');
});
