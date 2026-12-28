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
    getPlayerRelationships: vi.fn(),
    getCampaignDetails: vi.fn(),
    deleteNpc: vi.fn(),
    updateNpc: vi.fn(),
    uploadImage: vi.fn(),
    deleteImage: vi.fn(),
  },
  mapNpcImageUrl: (p) => (p ? `/uploads/${p}` : null),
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
// The organizations block has its own tests; here we only check where it sits and who may manage it.
vi.mock('@/organizations/MembershipBlock', () => ({
  PersonOrganizations: ({ personType, personId, canManage, preview }) => (
    <div data-testid="person-organizations">{`${personType}/${personId}/${canManage}/${preview}`}</div>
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

// Every link of an NPC (events, places, NPCs, organizations, sessions) is on its Links tab (Robert, 2026-12-21).
async function openLinks() {
  const tab = await screen.findByRole('tab', { name: 'Links' });
  fireEvent.mouseDown(tab, { button: 0 });
  fireEvent.click(tab);
}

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

describe('NPCDetail — the GM\'s Player View (Robert, 2026-12-28)', () => {
  const SECTION_FIELDS = {
    identity: ['race', 'occupation', 'alignment', 'status', 'summary'], backstory: ['description', 'backstory'],
    whereabouts: ['last_known_location_id', 'last_seen_notes'],
  };
  const open = async (npc) => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    npcService.getNpc.mockResolvedValue({ ...NPC, can_edit: true, backstory: '<p>Secretly a spy</p>', section_fields: SECTION_FIELDS, ...npc });
    renderDetail();
    fireEvent.click(await screen.findByRole('button', { name: 'Player View' }));
  };
  const tabNames = () => screen.getAllByRole('tab').map(t => t.textContent);

  it('leaves out a section shared with no one, and the GM-only tabs', async () => {
    await open({ shared_sections: ['identity'] });
    expect(tabNames()).toEqual(['Info', 'Links']);
    expect(screen.getByText('A noble gnome prince.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Exit Player View' }));
    expect(tabNames()).toContain('Backstory');
  });

  it('shows it once shared, and hides an unshared race', async () => {
    await open({ shared_sections: ['backstory'] });
    expect(tabNames()).toEqual(['Info', 'Backstory', 'Links']);
    expect(screen.queryByText('A noble gnome prince.')).toBeNull();
    expect(screen.queryByText(/Gnome/)).toBeNull();
  });

  it('an open GM-only tab falls back to Info', async () => {
    await open({ shared_sections: ['identity'] });
    fireEvent.click(screen.getByRole('button', { name: 'Exit Player View' }));
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Sharing' }), { button: 0 });
    fireEvent.click(screen.getByRole('button', { name: 'Player View' }));
    expect(screen.getByRole('tab', { name: 'Info' })).toHaveAttribute('aria-selected', 'true');
  });

  it('says so when the NPC is shared with no one', async () => {
    await open({ is_shared: false, shared_sections: [] });
    expect(screen.getByText(/no player can open this page/)).toBeInTheDocument();
  });

  it('never names a last known location no player can see', async () => {
    locationService.getLocations.mockResolvedValue([{ id: 5, name: 'Secret Cave', is_shared: false }]);
    await open({ shared_sections: ['whereabouts'], last_known_location_id: 5 });
    expect(screen.queryByText('Secret Cave')).toBeNull();
    expect(screen.queryByTestId('npc-whereabouts')).toBeNull();
  });
});

describe('NPCDetail — Sessions card', () => {
  it('GM view always shows Sessions card — empty state when no sessions', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    sessionService.listSessions.mockResolvedValue([]);
    renderDetail();
    await openLinks();
    await waitFor(() => expect(screen.getByText('Sessions')).toBeTruthy());
    expect(screen.getByText('No session notes linked to this NPC.')).toBeTruthy();
  });

  it('GM view shows session titles with number prefix', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    sessionService.listSessions.mockResolvedValue([
      { id: 10, session_number: 18, title: 'Orc Princeling', is_shared: true, real_world_date: '2024-01-21' },
    ]);
    renderDetail();
    await openLinks();
    await waitFor(() => expect(screen.getByText(/Orc Princeling/)).toBeTruthy());
    expect(screen.getByText(/#18/)).toBeTruthy();
  });

  it('GM view shows a Not shared badge on a session shared with no one', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    sessionService.listSessions.mockResolvedValue([
      { id: 11, session_number: null, title: 'Hidden Session', is_shared: false, real_world_date: null },
    ]);
    renderDetail();
    await openLinks();
    await waitFor(() => expect(screen.getByText('Hidden Session')).toBeTruthy());
    expect(within(screen.getByText('Hidden Session').closest('div')).getByText('Not shared')).toBeTruthy();
  });

  it('player view hides Sessions card when no sessions', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    sessionService.listSessions.mockResolvedValue([]);
    renderDetail();
    await openLinks();
    await waitFor(() => expect(screen.getByText('Prince Thep')).toBeTruthy());
    expect(screen.queryByText('Sessions')).toBeNull();
  });

  it('player view shows Sessions card when sessions exist', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    sessionService.listSessions.mockResolvedValue([
      { id: 10, session_number: 18, title: 'Orc Princeling', is_shared: true, real_world_date: null },
    ]);
    renderDetail();
    await openLinks();
    await waitFor(() => expect(screen.getByText(/Orc Princeling/)).toBeTruthy());
  });
});

