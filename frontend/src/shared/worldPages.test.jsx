/**
 * The world-tool pages on a world's own routes (/worlds/:worldId/...): the GM builds a world before any campaign
 * exists (World vs campaign T1b). The same pages as inside a campaign, scoped to the world by shared/contentScope.jsx.
 */
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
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
vi.mock('@/campaigns/worldService', () => ({ default: { getWorld: vi.fn() } }));
vi.mock('@/auth/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/campaigns/CampaignContext', () => ({ useCampaign: vi.fn() }));
vi.mock('@/npcs/npcService', () => ({
  default: { getNpcs: vi.fn(), toggleVisibility: vi.fn(), deleteNpc: vi.fn(), createNpc: vi.fn() },
  mapNpcImageUrl: () => null,
}));
vi.mock('@/locations/locationService', () => ({ default: { getLocations: vi.fn() } }));
vi.mock('@/settings/settingsService', () => ({
  default: { getCalendar: vi.fn(), getEvents: vi.fn(), updateCalendar: vi.fn() },
}));
vi.mock('@/sessions/sessionService', () => ({ default: { listSessions: vi.fn() } }));

import worldService from '@/campaigns/worldService';
import { useAuth } from '@/auth/AuthContext';
import { useCampaign } from '@/campaigns/CampaignContext';
import npcService from '@/npcs/npcService';
import locationService from '@/locations/locationService';
import settingsService from '@/settings/settingsService';
import TimelinePage from '@/timeline/pages/TimelinePage';
import { WorldScopeProvider } from './contentScope';
import NPCList from '@/npcs/pages/NPCList';
import Sidebar from './components/layout/Sidebar';

const YAARA = { id: 5, name: 'Yaara', created_by: 1, campaigns: [] };

function renderWorld(element, path = '/worlds/5/npcs') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/worlds/:worldId/*" element={<WorldScopeProvider>{element}</WorldScopeProvider>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useAuth.mockReturnValue({ user: { id: 1 } });
  // A stale campaign left in context from an earlier visit must not leak into the world's pages.
  useCampaign.mockReturnValue({ campaign: { id: 3, name: 'Old Campaign', userRole: 'player' } });
  worldService.getWorld.mockResolvedValue({ success: true, data: YAARA });
  npcService.getNpcs.mockResolvedValue([]);
  locationService.getLocations.mockResolvedValue([]);
});

describe('NPCList on a world', () => {
  it('lists the world\'s NPCs, as its GM', async () => {
    npcService.getNpcs.mockResolvedValue([{
      id: 9, name: 'Elara', race: 'Elf', status: 'alive', is_shared: true, image_path: null,
    }]);
    renderWorld(<NPCList />);
    expect(await screen.findByText('Elara')).toBeTruthy();
    expect(npcService.getNpcs).toHaveBeenCalledWith({ kind: 'world', id: 5 });
    expect(screen.getAllByRole('button', { name: /new npc/i }).length).toBeGreaterThan(0);
  });

  it('creates an NPC straight into the world and opens it on the world\'s route', async () => {
    npcService.createNpc.mockResolvedValue({ id: 42 });
    renderWorld(<NPCList />);
    await screen.findByText('No NPCs Yet');
    fireEvent.click(screen.getAllByRole('button', { name: /new npc/i })[0]);
    fireEvent.change(screen.getByPlaceholderText(/Elara Moonwhisper/i), { target: { value: 'Keeper' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create NPC' }));
    await waitFor(() => expect(npcService.createNpc).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Keeper', world_id: 5 }),
    ));
    expect(npcService.createNpc.mock.calls[0][0]).not.toHaveProperty('campaign_id');
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/worlds/5/npcs/42'));
  });
});

describe('Sidebar on a world', () => {
  it('shows only the world tools, linked to the world, under the world\'s name', async () => {
    renderWorld(<Sidebar collapsed={false} toggleSidebar={() => {}} />);
    expect(await screen.findByText('Yaara')).toBeTruthy();
    expect(screen.getByText('Game Master')).toBeTruthy();
    for (const [label, path] of [
      ['Characters', '/worlds/5/characters'], ['NPCs', '/worlds/5/npcs'], ['Locations', '/worlds/5/locations'],
      ['Organizations', '/worlds/5/organizations'],
      ['Timeline', '/worlds/5/timeline'], ['Calendar', '/worlds/5/campaign-time'],
    ]) {
      expect(screen.getByRole('link', { name: label }).getAttribute('href')).toBe(path);
    }
    // Characters IS a world tool (T7: every campaign's characters the user may read); the rest are a campaign's
    for (const label of ['Session Notes', 'My Characters', 'Encounters', 'Campaign Settings', 'Dashboard']) {
      expect(screen.queryByText(label)).toBeNull();
    }
    expect(screen.getByText('Your Worlds')).toBeTruthy();
  });
});

// Each campaign keeps its own "today" on the world's one calendar (World vs campaign T4).
describe('TimelinePage on a world', () => {
  it('says a world has no current date and offers no date editor', async () => {
    settingsService.getCalendar.mockResolvedValue({
      id: 1, world_id: 5, months: [], seasons: [], weekdays: [], current_year: null,
      eras: [{ id: 1, name: 'Age of Kings', abbreviation: 'AK', direction: 'ascending', is_primary: true,
        is_current: true, is_shared: false, epoch_offset: 0, era_start_absolute: 1, era_end_absolute: null }],
    });
    settingsService.getEvents.mockResolvedValue([]);
    renderWorld(<TimelinePage />, '/worlds/5/timeline');
    expect(await screen.findByText(/A world has no current date/)).toBeInTheDocument();
    expect(screen.queryByText('Save Date')).not.toBeInTheDocument();
    expect(settingsService.getCalendar).toHaveBeenCalledWith({ kind: 'world', id: 5 });
  });
});
