import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('@/shared/components/layout/MainLayout', () => ({ default: ({ children }) => <div>{children}</div> }));
vi.mock('@/campaigns/CampaignContext', () => ({ useCampaign: vi.fn() }));
vi.mock('../organizationService', () => ({
  default: { getOrganization: vi.fn(), getMembers: vi.fn(), updateOrganization: vi.fn(), uploadEmblem: vi.fn(), deleteEmblem: vi.fn(),
    deleteOrganization: vi.fn() },
  mapEmblemUrl: (p) => (p ? `/${p}` : null),
}));
// Both have their own tests; here: which piece they are given, and who gets them.
vi.mock('@/shared/components/RevealControl', () => ({
  default: ({ worldId, contentType, contentId }) => <div data-testid="reveal">{`${worldId}/${contentType}/${contentId}`}</div>,
}));
vi.mock('@/shared/components/RevisionHistory', () => ({
  default: ({ worldId, contentType, contentId, isGm, onRestored }) => (
    <div data-testid="history">
      {`${worldId}/${contentType}/${contentId}/${isGm}`}
      <button onClick={onRestored}>restored</button>
    </div>
  ),
}));

vi.mock('../MembershipBlock', () => ({
  default: ({ organizationId, worldId, rows, canManage, preview }) => (
    <div data-testid="members">{`${worldId}/${organizationId}/${rows.length}/${canManage}/${preview}`}</div>
  ),
}));

vi.mock('@/shared/anchorService', () => ({ default: { list: vi.fn() } }));
vi.mock('@/shared/components/LinkedContentBlock', () => ({
  default: ({ anchorType, anchorId, contentType, canManage, onLinksChange }) => (
    <div data-testid={`block-${contentType}`}>
      {`${anchorType}/${anchorId}/${canManage}`}
      <button onClick={() => onLinksChange([{ id: 1 }])}>link one</button>
    </div>
  ),
}));

import anchorService from '@/shared/anchorService';
import { useCampaign } from '@/campaigns/CampaignContext';
import organizationService from '../organizationService';
import OrganizationDetail from './OrganizationDetail';

const ORG = {
  id: 7, world_id: 5, name: 'The Ashen Hand', org_type: 'Resistance', status: 'secret', image_path: null,
  summary: 'Rebels', description: 'Cells of five', goals: 'Free the city', beliefs: null, methods: null,
  gm_notes: 'Led by the duke', revealed_sections: ['details', 'beliefs'], is_shared: false, can_edit: true,
  editable_fields: null, updated_at: null,
};
// What the server sends a player who was shared only Details.
const PLAYER_ORG = {
  ...ORG, goals: null, gm_notes: null, revealed_sections: ['details'], is_shared: null, can_edit: false,
  editable_fields: [],
};

const renderAs = async (userRole, org) => {
  useCampaign.mockReturnValue({ campaign: { id: 3, name: 'Lost Mines', userRole } });
  organizationService.getOrganization.mockResolvedValue(org);
  render(
    <MemoryRouter initialEntries={['/campaigns/3/organizations/7']}>
      <Routes><Route path="/campaigns/:campaignId/organizations/:organizationId" element={<OrganizationDetail />} /></Routes>
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { name: org.name });
};
// Radix tabs switch on mouseDown.
const openTab = (name) => fireEvent.mouseDown(screen.getByRole('tab', { name }), { button: 0 });
const tabNames = () => screen.queryAllByRole('tab').map(t => t.textContent);

const member = (id, type, is_secret = false) => ({ id, is_secret, person: { type, id, name: `P${id}` } });

beforeEach(() => {
  vi.clearAllMocks();
  organizationService.getMembers.mockResolvedValue([]);
  anchorService.list.mockResolvedValue([]);
});

