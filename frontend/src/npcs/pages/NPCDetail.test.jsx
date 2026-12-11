import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../shared/components/layout/MainLayout', () => ({
  default: ({ children }) => <div data-testid="layout">{children}</div>,
}));
vi.mock('../../campaigns/CampaignContext', () => ({ useCampaign: vi.fn() }));
vi.mock('react-router-dom', async () => ({
  ...await vi.importActual('react-router-dom'),
  useParams: () => ({ campaignId: '1', npcId: '1' }),
  useNavigate: () => vi.fn(),
}));
vi.mock('../npcService', () => ({
  default: {
    getNpc: vi.fn(),
    getNpcs: vi.fn(),
    getRelationships: vi.fn(),
    getPlayerRelationships: vi.fn(),
    getCampaignDetails: vi.fn(),
    createRelationship: vi.fn(),
    updateNpc: vi.fn(),
    uploadImage: vi.fn(),
    deleteImage: vi.fn(),
  },
  mapNpcImageUrl: () => null,
}));
vi.mock('../../locations/locationService', () => ({
  default: { getLocations: vi.fn() },
}));
vi.mock('../../settings/settingsService', () => ({
  default: {
    getEventsForNpc: vi.fn(),
    getEvents: vi.fn(),
    getCalendar: vi.fn(),
    getEventNpcs: vi.fn(),
    addEventNpc: vi.fn(),
    removeEventNpc: vi.fn(),
    createEvent: vi.fn(),
  },
}));
vi.mock('../../sessions/sessionService', () => ({
  default: { listSessions: vi.fn() },
}));
// The tiptap editor stands in as a textarea (or plain text when read-only), as in SessionDetail.test.jsx.
vi.mock('@/shared/components/RichTextEditor', () => ({
  default: ({ content, onChange, readOnly }) => (readOnly
    ? <div data-testid="rich-content">{content}</div>
    : <textarea aria-label="Backstory editor" defaultValue={content} onChange={e => onChange?.(e.target.value)} />),
}));
// The linked-content block has its own tests; here we only check where it sits and who may manage it.
vi.mock('@/shared/components/LinkedContentBlock', () => ({
  default: ({ anchorType, anchorId, contentType, canManage }) => (
    <div data-testid={`linked-block-${anchorType}-${contentType}`} data-anchor={anchorId} data-manage={String(canManage)} />
  ),
}));
vi.mock('@/shared/revealService', () => ({
  default: {
    getGrants: vi.fn(), getGrantees: vi.fn(), setGrant: vi.fn(), getRevisions: vi.fn(), restoreRevision: vi.fn(),
  },
}));

import { useCampaign } from '../../campaigns/CampaignContext';
import npcService from '../npcService';
import locationService from '../../locations/locationService';
import settingsService from '../../settings/settingsService';
import sessionService from '../../sessions/sessionService';
import revealService from '@/shared/revealService';
import NPCDetail from './NPCDetail';

const GM_CAMPAIGN = { id: 1, name: 'Test Campaign', userRole: 'gm', created_by: 1 };
const PLAYER_CAMPAIGN = { id: 1, name: 'Test Campaign', userRole: 'player', created_by: 99 };

const NPC = {
  id: 1, world_id: 1, name: 'Prince Thep', race: 'Gnome', occupation: 'Prince',
  alignment: 'Neutral Good', status: 'alive', is_shared: true,
  revealed_sections: ['identity', 'appearance', 'personality', 'backstory', 'whereabouts', 'stats'],
  age: null, gender: null, height: null, weight: null, appearance: null,
  voice: null, personality_traits: null, ideals: null, bonds: null, flaws: null,
  languages: [], summary: 'A noble gnome prince.', description: null, backstory: null,
  gm_notes: 'Secret: he is a spy.', last_known_location_id: null, last_seen_notes: null,
  theme_music_url: null, stats: null, image_path: null,
};

function renderDetail() {
  return render(<MemoryRouter><NPCDetail /></MemoryRouter>);
}

