/**
 * The world's characters (World vs campaign T7): a player sees the world, not a campaign, so this page lists every
 * character they may read across its campaigns, and a sheet opens with ITS campaign's settings (CampaignOverride),
 * without entering that campaign.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => ({
  ...await vi.importActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));
vi.mock('@/shared/components/layout/MainLayout', () => ({
  default: ({ children }) => <div data-testid="layout">{children}</div>,
}));
vi.mock('@/auth/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/shared/contentScope', () => ({ useContentScope: vi.fn() }));
vi.mock('../characterService', () => ({ default: { getWorldCharacters: vi.fn() } }));
// The sheet itself is tested in CharacterDetail.test.jsx; here it only reports the campaign it was handed.
vi.mock('./CharacterDetail', async () => {
  const { useCampaign } = await vi.importActual('@/campaigns/CampaignContext');
  return {
    default: () => {
      const { campaign, enterCampaign } = useCampaign();
      return (
        <div data-testid="sheet">
          {campaign.name} · {campaign.edition} · {campaign.userRole}
          <button onClick={() => enterCampaign({ id: 99 })}>enter</button>
        </div>
      );
    },
  };
});

import { useAuth } from '@/auth/AuthContext';
import { useContentScope } from '@/shared/contentScope';
import characterService from '../characterService';
import { CampaignProvider, useCampaign } from '@/campaigns/CampaignContext';
import WorldCharacters from './WorldCharacters';
import WorldCharacterSheet from './WorldCharacterSheet';

const ALPHA = { id: 1, name: 'Alpha', edition: '5e', status: 'ended', created_by: 9 };
const BETA = { id: 2, name: 'Beta', edition: '5.5e', status: 'active', created_by: 9 };
const char = (id, name, campaign_id, user_id, extra = {}) => ({
  id, name, campaign_id, user_id, race: 'Human', char_class: 'Fighter', level: 3, owner_username: `user${user_id}`,
  strength: 10, dexterity: 10, constitution: 10, intelligence: 10, wisdom: 10, charisma: 10, ...extra,
});
const DATA = {
  characters: [char(10, 'Aldric', 1, 7), char(20, 'Bryn', 2, 8)],
  campaigns: [ALPHA, BETA],
};

function renderAt(path) {
  return render(
    <CampaignProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/worlds/:worldId/characters" element={<WorldCharacters />} />
          <Route path="/worlds/:worldId/campaigns/:campaignId/characters/:characterId" element={<WorldCharacterSheet />} />
        </Routes>
      </MemoryRouter>
    </CampaignProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  useAuth.mockReturnValue({ user: { id: 7 } });
  useContentScope.mockReturnValue({ isGm: false, isWorld: true, basePath: '/worlds/5' });
  characterService.getWorldCharacters.mockResolvedValue({ success: true, data: DATA });
});

describe('WorldCharacters', () => {
  it("groups the world's characters by campaign, ended campaigns included", async () => {
    renderAt('/worlds/5/characters');
    expect(await screen.findByText('Aldric')).toBeTruthy();
    expect(characterService.getWorldCharacters).toHaveBeenCalledWith('5');
    expect(screen.getByRole('region', { name: 'Alpha' }).textContent).toContain('Aldric');
    expect(screen.getByRole('region', { name: 'Beta' }).textContent).toContain('Bryn');
    expect(screen.getByRole('region', { name: 'Alpha' }).textContent).toContain('Ended');
    // Someone else's character says who plays it; your own does not
    expect(screen.getByTestId('char-owner-20').textContent).toContain('user8');
    expect(screen.queryByTestId('char-owner-10')).toBeNull();
  });

  it('reads only — no sharing or delete controls, even for the GM', async () => {
    useContentScope.mockReturnValue({ isGm: true, isWorld: true, basePath: '/worlds/5' });
    renderAt('/worlds/5/characters');
    await screen.findByText('Aldric');
    expect(screen.queryByTitle('Delete character')).toBeNull();
    expect(screen.queryByRole('button', { name: /visibility/i })).toBeNull();
  });

  it('gives the GM a tab per campaign, then a sub-tab per player', async () => {
    useContentScope.mockReturnValue({ isGm: true, isWorld: true, basePath: '/worlds/5' });
    characterService.getWorldCharacters.mockResolvedValue({ success: true, data: {
      characters: [char(10, 'Aldric', 1, 7), char(11, 'Cora', 1, 8), char(20, 'Bryn', 2, 8)],
      campaigns: [ALPHA, BETA],
    } });
    renderAt('/worlds/5/characters');
    const campaigns = await screen.findByRole('tablist', { name: 'Campaigns' });
    expect(campaigns.textContent).toContain('Alpha (2) · Ended');
    expect(campaigns.textContent).toContain('Beta (1)');
    // Alpha is open: All + one tab per player
    const players = screen.getByRole('tablist', { name: 'Players' });
    expect(players.textContent).toContain('All (2)');
    expect(players.textContent).toContain('user7 (1)');
    expect(players.textContent).toContain('user8 (1)');
    expect(screen.getByText('Aldric')).toBeTruthy();
    expect(screen.getByText('Cora')).toBeTruthy();
    expect(screen.queryByText('Bryn')).toBeNull();
    // A player's tab shows only theirs
    const user8 = screen.getByRole('tab', { name: 'user8 (1)' });
    fireEvent.mouseDown(user8, { button: 0 });
    fireEvent.click(user8);
    await waitFor(() => expect(screen.queryByText('Aldric')).toBeNull());
    expect(screen.getByText('Cora')).toBeTruthy();
  });

  it('opens a sheet on the world, under its own campaign', async () => {
    renderAt('/worlds/5/characters');
    fireEvent.click(await screen.findByText('Bryn'));
    expect(mockNavigate).toHaveBeenCalledWith('/worlds/5/campaigns/2/characters/20');
  });

  it('says so when there is nothing to show', async () => {
    characterService.getWorldCharacters.mockResolvedValue({ success: true, data: { characters: [], campaigns: [] } });
    renderAt('/worlds/5/characters');
    expect(await screen.findByText(/no characters to show yet/i)).toBeTruthy();
  });

  it('shows the error', async () => {
    characterService.getWorldCharacters.mockResolvedValue({ success: false, error: 'Nope' });
    renderAt('/worlds/5/characters');
    expect((await screen.findByRole('alert')).textContent).toBe('Nope');
  });
});

describe('WorldCharacterSheet', () => {
  it("renders the sheet with the character's OWN campaign, without entering it", async () => {
    renderAt('/worlds/5/campaigns/2/characters/20');
    const sheet = await screen.findByTestId('sheet');
    expect(sheet.textContent).toContain('Beta · 5.5e · player');
    expect(localStorage.getItem('selectedCampaign')).toBeNull();
  });

  it('is the GM on their own world', async () => {
    useAuth.mockReturnValue({ user: { id: 9 } });
    renderAt('/worlds/5/campaigns/1/characters/10');
    expect((await screen.findByTestId('sheet')).textContent).toContain('Alpha · 5e · gm');
  });

  it('passes enterCampaign through to the real provider (the GM moving a character enters the target)', async () => {
    let outer;
    function Probe() { outer = useCampaign(); return null; }
    render(
      <CampaignProvider>
        <Probe />
        <MemoryRouter initialEntries={['/worlds/5/campaigns/2/characters/20']}>
          <Routes>
            <Route path="/worlds/:worldId/campaigns/:campaignId/characters/:characterId" element={<WorldCharacterSheet />} />
          </Routes>
        </MemoryRouter>
      </CampaignProvider>,
    );
    fireEvent.click(await screen.findByText('enter'));
    await waitFor(() => expect(outer.campaign).toEqual({ id: 99 }));
  });

  it("refuses a campaign the user can't see a character of", async () => {
    renderAt('/worlds/5/campaigns/3/characters/30');
    expect((await screen.findByRole('alert')).textContent).toMatch(/can't see this character/i);
  });
});