describe('OrganizationDetail — the GM', () => {
  it('has every tab, and the sharing and history of this organization', async () => {
    await renderAs('gm', ORG);
    expect(organizationService.getOrganization).toHaveBeenCalledWith('3', '7');
    expect(tabNames()).toEqual(['Details', 'Goals & Beliefs', 'Members', 'Locations', 'Timeline', 'GM Notes', 'Sharing', 'History']);
    openTab('Sharing');
    expect(await screen.findByTestId('reveal')).toHaveTextContent('5/organization/7');
    openTab('History');
    expect(await screen.findByTestId('history')).toHaveTextContent('5/organization/7/true');
  });

  it('saves only what changed, across tabs, with an emptied field as null', async () => {
    organizationService.updateOrganization.mockResolvedValue({ ...ORG, summary: null, goals: 'Burn it' });
    await renderAs('gm', ORG);
    expect(screen.queryByTestId('organization-save-bar')).toBeNull();
    fireEvent.change(screen.getByLabelText('Summary'), { target: { value: '' } });
    openTab('Goals & Beliefs');
    fireEvent.change(await screen.findByLabelText('Goals'), { target: { value: 'Burn it' } });
    expect(screen.getByTestId('organization-save-bar')).toHaveTextContent('Unsaved: Summary, Goals');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByTestId('organization-save-bar')).toBeNull());
    expect(organizationService.updateOrganization).toHaveBeenCalledWith('3', 7, { summary: null, goals: 'Burn it' });
  });

  it('keeps the edits and says why when a save fails; Reset drops them', async () => {
    organizationService.updateOrganization.mockRejectedValue({ response: { data: { detail: 'Nope' } } });
    await renderAs('gm', ORG);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'New name' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Nope')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('New name');
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.getByLabelText('Name')).toHaveValue('The Ashen Hand');
  });

  it('cannot save a blank name', async () => {
    await renderAs('gm', ORG);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  ' } });
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('uploading an emblem keeps unsaved text', async () => {
    organizationService.uploadEmblem.mockResolvedValue({ ...ORG, image_path: 'e.png' });
    await renderAs('gm', ORG);
    fireEvent.change(screen.getByLabelText('Summary'), { target: { value: 'Half-typed' } });
    const file = new File(['x'], 'e.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('The Ashen Hand emblem file'), { target: { files: [file] } });
    expect(await screen.findByAltText('The Ashen Hand')).toHaveAttribute('src', '/e.png');
    expect(organizationService.uploadEmblem).toHaveBeenCalledWith('3', 7, file);
    expect(screen.getByLabelText('Summary')).toHaveValue('Half-typed');
  });

  it('Player View reads the sections, without notes, sharing, history or inputs', async () => {
    await renderAs('gm', ORG);
    openTab('GM Notes');
    expect(await screen.findByRole('textbox', { name: 'GM Notes' })).toHaveValue('Led by the duke');
    fireEvent.click(screen.getByRole('button', { name: 'Player View' }));
    expect(tabNames()).toEqual(['Details', 'Goals & Beliefs']);
    expect(await screen.findByText('Cells of five')).toBeInTheDocument(); // the open tab went away → the first one
    expect(screen.queryByDisplayValue('Led by the duke')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('Player View leaves out a section shared with no one (Robert, 2026-12-28)', async () => {
    await renderAs('gm', { ...ORG, is_shared: true, shared_sections: ['details'], section_fields: { beliefs: ['goals', 'beliefs', 'methods'] } });
    fireEvent.click(screen.getByRole('button', { name: 'Player View' }));
    expect(tabNames()).toEqual(['Details']);
    fireEvent.click(screen.getByRole('button', { name: 'Exit Player View' }));
    expect(tabNames()).toContain('Goals & Beliefs');
  });

  it('reloads after a restore', async () => {
    await renderAs('gm', ORG);
    openTab('History');
    organizationService.getOrganization.mockResolvedValue({ ...ORG, name: 'Old Name' });
    fireEvent.click(await screen.findByText('restored'));
    expect(await screen.findByRole('heading', { name: 'Old Name' })).toBeInTheDocument();
  });
});

describe('OrganizationDetail — a player', () => {
  it('reads only the section shared with them', async () => {
    await renderAs('player', PLAYER_ORG);
    expect(tabNames()).toEqual(['Details']);
    expect(screen.getByText('Cells of five')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByText('Upload emblem')).toBeNull();
  });

  it('with only the name shared, says nothing more is known', async () => {
    await renderAs('player', {
      ...PLAYER_ORG, org_type: null, status: null, summary: null, description: null, revealed_sections: [],
    });
    expect(tabNames()).toEqual([]);
    expect(screen.getByTestId('organization-nothing-known')).toBeInTheDocument();
  });

  it('with edit rights, edits exactly the fields the server lists once they press Edit', async () => {
    organizationService.updateOrganization.mockResolvedValue(PLAYER_ORG);
    await renderAs('player', {
      ...PLAYER_ORG, goals: 'Free the city', revealed_sections: ['beliefs'], org_type: null, status: null,
      summary: null, description: null, can_edit: true, editable_fields: ['beliefs', 'goals', 'methods', 'name'],
    });
    expect(tabNames()).toEqual(['Goals & Beliefs', 'Locations', 'Timeline', 'History']);
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(tabNames()).toEqual(['Details', 'Goals & Beliefs', 'Locations', 'Timeline', 'History']);
    expect(await screen.findByLabelText('Name')).toBeInTheDocument();
    expect(screen.queryByLabelText('Summary')).toBeNull();
    expect(screen.queryByText('Upload emblem')).toBeNull();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ash' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(organizationService.updateOrganization).toHaveBeenCalledWith('3', 7, { name: 'Ash' }));
  });

  it('its maker deletes it after a confirm; a refusal is shown', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    organizationService.deleteOrganization.mockRejectedValue({ response: { data: { detail: 'ask the GM to delete it' } } });
    await renderAs('player', { ...PLAYER_ORG, can_delete: true });
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(organizationService.deleteOrganization).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('ask the GM');
    expect(organizationService.deleteOrganization).toHaveBeenCalledWith('3', 7);
    confirm.mockRestore();
  });

  it('a hidden one shows the refusal', async () => {
    useCampaign.mockReturnValue({ campaign: { id: 3, userRole: 'player' } });
    organizationService.getOrganization.mockRejectedValue({
      response: { data: { detail: 'This organization is not visible to you' } },
    });
    render(
      <MemoryRouter initialEntries={['/campaigns/3/organizations/7']}>
        <Routes><Route path="/campaigns/:campaignId/organizations/:organizationId" element={<OrganizationDetail />} /></Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('not visible to you');
  });
});

describe('OrganizationDetail — members', () => {
  it('the GM manages them; Player View shows the tab only when a member is not secret', async () => {
    organizationService.getMembers.mockResolvedValue([member(1, 'npc', true)]);
    await renderAs('gm', ORG);
    openTab('Members');
    expect(await screen.findByTestId('members')).toHaveTextContent('5/7/1/true/false');
    fireEvent.click(screen.getByRole('button', { name: 'Player View' }));
    expect(tabNames()).toEqual(['Details', 'Goals & Beliefs']);
  });

  it('a player with members shown to them reads the tab, also with edit rights; with none there is no tab', async () => {
    organizationService.getMembers.mockResolvedValue([member(1, 'npc')]);
    await renderAs('player', { ...PLAYER_ORG, can_edit: true, editable_fields: ['name'] });
    expect(tabNames()).toEqual(['Details', 'Members', 'Locations', 'Timeline', 'History']);
    openTab('Members');
    expect(await screen.findByTestId('members')).toHaveTextContent('5/7/1/false/false');
  });

  it('character members make no tab in a world-building campaign', async () => {
    organizationService.getMembers.mockResolvedValue([member(1, 'character')]);
    useCampaign.mockReturnValue({ campaign: { id: 3, userRole: 'player', campaign_mode: 'worldbuilding' } });
    organizationService.getOrganization.mockResolvedValue(PLAYER_ORG);
    render(
      <MemoryRouter initialEntries={['/campaigns/3/organizations/7']}>
        <Routes><Route path="/campaigns/:campaignId/organizations/:organizationId" element={<OrganizationDetail />} /></Routes>
      </MemoryRouter>,
    );
    await screen.findByRole('heading', { name: PLAYER_ORG.name });
    expect(tabNames()).toEqual(['Details']);
  });
});

describe('OrganizationDetail — places and events', () => {
  const only = (contentType) => anchorService.list.mockImplementation(
    async (anchor, id, type) => (type === contentType ? [{ id: 1 }] : []));

  it('the GM manages both; one linked here keeps its tab in Player View, read-only', async () => {
    await renderAs('gm', ORG);
    openTab('Timeline');
    expect(await screen.findByTestId('block-timeline_event')).toHaveTextContent('organization/7/true');
    openTab('Locations');
    expect(await screen.findByTestId('block-location')).toHaveTextContent('organization/7/true');
    fireEvent.click(screen.getByText('link one'));
    fireEvent.click(screen.getByRole('button', { name: 'Player View' }));
    expect(tabNames()).toEqual(['Details', 'Goals & Beliefs', 'Locations']);
    expect(screen.getByTestId('block-location')).toHaveTextContent('organization/7/false');
  });

  it('a player gets a tab only for what they can see linked', async () => {
    only('timeline_event');
    await renderAs('player', PLAYER_ORG);
    expect(anchorService.list).toHaveBeenCalledWith('organization', '7', 'location');
    expect(tabNames()).toEqual(['Details', 'Timeline']);
    openTab('Timeline');
    expect(await screen.findByTestId('block-timeline_event')).toHaveTextContent('organization/7/false');
  });

  it('a player with edit rights manages them', async () => {
    await renderAs('player', { ...PLAYER_ORG, can_edit: true, editable_fields: ['name'] });
    openTab('Locations');
    expect(await screen.findByTestId('block-location')).toHaveTextContent('organization/7/true');
  });
});