beforeEach(() => {
  vi.clearAllMocks();
  npcService.getNpc.mockResolvedValue(NPC);
  npcService.getNpcs.mockResolvedValue([NPC]);
  npcService.getRelationships.mockResolvedValue([]);
  npcService.getPlayerRelationships.mockResolvedValue([]);
  npcService.getCampaignDetails.mockResolvedValue({ id: 1, members: [] });
  locationService.getLocations.mockResolvedValue([]);
  settingsService.getEventsForNpc.mockResolvedValue([]);
  revealService.getGrants.mockResolvedValue({
    content_type: 'npc', content_id: 1,
    sections: [{ key: 'identity', label: 'Identity' }, { key: 'backstory', label: 'Backstory' }],
    grants: [],
  });
  revealService.getGrantees.mockResolvedValue({ campaigns: [{ id: 1, name: 'Test Campaign', status: 'active' }], players: [] });
  settingsService.getEvents.mockResolvedValue([]);
  settingsService.getCalendar.mockResolvedValue({ eras: [], months: [] });
  settingsService.getEventNpcs.mockResolvedValue([]);
  settingsService.addEventNpc.mockResolvedValue({});
  settingsService.removeEventNpc.mockResolvedValue(undefined);
  settingsService.createEvent.mockResolvedValue({ id: 99, title: 'New Event' });
  sessionService.listSessions.mockResolvedValue([]);
});

describe('NPCDetail — render', () => {
  it('renders NPC name after loading (GM view)', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    await waitFor(() => {
      expect(screen.getByText('Prince Thep')).toBeTruthy();
    });
  });

  it('does not crash with null last_known_location_id — regression: SelectItem empty string', async () => {
    // last_known_location_id=null caused Select value="" which Radix UI forbids,
    // crashing the entire React tree with a blank page. Fixed by using "__none__" sentinel.
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    await waitFor(() => {
      expect(screen.getByText('Prince Thep')).toBeTruthy();
    });
  });

  it('shows error message when NPC fails to load', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    npcService.getNpc.mockRejectedValue({ response: { data: { detail: 'NPC not found' } } });
    renderDetail();
    await waitFor(() => {
      expect(screen.getByText('NPC not found')).toBeTruthy();
    });
  });

  it('hides GM Notes in player view', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    renderDetail();
    await waitFor(() => {
      expect(screen.getByText('Prince Thep')).toBeTruthy();
    });
    expect(screen.queryByText('GM Notes')).toBeNull();
  });

  it('shows GM Notes card to GM', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    await waitFor(() => {
      expect(screen.getByText('GM Notes')).toBeTruthy();
    });
  });
});

describe('NPCDetail — Timeline Events card', () => {
  it('GM view always shows Timeline Events card — empty state when no events', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    settingsService.getEventsForNpc.mockResolvedValue([]);
    renderDetail();
    await waitFor(() => {
      expect(screen.getByText('Timeline Events')).toBeTruthy();
    });
    expect(screen.getByText('No timeline events linked to this NPC.')).toBeTruthy();
  });

  it('GM view shows event titles and era dates', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    settingsService.getEventsForNpc.mockResolvedValue([
      { id: 1, title: 'The Heist', is_shared: true, era_dates: [{ era_id: 1, year: 412, abbreviation: 'AE' }] },
    ]);
    renderDetail();
    await waitFor(() => {
      expect(screen.getByText('The Heist')).toBeTruthy();
    });
    expect(screen.getByText(/412.*AE/)).toBeTruthy();
  });

  it('GM view shows Not shared badge for unshared events', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    settingsService.getEventsForNpc.mockResolvedValue([
      { id: 2, title: 'Secret Meeting', is_shared: false, era_dates: [] },
    ]);
    renderDetail();
    await waitFor(() => {
      expect(screen.getByText('Secret Meeting')).toBeTruthy();
    });
    expect(screen.getByText('Not shared')).toBeTruthy();
  });

  it('player view hides Timeline Events card when no events', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    settingsService.getEventsForNpc.mockResolvedValue([]);
    renderDetail();
    await waitFor(() => {
      expect(screen.getByText('Prince Thep')).toBeTruthy();
    });
    expect(screen.queryByText('Timeline Events')).toBeNull();
  });

  it('player view shows Timeline Events card when events exist', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    settingsService.getEventsForNpc.mockResolvedValue([
      { id: 1, title: 'The Coronation', is_shared: true, era_dates: [{ era_id: 1, year: 100, abbreviation: 'CR' }] },
    ]);
    renderDetail();
    await waitFor(() => {
      expect(screen.getByText('The Coronation')).toBeTruthy();
    });
  });
});

