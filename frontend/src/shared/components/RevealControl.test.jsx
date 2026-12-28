import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/shared/revealService', () => ({
  default: { getGrants: vi.fn(), getGrantees: vi.fn(), setGrant: vi.fn() },
}));

// A plain stand-in for the Radix Select: each item is a button that picks its value
vi.mock('@/components/ui/select', () => ({
  Select: ({ onValueChange, children }) => (
    <div onClick={e => { const v = e.target.dataset.value; if (v) onValueChange(v); }}>{children}</div>
  ),
  SelectTrigger: ({ children }) => <div>{children}</div>,
  SelectValue: () => null,
  SelectContent: ({ children }) => <div>{children}</div>,
  SelectItem: ({ value, children }) => <button type="button" data-value={value}>{children}</button>,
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
    expect(revealService.getGrantees).toHaveBeenCalledWith(5, 'npc', 9);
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
    expect(onSharedChange).toHaveBeenCalledWith(true, expect.any(Array));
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
    expect(onSharedChange).toHaveBeenCalledWith(false, expect.any(Array));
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

  describe('child pieces (a location\'s maps)', () => {
    const MAP = { contentType: 'map', contentId: 30, label: 'Map: Harbour' };
    const mapGrants = (list) => ({ content_type: 'map', content_id: 30, sections: [], grants: list });
    const MAP_GRANT = { grantee_type: 'campaign', grantee_id: 3, name: 'North', piece: true, sections: [] };
    const byType = (parent, child) => (world, type) => Promise.resolve(type === 'map' ? child : parent);

    it("each map is a chip on the grantee's row, pressed when that grantee has the map", async () => {
      revealService.getGrants.mockImplementation(byType(grants([CAMPAIGN_GRANT]), mapGrants([MAP_GRANT])));
      renderControl({ childPieces: [MAP] });
      const chip = await screen.findByRole('button', { name: 'Map: Harbour' });
      await waitFor(() => expect(chip.getAttribute('aria-pressed')).toBe('true'));
      expect(revealService.getGrants).toHaveBeenCalledWith(5, 'map', 30);
    });

    it("toggling a map chip shares that map with the same grantee and reports it", async () => {
      revealService.getGrants.mockImplementation(byType(grants([CAMPAIGN_GRANT]), mapGrants([])));
      revealService.setGrant.mockResolvedValue(mapGrants([MAP_GRANT]));
      const onChildSharedChange = vi.fn();
      renderControl({ childPieces: [MAP], onChildSharedChange });
      const chip = await screen.findByRole('button', { name: 'Map: Harbour' });
      expect(chip.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(chip);
      await waitFor(() => expect(revealService.setGrant).toHaveBeenCalledWith(5, 'map', 30, {
        grantee_type: 'campaign', grantee_id: 3, piece: true, sections: [],
      }));
      await waitFor(() => expect(onChildSharedChange).toHaveBeenCalledWith(MAP, true));
      await waitFor(() => expect(chip.getAttribute('aria-pressed')).toBe('true'));
    });

    it('adding a grantee shares the piece, every section and every map', async () => {
      revealService.getGrants.mockImplementation(byType(grants([]), mapGrants([])));
      revealService.setGrant.mockImplementation((w, type) => Promise.resolve(
        type === 'map' ? mapGrants([{ ...MAP_GRANT, grantee_id: 4 }]) : grants([{ ...CAMPAIGN_GRANT, grantee_id: 4 }])));
      const onChildSharedChange = vi.fn();
      renderControl({ childPieces: [MAP], onChildSharedChange });
      fireEvent.click(await screen.findByText('Campaign: South (ended)'));
      await waitFor(() => expect(revealService.setGrant).toHaveBeenCalledWith(5, 'npc', 9, {
        grantee_type: 'campaign', grantee_id: 4, piece: true, sections: ['identity', 'backstory'],
      }));
      await waitFor(() => expect(revealService.setGrant).toHaveBeenCalledWith(5, 'map', 30, {
        grantee_type: 'campaign', grantee_id: 4, piece: true, sections: [],
      }));
      expect(onChildSharedChange).toHaveBeenCalledWith(MAP, true);
    });

    it('stopping sharing with a grantee also unshares their maps', async () => {
      revealService.getGrants.mockImplementation(byType(grants([CAMPAIGN_GRANT]), mapGrants([MAP_GRANT])));
      revealService.setGrant.mockImplementation((w, type) => Promise.resolve(type === 'map' ? mapGrants([]) : grants([])));
      renderControl({ childPieces: [MAP] });
      await waitFor(() => expect(screen.getByRole('button', { name: 'Map: Harbour' }).getAttribute('aria-pressed')).toBe('true'));
      fireEvent.click(screen.getByRole('button', { name: 'Stop sharing with North' }));
      await waitFor(() => expect(revealService.setGrant).toHaveBeenCalledWith(5, 'map', 30, {
        grantee_type: 'campaign', grantee_id: 3, piece: false, sections: [],
      }));
    });

  });

  describe('Can edit (a player row, editable types only)', () => {
    const PLAYER_GRANT = {
      grantee_type: 'user', grantee_id: 7, name: 'mira', campaign_status: null, piece: true, sections: ['identity'],
      can_edit: false,
    };

    it('a player row on an editable type offers Can edit; a campaign row does not', async () => {
      revealService.getGrants.mockResolvedValue({ ...grants([CAMPAIGN_GRANT, PLAYER_GRANT]), editable: true });
      renderControl();
      await screen.findByTestId('grant-user:7');
      expect(screen.getAllByRole('button', { name: /Can edit/ })).toHaveLength(1);
    });

    it('no Can edit on a type players cannot edit', async () => {
      revealService.getGrants.mockResolvedValue({ ...grants([PLAYER_GRANT]), editable: false });
      renderControl();
      await screen.findByTestId('grant-user:7');
      expect(screen.queryByRole('button', { name: /Can edit/ })).toBeNull();
    });

    it('ticking it saves the same piece and sections with can_edit', async () => {
      revealService.getGrants.mockResolvedValue({ ...grants([PLAYER_GRANT]), editable: true });
      revealService.setGrant.mockResolvedValue({ ...grants([{ ...PLAYER_GRANT, can_edit: true }]), editable: true });
      renderControl();
      fireEvent.click(await screen.findByRole('button', { name: /Can edit/ }));
      await waitFor(() => expect(revealService.setGrant).toHaveBeenCalledWith(5, 'npc', 9, {
        grantee_type: 'user', grantee_id: 7, piece: true, sections: ['identity'], can_edit: true,
      }));
      expect(await screen.findByText('mira can edit the name and the sections shared with them.')).toBeTruthy();
    });

    it('toggling a section keeps can_edit; unsharing the piece drops it', async () => {
      const editor = { ...PLAYER_GRANT, can_edit: true };
      revealService.getGrants.mockResolvedValue({ ...grants([editor]), editable: true });
      revealService.setGrant.mockResolvedValue({ ...grants([editor]), editable: true });
      renderControl();
      fireEvent.click(await screen.findByRole('button', { name: 'Backstory' }));
      await waitFor(() => expect(revealService.setGrant).toHaveBeenLastCalledWith(5, 'npc', 9, {
        grantee_type: 'user', grantee_id: 7, piece: true, sections: ['identity', 'backstory'], can_edit: true,
      }));
      fireEvent.click(screen.getByRole('button', { name: /Name & existence/ }));
      await waitFor(() => expect(revealService.setGrant).toHaveBeenLastCalledWith(5, 'npc', 9, {
        grantee_type: 'user', grantee_id: 7, piece: false, sections: ['identity'],
      }));
    });
  });
});