describe('NPCDetail — events of the NPC\'s story (player legends T4)', () => {
  it('the GM manages them through the shared block — no event form of the page\'s own', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    await openLinks();
    const block = await screen.findByTestId('linked-block-npc-timeline_event');
    expect(block).toHaveAttribute('data-anchor', '1');
    expect(block).toHaveAttribute('data-manage', 'true');
    expect(screen.queryByTestId('timeline-events-toggle')).not.toBeInTheDocument();
  });

  it('a player manages them only with edit rights on the NPC (their legend)', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    npcService.getNpc.mockResolvedValue({ ...NPC, gm_notes: null, can_edit: false, editable_fields: [] });
    const { unmount } = renderDetail();
    await openLinks();
    expect(await screen.findByTestId('linked-block-npc-timeline_event')).toHaveAttribute('data-manage', 'false');
    unmount();
    npcService.getNpc.mockResolvedValue({ ...NPC, gm_notes: null, can_edit: true, editable_fields: ['name'] });
    renderDetail();
    await openLinks();
    expect(await screen.findByTestId('linked-block-npc-timeline_event')).toHaveAttribute('data-manage', 'true');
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
    expect(screen.getByRole('tab', { name: 'Links' })).toBeInTheDocument();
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


describe('NPCDetail — places and people of the NPC\'s story (player legends T3, T5)', () => {
  it('one Links tab holds every link: events, places, NPCs, organizations and sessions', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    await openLinks();
    for (const contentType of ['timeline_event', 'location', 'npc']) {
      const block = await screen.findByTestId(`linked-block-npc-${contentType}`);
      expect(block).toHaveAttribute('data-anchor', '1');
      expect(block).toHaveAttribute('data-manage', 'true');
    }
    expect(screen.getByTestId('person-organizations')).toBeInTheDocument();
    expect(screen.getByText('Sessions')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Relationships' })).toBeNull();
  });

  it('none of them clutter the Info tab', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    await screen.findByTestId('npc-whereabouts');
    expect(screen.queryByTestId('linked-block-npc-timeline_event')).toBeNull();
    expect(screen.queryByTestId('linked-block-npc-location')).toBeNull();
  });

  it('whereabouts and theme music are separate cards, not one "Location & Media"', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    expect(await screen.findByTestId('npc-whereabouts')).toHaveTextContent('Last Known Location');
    const music = screen.getByTestId('npc-theme-music');
    expect(music).toHaveTextContent('Upload audio');
    expect(music).not.toHaveTextContent('Last Known Location');
    expect(screen.queryByText('Location & Media')).toBeNull();
  });

  it('the NPC relationships are the block — no relationship dialog of its own (T5)', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    renderDetail();
    await openLinks();
    await screen.findByTestId('linked-block-npc-npc');
    expect(screen.queryByRole('button', { name: /Add Relationship/ })).toBeNull();
  });

  it('lists its organizations, which only the GM manages', async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    const { unmount } = renderDetail();
    await openLinks();
    expect(await screen.findByTestId('person-organizations')).toHaveTextContent('npc/1/true/false');
    unmount();
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    npcService.getNpc.mockResolvedValue({ ...NPC, gm_notes: null, can_edit: true, editable_fields: ['name'] });
    renderDetail();
    await openLinks();
    expect(await screen.findByTestId('person-organizations')).toHaveTextContent('npc/1/false/false');
  });

  it('a player manages them only with edit rights on the NPC', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    npcService.getNpc.mockResolvedValue({ ...NPC, gm_notes: null, can_edit: false, editable_fields: [] });
    const { unmount } = renderDetail();
    await openLinks();
    expect(await screen.findByTestId('linked-block-npc-location')).toHaveAttribute('data-manage', 'false');
    unmount();
    npcService.getNpc.mockResolvedValue({ ...NPC, gm_notes: null, can_edit: true, editable_fields: ['name'] });
    renderDetail();
    await openLinks();
    expect(await screen.findByTestId('linked-block-npc-location')).toHaveAttribute('data-manage', 'true');
    expect(screen.getByTestId('linked-block-npc-npc')).toHaveAttribute('data-manage', 'true');
  });
});