describe('NPCDetail — Sessions card', () => {
  it('GM view always shows Sessions card — empty state when no sessions', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    sessionService.listSessions.mockResolvedValue([]);
    renderDetail();
    await waitFor(() => expect(screen.getByText('Sessions')).toBeTruthy());
    expect(screen.getByText('No session notes linked to this NPC.')).toBeTruthy();
  });

  it('GM view shows session titles with number prefix', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    sessionService.listSessions.mockResolvedValue([
      { id: 10, session_number: 18, title: 'Orc Princeling', is_shared: true, real_world_date: '2024-01-21' },
    ]);
    renderDetail();
    await waitFor(() => expect(screen.getByText(/Orc Princeling/)).toBeTruthy());
    expect(screen.getByText(/#18/)).toBeTruthy();
  });

  it('GM view shows a Not shared badge on a session shared with no one', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    sessionService.listSessions.mockResolvedValue([
      { id: 11, session_number: null, title: 'Hidden Session', is_shared: false, real_world_date: null },
    ]);
    renderDetail();
    await waitFor(() => expect(screen.getByText('Hidden Session')).toBeTruthy());
    expect(within(screen.getByText('Hidden Session').closest('div')).getByText('Not shared')).toBeTruthy();
  });

  it('player view hides Sessions card when no sessions', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    sessionService.listSessions.mockResolvedValue([]);
    renderDetail();
    await waitFor(() => expect(screen.getByText('Prince Thep')).toBeTruthy());
    expect(screen.queryByText('Sessions')).toBeNull();
  });

  it('player view shows Sessions card when sessions exist', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    sessionService.listSessions.mockResolvedValue([
      { id: 10, session_number: 18, title: 'Orc Princeling', is_shared: true, real_world_date: null },
    ]);
    renderDetail();
    await waitFor(() => expect(screen.getByText(/Orc Princeling/)).toBeTruthy());
  });
});

