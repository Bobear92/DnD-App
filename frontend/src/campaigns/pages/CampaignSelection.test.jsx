import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

vi.mock('react-router-dom', async () => ({
  ...await vi.importActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));
vi.mock('../campaignService', () => ({
  default: {
    createCampaign: vi.fn(),
    getMyInvites: vi.fn(), acceptInvite: vi.fn(), declineInvite: vi.fn(),
  },
}));
vi.mock('../worldService', () => ({
  default: { getWorlds: vi.fn(), createWorld: vi.fn(), getDeletePreview: vi.fn(), deleteWorld: vi.fn() },
}));
vi.mock('../../auth/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('../CampaignContext', () => ({ useCampaign: vi.fn() }));

const mockNavigate = vi.fn();
const mockEnterCampaign = vi.fn();
const mockLogout = vi.fn();

import { useAuth } from '../../auth/AuthContext';
import { useCampaign } from '../CampaignContext';
import campaignService from '../campaignService';
import worldService from '../worldService';
import CampaignSelection from './CampaignSelection';

const USER = { id: 1, username: 'testgm', is_admin: false };

// World 10 is the user's own (two campaigns); world 20 belongs to someone else, where the user plays in one campaign.
const WORLDS = [
  {
    id: 10, name: 'Yaara', description: 'A whole planet', created_by: 1,
    campaigns: [
      { id: 1, name: 'Lost Mines', description: 'A classic adventure', created_by: 1, world_id: 10 },
      { id: 4, name: 'Northern Reaches', description: null, created_by: 1, world_id: 10, status: 'ended' },
    ],
  },
  {
    id: 20, name: 'Barovia', description: null, created_by: 99,
    campaigns: [{ id: 2, name: 'Curse of Strahd', description: 'Gothic horror', created_by: 99, world_id: 20 }],
  },
];

function renderPage() {
  return render(<MemoryRouter><CampaignSelection /></MemoryRouter>);
}

beforeEach(() => {
  vi.clearAllMocks();
  useAuth.mockReturnValue({ user: USER, logout: mockLogout });
  useCampaign.mockReturnValue({ enterCampaign: mockEnterCampaign });
  campaignService.getMyInvites.mockResolvedValue({ success: true, data: [] });
});

describe('CampaignSelection — loading and errors', () => {
  it('shows loading text while worlds are fetching', () => {
    worldService.getWorlds.mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(screen.getByText(/Loading your worlds/i)).toBeTruthy();
  });

  it('shows the error when the fetch fails', async () => {
    worldService.getWorlds.mockResolvedValue({ success: false, error: 'Network error' });
    renderPage();
    expect(await screen.findByText('Network error')).toBeTruthy();
  });

  it('shows the empty state when the user has no worlds', async () => {
    worldService.getWorlds.mockResolvedValue({ success: true, data: [] });
    renderPage();
    expect(await screen.findByText('No Worlds Yet')).toBeTruthy();
  });
});

describe('CampaignSelection — worlds and their campaigns', () => {
  beforeEach(() => {
    worldService.getWorlds.mockResolvedValue({ success: true, data: WORLDS });
  });

  it('calls getWorlds once on mount', async () => {
    renderPage();
    await screen.findByText('Yaara');
    expect(worldService.getWorlds).toHaveBeenCalledTimes(1);
  });

  it('groups each campaign under its world', async () => {
    renderPage();
    const yaara = await screen.findByRole('region', { name: 'Yaara' });
    expect(within(yaara).getByText('Lost Mines')).toBeTruthy();
    expect(within(yaara).getByText('Northern Reaches')).toBeTruthy();
    const barovia = screen.getByRole('region', { name: 'Barovia' });
    expect(within(barovia).getByText('Curse of Strahd')).toBeTruthy();
  });

  it('marks an ended campaign (T2: ended campaigns stay listed, read-only)', async () => {
    renderPage();
    const yaara = await screen.findByRole('region', { name: 'Yaara' });
    expect(within(yaara).getAllByText('Ended')).toHaveLength(1);
  });

  it('offers Add Campaign only on worlds the user runs', async () => {
    renderPage();
    const yaara = await screen.findByRole('region', { name: 'Yaara' });
    expect(within(yaara).getByRole('button', { name: /add campaign/i })).toBeTruthy();
    const barovia = screen.getByRole('region', { name: 'Barovia' });
    expect(within(barovia).queryByRole('button', { name: /add campaign/i })).toBeNull();
  });

  it('says so when the GM\'s world has no campaigns yet', async () => {
    worldService.getWorlds.mockResolvedValue({
      success: true, data: [{ id: 30, name: 'Empty', description: null, created_by: 1, campaigns: [] }],
    });
    renderPage();
    expect(await screen.findByText(/No campaigns in this world yet/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /build world/i })).toBeTruthy();
  });
});

describe('CampaignSelection — building a world without a campaign', () => {
  it("offers Build World only on worlds the user runs, and opens the world's own pages", async () => {
    worldService.getWorlds.mockResolvedValue({ success: true, data: WORLDS });
    renderPage();
    const yaara = await screen.findByRole('region', { name: 'Yaara' });
    const barovia = screen.getByRole('region', { name: 'Barovia' });
    expect(within(barovia).queryByRole('button', { name: /build world/i })).toBeNull();
    fireEvent.click(within(yaara).getByRole('button', { name: /build world/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/worlds/10/locations');
  });

  it('offers a player Explore World on a world they play in — the world, not a campaign (T7)', async () => {
    worldService.getWorlds.mockResolvedValue({ success: true, data: WORLDS });
    renderPage();
    const barovia = await screen.findByRole('region', { name: 'Barovia' });
    const yaara = screen.getByRole('region', { name: 'Yaara' });
    expect(within(yaara).queryByRole('button', { name: /explore world/i })).toBeNull();
    expect(within(barovia).queryByRole('button', { name: /add campaign/i })).toBeNull();
    fireEvent.click(within(barovia).getByRole('button', { name: /explore world/i }));
    const baroviaId = WORLDS.find(w => w.name === 'Barovia').id;
    expect(mockNavigate).toHaveBeenCalledWith(`/worlds/${baroviaId}/locations`);
  });
});

describe('CampaignSelection — entering a campaign', () => {
  beforeEach(() => {
    worldService.getWorlds.mockResolvedValue({ success: true, data: WORLDS });
  });

  it('assigns userRole=gm when the campaign was created by the current user', async () => {
    renderPage();
    const yaara = await screen.findByRole('region', { name: 'Yaara' });
    fireEvent.click(within(yaara).getAllByRole('button', { name: /enter campaign/i })[0]);
    expect(mockEnterCampaign).toHaveBeenCalledWith(expect.objectContaining({ id: 1, userRole: 'gm' }));
  });

  it('assigns userRole=player when the campaign was created by someone else', async () => {
    renderPage();
    const barovia = await screen.findByRole('region', { name: 'Barovia' });
    fireEvent.click(within(barovia).getByRole('button', { name: /enter campaign/i }));
    expect(mockEnterCampaign).toHaveBeenCalledWith(expect.objectContaining({ id: 2, userRole: 'player' }));
  });

  it('navigates to the campaign dashboard after entering', async () => {
    renderPage();
    const yaara = await screen.findByRole('region', { name: 'Yaara' });
    fireEvent.click(within(yaara).getAllByRole('button', { name: /enter campaign/i })[0]);
    expect(mockNavigate).toHaveBeenCalledWith('/campaigns/1/dashboard');
  });
});

describe('CampaignSelection — creating a world', () => {
  beforeEach(() => {
    worldService.getWorlds.mockResolvedValue({ success: true, data: [] });
  });

  it('opens the dialog and creates the world with the entered name', async () => {
    worldService.createWorld.mockResolvedValue({ success: true, data: { id: 40 } });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /create new world/i }));
    fireEvent.change(screen.getByLabelText('World Name'), { target: { value: 'Yaara' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create World' }));
    await waitFor(() => expect(worldService.createWorld).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Yaara' }),
    ));
    await waitFor(() => expect(worldService.getWorlds).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('keeps the dialog open and shows the error when creating fails', async () => {
    worldService.createWorld.mockResolvedValue({ success: false, error: 'Name taken' });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /create new world/i }));
    fireEvent.change(screen.getByLabelText('World Name'), { target: { value: 'Yaara' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create World' }));
    expect(await screen.findByText('Name taken')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});

describe('CampaignSelection — adding a campaign to a world', () => {
  it('creates the campaign inside that world and reloads', async () => {
    worldService.getWorlds.mockResolvedValue({ success: true, data: WORLDS });
    campaignService.createCampaign.mockResolvedValue({ success: true, data: { id: 5 } });
    renderPage();
    const yaara = await screen.findByRole('region', { name: 'Yaara' });
    fireEvent.click(within(yaara).getByRole('button', { name: /add campaign/i }));
    expect(screen.getByRole('heading', { name: 'New Campaign in Yaara' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Campaign Name'), { target: { value: 'Southern Seas' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Campaign' }));
    await waitFor(() => expect(campaignService.createCampaign).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Southern Seas', world_id: 10, edition: '5e' }),
    ));
    await waitFor(() => expect(worldService.getWorlds).toHaveBeenCalledTimes(2));
  });

  it('the GM picks the campaign edition (it was always 5e — T6 QA)', async () => {
    worldService.getWorlds.mockResolvedValue({ success: true, data: WORLDS });
    campaignService.createCampaign.mockResolvedValue({ success: true, data: { id: 5 } });
    renderPage();
    const yaara = await screen.findByRole('region', { name: 'Yaara' });
    fireEvent.click(within(yaara).getByRole('button', { name: /add campaign/i }));
    fireEvent.change(screen.getByLabelText('Campaign Name'), { target: { value: 'New Rules' } });
    fireEvent.click(screen.getByRole('button', { name: '5.5e (2024)' }));
    expect(screen.getByRole('button', { name: '5.5e (2024)' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Create Campaign' }));
    await waitFor(() => expect(campaignService.createCampaign).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'New Rules', edition: '5.5e' }),
    ));
  });

  it('offers no edition in a rules-off build', async () => {
    vi.stubEnv('VITE_RULES_ENABLED', 'false');
    worldService.getWorlds.mockResolvedValue({ success: true, data: WORLDS });
    renderPage();
    const yaara = await screen.findByRole('region', { name: 'Yaara' });
    fireEvent.click(within(yaara).getByRole('button', { name: /add campaign/i }));
    expect(screen.getByLabelText('Campaign Name')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Edition' })).toBeNull();
    vi.unstubAllEnvs();
  });

  it('a new world has no edition choice (editions belong to campaigns)', async () => {
    worldService.getWorlds.mockResolvedValue({ success: true, data: [] });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /create new world/i }));
    expect(screen.queryByRole('group', { name: 'Edition' })).toBeNull();
  });
});

describe('CampaignSelection — logout', () => {
  it('calls logout and navigates to /login', async () => {
    worldService.getWorlds.mockResolvedValue({ success: true, data: [] });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /logout/i }));
    expect(mockLogout).toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith('/login');
  });
});

describe('CampaignSelection — invitations (consent step, post-deploy T2)', () => {
  const INVITE = {
    id: 7, campaign_id: 3, created_at: '2026-11-24T00:00:00Z',
    campaign: { id: 3, name: 'Tomb of Annihilation', description: null },
    inviter: { id: 99, username: 'dm_dave' }, user: { id: 1, username: 'testgm' },
  };

  it('shows no invitations section when there are none', async () => {
    worldService.getWorlds.mockResolvedValue({ success: true, data: WORLDS });
    renderPage();
    await screen.findByText('Lost Mines');
    await waitFor(() => expect(campaignService.getMyInvites).toHaveBeenCalled());
    expect(screen.queryByTestId('pending-invitations')).toBeNull();
  });

  it('accepting an invite calls acceptInvite and reloads the worlds', async () => {
    worldService.getWorlds.mockResolvedValue({ success: true, data: [] });
    campaignService.getMyInvites.mockResolvedValue({ success: true, data: [INVITE] });
    campaignService.acceptInvite.mockResolvedValue({ success: true, data: { id: 3, name: 'Tomb of Annihilation' } });
    renderPage();
    expect(await screen.findByText('Tomb of Annihilation')).toBeTruthy();
    expect(screen.getByText('Invited by dm_dave')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /accept invitation to tomb of annihilation/i }));
    await waitFor(() => expect(campaignService.acceptInvite).toHaveBeenCalledWith(7));
    await waitFor(() => expect(worldService.getWorlds).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByTestId('pending-invitations')).toBeNull());
  });

  it('declining an invite calls declineInvite and does not reload', async () => {
    worldService.getWorlds.mockResolvedValue({ success: true, data: [] });
    campaignService.getMyInvites.mockResolvedValue({ success: true, data: [INVITE] });
    campaignService.declineInvite.mockResolvedValue({ success: true });
    renderPage();
    await screen.findByText('Tomb of Annihilation');
    fireEvent.click(screen.getByRole('button', { name: /decline invitation/i }));
    await waitFor(() => expect(campaignService.declineInvite).toHaveBeenCalledWith(7));
    await waitFor(() => expect(screen.queryByTestId('pending-invitations')).toBeNull());
    expect(worldService.getWorlds).toHaveBeenCalledTimes(1);
  });
});

