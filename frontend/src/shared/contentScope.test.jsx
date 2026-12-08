import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('@/campaigns/worldService', () => ({ default: { getWorld: vi.fn() } }));
vi.mock('@/auth/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/campaigns/CampaignContext', () => ({ useCampaign: vi.fn() }));

import worldService from '@/campaigns/worldService';
import { useAuth } from '@/auth/AuthContext';
import { useCampaign } from '@/campaigns/CampaignContext';
import {
  WorldScopeProvider, useContentScope, worldScope, isWorldScope, scopeApiPath, scopeBasePath, scopeNpcBody, scopeKey,
} from './contentScope';

beforeEach(() => {
  vi.clearAllMocks();
  useAuth.mockReturnValue({ user: { id: 1 } });
  useCampaign.mockReturnValue({ campaign: { id: 3, name: 'Lost Mines', userRole: 'gm' } });
});

describe('scope path helpers', () => {
  it('a campaign scope is the campaign id, exactly as services took it before worlds', () => {
    expect(isWorldScope('3')).toBe(false);
    expect(scopeApiPath('3')).toBe('campaigns/3');
    expect(scopeBasePath('3')).toBe('/campaigns/3');
    expect(scopeNpcBody('3')).toEqual({ campaign_id: 3 });
    expect(scopeKey('3')).toBe('3');
  });

  it('a world scope addresses the world directly', () => {
    const w = worldScope('5');
    expect(isWorldScope(w)).toBe(true);
    expect(scopeApiPath(w)).toBe('worlds/5');
    expect(scopeBasePath(w)).toBe('/worlds/5');
    expect(scopeNpcBody(w)).toEqual({ world_id: 5 });
    expect(scopeKey(w)).toBe('world-5');
  });
});

function Probe() {
  const s = useContentScope();
  return (
    <div>
      <span data-testid="kind">{s.isWorld ? 'world' : 'campaign'}</span>
      <span data-testid="gm">{String(s.isGm)}</span>
      <span data-testid="name">{s.name}</span>
      <span data-testid="base">{s.basePath}</span>
    </div>
  );
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/campaigns/:campaignId/npcs" element={<Probe />} />
        <Route path="/worlds/:worldId/npcs" element={<WorldScopeProvider><Probe /></WorldScopeProvider>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('useContentScope', () => {
  it('inside a campaign reads role and name from CampaignContext', () => {
    renderAt('/campaigns/3/npcs');
    expect(screen.getByTestId('kind').textContent).toBe('campaign');
    expect(screen.getByTestId('gm').textContent).toBe('true');
    expect(screen.getByTestId('name').textContent).toBe('Lost Mines');
    expect(screen.getByTestId('base').textContent).toBe('/campaigns/3');
  });

  it('on a world\'s pages loads the world; its creator is the GM', async () => {
    worldService.getWorld.mockResolvedValue({ success: true, data: { id: 5, name: 'Yaara', created_by: 1 } });
    renderAt('/worlds/5/npcs');
    expect(await screen.findByText('Yaara')).toBeTruthy();
    expect(worldService.getWorld).toHaveBeenCalledWith('5');
    expect(screen.getByTestId('kind').textContent).toBe('world');
    expect(screen.getByTestId('gm').textContent).toBe('true');
    expect(screen.getByTestId('base').textContent).toBe('/worlds/5');
  });

  it('someone else\'s world is a player view', async () => {
    worldService.getWorld.mockResolvedValue({ success: true, data: { id: 5, name: 'Yaara', created_by: 99 } });
    renderAt('/worlds/5/npcs');
    await screen.findByText('Yaara');
    expect(screen.getByTestId('gm').textContent).toBe('false');
  });

  it('waits for the world before rendering the page', () => {
    worldService.getWorld.mockReturnValue(new Promise(() => {}));
    renderAt('/worlds/5/npcs');
    expect(screen.getByText(/Loading world/i)).toBeTruthy();
    expect(screen.queryByTestId('kind')).toBeNull();
  });

  it('shows the error when the world cannot be loaded', async () => {
    worldService.getWorld.mockResolvedValue({ success: false, error: 'You must be a member of a campaign in this world' });
    renderAt('/worlds/5/npcs');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByTestId('kind')).toBeNull();
  });
});