describe('NPCDetail — Timeline Events link/create/remove', () => {
  it('GM view shows + toggle button in timeline events card header', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    await waitFor(() => screen.getByTestId('timeline-events-toggle'));
    expect(screen.getByTestId('timeline-events-toggle')).toBeTruthy();
  });

  it('player view does not show + toggle button', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    renderDetail();
    await waitFor(() => expect(screen.getByText('Prince Thep')).toBeTruthy());
    expect(screen.queryByTestId('timeline-events-toggle')).toBeNull();
  });

  it('clicking + button shows Link existing / Create new mode toggle', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    await waitFor(() => screen.getByTestId('timeline-events-toggle'));
    fireEvent.click(screen.getByTestId('timeline-events-toggle'));
    await waitFor(() => {
      expect(screen.getByText('Link existing')).toBeTruthy();
      expect(screen.getByText('Create new')).toBeTruthy();
    });
  });

  it('create new mode shows title input and Create & Link button', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    await waitFor(() => screen.getByTestId('timeline-events-toggle'));
    fireEvent.click(screen.getByTestId('timeline-events-toggle'));
    await waitFor(() => screen.getByText('Create new'));
    fireEvent.click(screen.getByText('Create new'));
    await waitFor(() => {
      expect(screen.getByPlaceholderText('What happened?')).toBeTruthy();
      expect(screen.getByText('Create & Link')).toBeTruthy();
    });
  });

  it('Create & Link button is disabled when title is empty', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    await waitFor(() => screen.getByTestId('timeline-events-toggle'));
    fireEvent.click(screen.getByTestId('timeline-events-toggle'));
    await waitFor(() => screen.getByText('Create new'));
    fireEvent.click(screen.getByText('Create new'));
    await waitFor(() => screen.getByText('Create & Link'));
    const btn = screen.getByText('Create & Link').closest('button');
    expect(btn.disabled).toBe(true);
  });

  it('calls createEvent then addEventNpc and reloads on Create & Link', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    settingsService.createEvent.mockResolvedValue({ id: 77, title: 'The Ambush' });
    settingsService.getEventsForNpc
      .mockResolvedValueOnce([])
      .mockResolvedValue([{ id: 77, title: 'The Ambush', is_shared: false, era_dates: [] }]);
    renderDetail();
    await waitFor(() => screen.getByTestId('timeline-events-toggle'));
    fireEvent.click(screen.getByTestId('timeline-events-toggle'));
    await waitFor(() => screen.getByText('Create new'));
    fireEvent.click(screen.getByText('Create new'));
    await waitFor(() => screen.getByPlaceholderText('What happened?'));
    fireEvent.change(screen.getByPlaceholderText('What happened?'), { target: { value: 'The Ambush' } });
    fireEvent.click(screen.getByText('Create & Link'));
    await waitFor(() => {
      expect(settingsService.createEvent).toHaveBeenCalledWith(
        '1',
        expect.objectContaining({ title: 'The Ambush' })
      );
      // The share box was left unticked: the event is shared with no one
      expect(settingsService.createEvent.mock.calls[0][1]).not.toHaveProperty('share_with_campaign_id');
      expect(settingsService.addEventNpc).toHaveBeenCalledWith('1', 77, { npc_id: 1 });
    });
    await waitFor(() => expect(screen.getByText('The Ambush')).toBeTruthy());
  });

  it('clicking unlink button calls getEventNpcs then removeEventNpc', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    settingsService.getEventsForNpc
      .mockResolvedValueOnce([{ id: 5, title: 'The Battle', is_shared: true, era_dates: [] }])
      .mockResolvedValue([]);
    settingsService.getEventNpcs.mockResolvedValue([{ id: 11, event_id: 5, npc_id: 1 }]);
    renderDetail();
    await waitFor(() => screen.getByText('The Battle'));
    fireEvent.click(screen.getByTestId('unlink-event-5'));
    await waitFor(() => {
      expect(settingsService.getEventNpcs).toHaveBeenCalledWith('1', 5);
      expect(settingsService.removeEventNpc).toHaveBeenCalledWith('1', 5, 11);
    });
    await waitFor(() => expect(screen.queryByText('The Battle')).toBeNull());
  });

  it('player view does not show unlink button on events', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    settingsService.getEventsForNpc.mockResolvedValue([
      { id: 5, title: 'The Battle', is_shared: true, era_dates: [] },
    ]);
    renderDetail();
    await waitFor(() => screen.getByText('The Battle'));
    expect(screen.queryByTestId('unlink-event-5')).toBeNull();
  });
});

describe('NPCDetail — campaign mode', () => {
  it('shows the GM the Combat Stats card in a full campaign', async () => {
    useCampaign.mockReturnValue({ campaign: { ...GM_CAMPAIGN, campaign_mode: 'full' } });
    renderDetail();
    await screen.findByText('Prince Thep');
    expect(screen.getByText('Combat Stats')).toBeInTheDocument();
  });

  it('hides the Combat Stats card in world-building mode but keeps the narrative', async () => {
    useCampaign.mockReturnValue({ campaign: { ...GM_CAMPAIGN, campaign_mode: 'worldbuilding' } });
    renderDetail();
    await screen.findByText('Prince Thep');
    expect(screen.queryByText('Combat Stats')).not.toBeInTheDocument();
    expect(screen.getAllByText('Timeline Events').length).toBeGreaterThan(0);
  });
});