describe('CampaignSelection — delete world', () => {
  const EMPTY = { name: 'Yaara', campaigns: 0, npcs: 4, organizations: 3, locations: 2, maps: 1, timeline_events: 0 };

  it('offers Delete World only on the GM\'s own worlds', async () => {
    worldService.getWorlds.mockResolvedValue({ success: true, data: WORLDS });
    renderPage();
    expect(await screen.findByTestId('delete-world-10')).toBeInTheDocument();
    expect(screen.queryByTestId('delete-world-20')).not.toBeInTheDocument();
  });

  it('while campaigns remain, only says to delete them first', async () => {
    worldService.getWorlds.mockResolvedValue({ success: true, data: WORLDS });
    worldService.getDeletePreview.mockResolvedValue({ success: true, data: { ...EMPTY, campaigns: 2 } });
    renderPage();
    fireEvent.click(await screen.findByTestId('delete-world-10'));
    expect(await screen.findByTestId('delete-blocked')).toHaveTextContent('still has 2 campaigns');
    expect(screen.queryByTestId('confirm-delete-name')).not.toBeInTheDocument();
    expect(worldService.getDeletePreview).toHaveBeenCalledWith(10);
  });

  it('deletes an empty world with the typed name and reloads the list', async () => {
    worldService.getWorlds.mockResolvedValue({ success: true, data: WORLDS });
    worldService.getDeletePreview.mockResolvedValue({ success: true, data: EMPTY });
    worldService.deleteWorld.mockResolvedValue({ success: true });
    renderPage();
    fireEvent.click(await screen.findByTestId('delete-world-10'));
    expect(await screen.findByTestId('delete-consequences')).toHaveTextContent('4 NPCs');
    fireEvent.change(screen.getByTestId('confirm-delete-name'), { target: { value: 'Yaara' } });
    fireEvent.click(screen.getByTestId('confirm-delete'));
    await waitFor(() => expect(worldService.deleteWorld).toHaveBeenCalledWith(10, 'Yaara'));
    await waitFor(() => expect(worldService.getWorlds).toHaveBeenCalledTimes(2));
  });
});

describe('CampaignSelection — admin inbox button (feedback T3)', () => {
  it('shows the Admin button only to the site admin, and it opens the feedback inbox', async () => {
    worldService.getWorlds.mockResolvedValue({ success: true, data: WORLDS });
    useAuth.mockReturnValue({ user: { ...USER, is_admin: true }, logout: mockLogout });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /admin/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/admin/feedback');
  });

  it('is not shown to a non-admin, even one who GMs a world', async () => {
    worldService.getWorlds.mockResolvedValue({ success: true, data: WORLDS });
    renderPage();
    await screen.findByText('Yaara');
    expect(screen.queryByRole('button', { name: /admin/i })).toBeNull();
  });
});