describe('NPCDetail — a player deletes an NPC they made (player legends T5)', () => {
  it('shows Delete only when the server says can_delete, and deletes after a confirm', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    npcService.getNpc.mockResolvedValue({ ...NPC, gm_notes: null, can_edit: true, can_delete: true,
      editable_fields: ['name'] });
    npcService.deleteNpc.mockResolvedValue();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderDetail();
    fireEvent.click(await screen.findByTestId('npc-delete'));
    await waitFor(() => expect(npcService.deleteNpc).toHaveBeenCalledWith(NPC.id));
    window.confirm.mockRestore();
  });

  it('no Delete without can_delete, nor for the GM (who deletes from the list)', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    npcService.getNpc.mockResolvedValue({ ...NPC, gm_notes: null, can_edit: true, can_delete: false,
      editable_fields: ['name'] });
    const { unmount } = renderDetail();
    await screen.findByTestId('npc-edit-toggle');
    expect(screen.queryByTestId('npc-delete')).toBeNull();
    unmount();
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    npcService.getNpc.mockResolvedValue({ ...NPC, can_delete: true });
    renderDetail();
    await screen.findByText('A noble gnome prince.');
    expect(screen.queryByTestId('npc-delete')).toBeNull();
  });
});

describe('NPCDetail — clicking the portrait enlarges it (Robert, 2026-12-17)', () => {
  it('opens the portrait large, for a player too', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    npcService.getNpc.mockResolvedValue({ ...NPC, image_path: 'npcs/1/1/p.png' });
    renderDetail();
    fireEvent.click(await screen.findByTestId('npc-portrait'));
    const big = await screen.findByAltText('Prince Thep portrait, enlarged');
    expect(big).toHaveAttribute('src', '/uploads/npcs/1/1/p.png');
  });

  it("the GM's click on a portrait enlarges it rather than opening the file picker", async () => {
    useCampaign.mockReturnValue({ campaign: GM_CAMPAIGN });
    npcService.getNpc.mockResolvedValue({ ...NPC, image_path: 'npcs/1/1/p.png' });
    const pick = vi.spyOn(HTMLInputElement.prototype, 'click');
    renderDetail();
    fireEvent.click(await screen.findByTestId('npc-portrait'));
    expect(await screen.findByAltText('Prince Thep portrait, enlarged')).toBeInTheDocument();
    expect(pick).not.toHaveBeenCalled();
    pick.mockRestore();
  });

  it('no portrait, nothing to enlarge', async () => {
    useCampaign.mockReturnValue({ campaign: PLAYER_CAMPAIGN });
    renderDetail();
    fireEvent.click(await screen.findByTestId('npc-portrait'));
    expect(screen.queryByAltText(/portrait, enlarged/)).toBeNull();
  });
});