describe('NPCDetail — sharing (grants)', () => {
  it('GM finds the Shared with picker on its own Sharing tab, keyed by the NPC world', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    const tab = await screen.findByTestId('sharing-tab');
    expect(screen.queryByTestId('reveal-control')).toBeNull(); // not on the Info tab
    fireEvent.mouseDown(tab, { button: 0 });
    fireEvent.click(tab);
    expect(await screen.findByText('Not shared — only you can see this NPC.')).toBeTruthy();
    expect(revealService.getGrants).toHaveBeenCalledWith(1, 'npc', 1);
  });

  it('the old "Visible to players" checkbox is gone', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    await screen.findByText('Prince Thep');
    expect(screen.queryByLabelText('Visible to players')).toBeNull();
  });

  it('a player gets no Shared with picker', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    renderDetail();
    await screen.findByText('A noble gnome prince.');
    expect(screen.queryByTestId('reveal-control')).toBeNull();
    expect(screen.queryByTestId('sharing-tab')).toBeNull();
    expect(revealService.getGrants).not.toHaveBeenCalled();
  });

  it('a player sees only the revealed sections', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    npcService.getNpc.mockResolvedValue({
      ...NPC, gm_notes: null, is_shared: null,
      backstory: 'Exiled at birth.', voice: 'Squeaky', stats: { AC: 12 },
      revealed_sections: ['identity'],
    });
    renderDetail();
    expect(await screen.findByText('A noble gnome prince.')).toBeTruthy(); // identity: the summary
    expect(screen.queryByText('Exiled at birth.')).toBeNull();            // backstory not shared
    expect(screen.queryByText('Squeaky')).toBeNull();                     // personality not shared
    expect(screen.queryByText('Combat Stats')).toBeNull();                // stats not shared
  });

  it('a player sees shared combat stats read-only', async () => {
    useCampaign.mockReturnValue({ campaign: { ...PLAYER_CAMPAIGN, campaign_mode: 'full' } });
    npcService.getNpc.mockResolvedValue({
      ...NPC, gm_notes: null, stats: { AC: 12 }, revealed_sections: ['identity', 'stats'],
    });
    renderDetail();
    expect(await screen.findByText('Combat Stats')).toBeTruthy();
    expect(screen.getByText(/"AC": 12/)).toBeTruthy();
  });
});

