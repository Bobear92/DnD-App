import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/shared/revealService', () => ({
  default: { getGrants: vi.fn(), getGrantees: vi.fn(), setGrant: vi.fn() },
}));

import revealService from '@/shared/revealService';
import RevealControl from './RevealControl';

const SECTIONS = [{ key: 'identity', label: 'Identity' }, { key: 'backstory', label: 'Backstory' }];
const grants = (list) => ({ content_type: 'npc', content_id: 9, sections: SECTIONS, grants: list });
const CAMPAIGN_GRANT = {
  grantee_type: 'campaign', grantee_id: 3, name: 'North', campaign_status: 'active', piece: true, sections: ['identity'],
};

function renderControl(props = {}) {
  return render(<RevealControl worldId={5} contentType="npc" contentId={9} label="this NPC" {...props} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  revealService.getGrants.mockResolvedValue(grants([]));
  revealService.getGrantees.mockResolvedValue({
    campaigns: [{ id: 3, name: 'North', status: 'active' }, { id: 4, name: 'South', status: 'ended' }],
    players: [{ id: 7, username: 'mira' }],
  });
});

describe('RevealControl', () => {
  it('loads the piece\'s grants and the world\'s grantees', async () => {
    renderControl();
    expect(await screen.findByText('Not shared — only you can see this NPC.')).toBeTruthy();
    expect(revealService.getGrants).toHaveBeenCalledWith(5, 'npc', 9);
    expect(revealService.getGrantees).toHaveBeenCalledWith(5);
  });

  it('shows each grantee with the piece and its sections as pressed toggles', async () => {
    revealService.getGrants.mockResolvedValue(grants([CAMPAIGN_GRANT]));
    renderControl();
    const row = await screen.findByTestId('grant-campaign:3');
    expect(row.textContent).toContain('North');
    expect(screen.getByRole('button', { name: /Name & existence/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Identity' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Backstory' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('toggling a section saves that grantee with the section added', async () => {
    revealService.getGrants.mockResolvedValue(grants([CAMPAIGN_GRANT]));
    revealService.setGrant.mockResolvedValue(grants([{ ...CAMPAIGN_GRANT, sections: ['identity', 'backstory'] }]));
    const onSharedChange = vi.fn();
    renderControl({ onSharedChange });
    fireEvent.click(await screen.findByRole('button', { name: 'Backstory' }));
    await waitFor(() => expect(revealService.setGrant).toHaveBeenCalledWith(5, 'npc', 9, {
      grantee_type: 'campaign', grantee_id: 3, piece: true, sections: ['identity', 'backstory'],
    }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Backstory' }).getAttribute('aria-pressed')).toBe('true'));
    expect(onSharedChange).toHaveBeenCalledWith(true);
  });

  it('removing a grantee saves nothing for them and reports not shared', async () => {
    revealService.getGrants.mockResolvedValue(grants([CAMPAIGN_GRANT]));
    revealService.setGrant.mockResolvedValue(grants([]));
    const onSharedChange = vi.fn();
    renderControl({ onSharedChange });
    fireEvent.click(await screen.findByRole('button', { name: 'Stop sharing with North' }));
    await waitFor(() => expect(revealService.setGrant).toHaveBeenCalledWith(5, 'npc', 9, {
      grantee_type: 'campaign', grantee_id: 3, piece: false, sections: [],
    }));
    expect(await screen.findByText('Not shared — only you can see this NPC.')).toBeTruthy();
    expect(onSharedChange).toHaveBeenCalledWith(false);
  });

  it('a sections-only grant explains it needs the piece from another share', async () => {
    revealService.getGrants.mockResolvedValue(grants([{
      grantee_type: 'user', grantee_id: 7, name: 'mira', campaign_status: null, piece: false, sections: ['backstory'],
    }]));
    renderControl();
    expect(await screen.findByText(/Sections only: shown once this NPC is visible to them/)).toBeTruthy();
  });

  it('an ended campaign grantee is marked Ended', async () => {
    revealService.getGrants.mockResolvedValue(grants([{ ...CAMPAIGN_GRANT, grantee_id: 4, name: 'South', campaign_status: 'ended' }]));
    renderControl();
    const row = await screen.findByTestId('grant-campaign:4');
    expect(row.textContent).toContain('Ended');
  });

  it('shows the load error instead of the picker', async () => {
    revealService.getGrants.mockRejectedValue({ response: { data: { detail: 'Only the GM of this world can perform this action' } } });
    renderControl();
    expect(await screen.findByText('Only the GM of this world can perform this action')).toBeTruthy();
  });
});