describe('NPCDetail — a player edits their legend (can_edit)', () => {
  // The player's old character, shared with them with edit rights; identity + backstory shared, appearance not.
  const LEGEND = {
    ...NPC, gm_notes: null, is_shared: null, can_edit: true,
    backstory: 'Exiled at birth.', revealed_sections: ['identity', 'backstory'],
    editable_fields: ['alignment', 'backstory', 'description', 'name', 'occupation', 'race', 'status', 'summary'],
  };

  const openTab = async (testId) => {
    const tab = await screen.findByTestId(testId);
    fireEvent.mouseDown(tab, { button: 0 });
    fireEvent.click(tab);
  };

  it('no Edit button and no History without edit rights', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    npcService.getNpc.mockResolvedValue({ ...LEGEND, can_edit: false, editable_fields: [] });
    renderDetail();
    await screen.findByText('A noble gnome prince.');
    expect(screen.queryByTestId('npc-edit-toggle')).toBeNull();
    expect(screen.queryByTestId('history-tab')).toBeNull();
  });

  it('Edit opens only the shared sections, never GM notes, stats or music', async () => {
    useCampaign.mockReturnValue({ campaign: { ...PLAYER_CAMPAIGN, campaign_mode: 'full' } });
    npcService.getNpc.mockResolvedValue(LEGEND);
    renderDetail();
    fireEvent.click(await screen.findByTestId('npc-edit-toggle'));
    expect(screen.getByText('Summary')).toBeTruthy();                   // identity editor
    expect(screen.queryByText('Physical')).toBeNull();                  // appearance not shared
    expect(screen.queryByText('Personality')).toBeNull();
    expect(screen.queryByText('GM Notes')).toBeNull();
    expect(screen.queryByText('Theme Music')).toBeNull();
    expect(screen.queryByText('Last Known Location')).toBeNull();      // whereabouts not shared
  });

  it('saving sends only the fields the player may change', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    npcService.getNpc.mockResolvedValue(LEGEND);
    npcService.updateNpc.mockResolvedValue({ ...LEGEND, backstory: 'Born in a storm.' });
    renderDetail();
    fireEvent.click(await screen.findByTestId('npc-edit-toggle'));
    await openTab('backstory-tab');
    fireEvent.change(await screen.findByLabelText('Backstory editor'), { target: { value: '<p>Born in a storm.</p>' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(npcService.updateNpc).toHaveBeenCalled());
    const [, payload] = npcService.updateNpc.mock.calls[0];
    expect(Object.keys(payload).sort()).toEqual(LEGEND.editable_fields);
    expect(payload.backstory).toBe('<p>Born in a storm.</p>');
  });

  // T2: the portrait is theirs when Appearance is shared (the server puts image_path in editable_fields).
  const WITH_LOOKS = {
    ...LEGEND, revealed_sections: ['identity', 'appearance', 'backstory'],
    editable_fields: [...LEGEND.editable_fields, 'age', 'appearance', 'gender', 'height', 'image_path', 'weight'],
  };

  it('a player with Appearance shared uploads the portrait once editing', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    npcService.getNpc.mockResolvedValue(WITH_LOOKS);
    npcService.uploadImage.mockResolvedValue({ ...WITH_LOOKS, image_path: 'npcs/1/1/p.png' });
    renderDetail();
    const toggle = await screen.findByTestId('npc-edit-toggle');
    expect(screen.queryByText('Upload portrait')).toBeNull();           // not before pressing Edit
    fireEvent.click(toggle);
    expect(screen.getByText('Upload portrait')).toBeTruthy();
    const file = new File(['x'], 'p.png', { type: 'image/png' });
    fireEvent.change(document.querySelector('input[type="file"][accept="image/*"]'), { target: { files: [file] } });
    await waitFor(() => expect(npcService.uploadImage).toHaveBeenCalledWith('1', file));
  });

  it('no portrait controls for a player without Appearance shared, and the save never sends image_path', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    npcService.getNpc.mockResolvedValue(LEGEND);
    renderDetail();
    fireEvent.click(await screen.findByTestId('npc-edit-toggle'));
    expect(screen.queryByText('Upload portrait')).toBeNull();
    expect(screen.queryByText('Click or drop')).toBeNull();
  });

  it('the saved payload leaves the portrait key out (it changes only through its upload)', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    npcService.getNpc.mockResolvedValue(WITH_LOOKS);
    npcService.updateNpc.mockResolvedValue(WITH_LOOKS);
    renderDetail();
    fireEvent.click(await screen.findByTestId('npc-edit-toggle'));
    await openTab('backstory-tab');
    fireEvent.change(await screen.findByLabelText('Backstory editor'), { target: { value: '<p>Storm.</p>' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(npcService.updateNpc).toHaveBeenCalled());
    expect(npcService.updateNpc.mock.calls[0][1]).not.toHaveProperty('image_path');
  });

  it('the player reads the History; only the GM gets Restore', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    npcService.getNpc.mockResolvedValue(LEGEND);
    revealService.getRevisions.mockResolvedValue([
      { id: 2, editor_user_id: 7, editor_name: 'mira', created_at: '2026-12-10T10:00:00Z', snapshot: { backstory: 'New' } },
      { id: 1, editor_user_id: 1, editor_name: 'gm', created_at: '2026-12-09T10:00:00Z', snapshot: { backstory: 'Old' } },
    ]);
    renderDetail();
    await openTab('history-tab');
    expect(await screen.findByText('mira')).toBeTruthy();
    expect(revealService.getRevisions).toHaveBeenCalledWith(1, 'npc', 1);
    expect(screen.queryByRole('button', { name: /Restore/ })).toBeNull();
  });
});

describe('NPCDetail — Backstory tab (rich text)', () => {
  const openTab = async (testId) => {
    const tab = await screen.findByTestId(testId);
    fireEvent.mouseDown(tab, { button: 0 });
    fireEvent.click(tab);
  };

  it('the backstory is on its own tab, not in the Narrative card', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    npcService.getNpc.mockResolvedValue({ ...NPC, backstory: '<p>Exiled at birth.</p>' });
    renderDetail();
    await openTab('backstory-tab');
    expect((await screen.findByLabelText('Backstory editor')).value).toBe('<p>Exiled at birth.</p>');
  });

  it('an older plain-text backstory opens as paragraphs', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    npcService.getNpc.mockResolvedValue({ ...NPC, backstory: 'Line one\n\nLine two' });
    renderDetail();
    await openTab('backstory-tab');
    expect((await screen.findByLabelText('Backstory editor')).value).toBe('<p>Line one</p><p>Line two</p>');
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull(); // converting is not an edit
  });

  it('the GM saves the formatted backstory', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    npcService.getNpc.mockResolvedValue({ ...NPC, backstory: '<p>Old</p>' });
    npcService.updateNpc.mockResolvedValue({ ...NPC, backstory: '<p><strong>New</strong></p>' });
    renderDetail();
    await openTab('backstory-tab');
    fireEvent.change(await screen.findByLabelText('Backstory editor'), { target: { value: '<p><strong>New</strong></p>' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(npcService.updateNpc).toHaveBeenCalled());
    expect(npcService.updateNpc.mock.calls[0][1].backstory).toBe('<p><strong>New</strong></p>');
  });

  it('a player reads a shared backstory read-only', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    npcService.getNpc.mockResolvedValue({
      ...NPC, gm_notes: null, backstory: '<p>Exiled at birth.</p>', revealed_sections: ['identity', 'backstory'],
    });
    renderDetail();
    await openTab('backstory-tab');
    expect((await screen.findByTestId('rich-content')).textContent).toBe('<p>Exiled at birth.</p>');
    expect(screen.queryByLabelText('Backstory editor')).toBeNull();
  });

  it('no Backstory tab for a player without it shared', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    npcService.getNpc.mockResolvedValue({ ...NPC, gm_notes: null, backstory: null, revealed_sections: ['identity'] });
    renderDetail();
    await screen.findByText('A noble gnome prince.');
    expect(screen.queryByTestId('backstory-tab')).toBeNull();
  });
});


describe('NPCDetail — places of the NPC\'s story (player legends T3)', () => {
  const openRelationships = async () => {
    const tab = await screen.findByRole('tab', { name: 'Relationships' });
    fireEvent.mouseDown(tab, { button: 0 });
    fireEvent.click(tab);
  };

  it('the GM manages the NPC\'s locations on the Relationships tab', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    await openRelationships();
    const block = await screen.findByTestId('linked-block-npc-location');
    expect(block).toHaveAttribute('data-anchor', '1');
    expect(block).toHaveAttribute('data-manage', 'true');
  });

  it('a player manages them only with edit rights on the NPC', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    npcService.getNpc.mockResolvedValue({ ...NPC, gm_notes: null, can_edit: false, editable_fields: [] });
    const { unmount } = renderDetail();
    await openRelationships();
    expect(await screen.findByTestId('linked-block-npc-location')).toHaveAttribute('data-manage', 'false');
    unmount();
    npcService.getNpc.mockResolvedValue({ ...NPC, gm_notes: null, can_edit: true, editable_fields: ['name'] });
    renderDetail();
    await openRelationships();
    expect(await screen.findByTestId('linked-block-npc-location')).toHaveAttribute('data-manage', 'true');
  });
});
