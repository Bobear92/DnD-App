import { useState } from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

vi.mock('./organizationService', () => ({
  default: {
    getOrganizations: vi.fn(), getMemberships: vi.fn(), addMember: vi.fn(), updateMember: vi.fn(), removeMember: vi.fn(),
    reorderMembers: vi.fn(),
  },
  mapEmblemUrl: (p) => (p ? `/${p}` : null),
}));
vi.mock('@/npcs/npcService', () => ({ default: { getNpcs: vi.fn() } }));
vi.mock('@/characters/characterService', () => ({ default: { getWorldCharacters: vi.fn() } }));
vi.mock('@/shared/contentScope', () => ({ useContentScope: vi.fn() }));
vi.mock('@/campaigns/CampaignContext', () => ({ useCampaign: vi.fn() }));
// A native <select> stands in for the Radix one (its portal does not open in jsdom).
vi.mock('@/components/ui/select', () => ({
  Select: ({ value, onValueChange, children }) => (
    <select data-testid="pick" value={value} onChange={e => onValueChange(e.target.value)}>
      <option value="">—</option>{children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }) => <>{children}</>,
  SelectItem: ({ value, children }) => <option value={value}>{children}</option>,
}));
// The search picker likewise: a native <select> of its options (SearchSelect.test.jsx covers the real one).
vi.mock('@/shared/components/SearchSelect', async (importOriginal) => ({
  ...(await importOriginal()),
  default: ({ value, onValueChange, options }) => (
    <select data-testid="pick" value={value} onChange={e => onValueChange(e.target.value)}>
      <option value="">—</option>{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  ),
}));

import { useCampaign } from '@/campaigns/CampaignContext';
import characterService from '@/characters/characterService';
import npcService from '@/npcs/npcService';
import { useContentScope } from '@/shared/contentScope';
import anchorService from '@/shared/anchorService';
import organizationService from './organizationService';
import MembershipBlock, { PersonOrganizations } from './MembershipBlock';

vi.mock('@/shared/anchorService', () => ({ default: { create: vi.fn() } }));

const ORG = { id: 7, name: 'The Ashen Hand', org_type: null, image_path: null };
const npc = (id, name) => ({ type: 'npc', id, name, image_path: null, campaign_id: null });
const row = (id, person, fields = {}) => (
  { id, role: null, is_secret: false, gm_note: null, organization: ORG, person, ...fields });
const MIRA = row(1, npc(10, 'Mira'), { role: 'Leader', gm_note: 'Wavering' });
const PIP = row(2, { type: 'character', id: 20, name: 'Pip', image_path: null, campaign_id: 3 }, { is_secret: true });
const QUILL = row(3, { type: 'character', id: 30, name: 'Quill', image_path: null, campaign_id: 4 });

function Members({ rows: initial, ...props }) {
  const [rows, setRows] = useState(initial);
  return (
    <MemoryRouter>
      <MembershipBlock side="organization" organizationId={7} worldId={5} rows={rows} onChange={setRows} {...props} />
    </MemoryRouter>
  );
}
const names = () => screen.getAllByRole('link').map(a => a.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  useContentScope.mockReturnValue({ scope: '3', isWorld: false, isGm: true, basePath: '/campaigns/3' });
  useCampaign.mockReturnValue({ campaign: { id: 3 } });
  npcService.getNpcs.mockResolvedValue([{ id: 10, name: 'Mira' }, { id: 11, name: 'Tomas' }]);
  characterService.getWorldCharacters.mockResolvedValue({ success: true, data: {
    characters: [{ id: 20, name: 'Pip', campaign_id: 3 }, { id: 40, name: 'Old Wren', campaign_id: 3, superseded_by_id: 41 },
      { id: 41, name: 'Wren', campaign_id: 4 }],
    campaigns: [{ id: 3, name: 'North' }, { id: 4, name: 'South' }],
  } });
});

describe('MembershipBlock — an organization\'s members', () => {
  it('links each person to their page, with role, note and Secret mark', () => {
    render(<Members rows={[MIRA, PIP, QUILL]} canManage />);
    expect(screen.getByRole('link', { name: 'Mira' })).toHaveAttribute('href', '/campaigns/3/npcs/10');
    expect(screen.getByRole('link', { name: 'Pip' })).toHaveAttribute('href', '/campaigns/3/characters/20');
    expect(screen.getByRole('link', { name: 'Quill' })).toHaveAttribute('href', '/worlds/5/campaigns/4/characters/30');
    expect(screen.getByText('Leader')).toBeInTheDocument();
    expect(screen.getByText('GM note: Wavering')).toBeInTheDocument();
    expect(within(screen.getByTestId('membership-2')).getByText('Secret')).toBeInTheDocument();
    expect(within(screen.getByTestId('membership-1')).queryByText('Secret')).toBeNull();
  });

  it('offers people who are not members yet, never an older version, and adds one', async () => {
    const added = row(9, npc(11, 'Tomas'), { role: 'Spy', is_secret: true });
    organizationService.addMember.mockResolvedValue(added);
    render(<Members rows={[MIRA, PIP]} canManage />);
    fireEvent.click(screen.getByRole('button', { name: 'Add member' }));
    const pick = await screen.findByTestId('pick');
    expect([...pick.options].map(o => o.textContent)).toEqual(['—', 'Wren (character, South)', 'Tomas']);
    expect(screen.getByRole('checkbox')).not.toBeChecked(); // a new member starts visible
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
    fireEvent.change(pick, { target: { value: 'npc:11' } });
    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'Spy' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByRole('link', { name: 'Tomas' })).toBeInTheDocument();
    expect(organizationService.addMember).toHaveBeenCalledWith('3', 7, {
      person_type: 'npc', person_id: 11, role: 'Spy', gm_note: '', is_secret: true,
    });
    expect(screen.queryByTestId('membership-add-form')).toBeNull();
  });

  it('reveals a secret member and edits a role', async () => {
    organizationService.updateMember.mockResolvedValueOnce({ ...PIP, is_secret: false })
      .mockResolvedValueOnce({ ...MIRA, role: 'Founder' });
    render(<Members rows={[MIRA, PIP]} canManage />);
    fireEvent.click(screen.getByRole('button', { name: 'Reveal Pip' }));
    expect(await screen.findByRole('button', { name: 'Make Pip secret' })).toBeInTheDocument();
    expect(organizationService.updateMember).toHaveBeenCalledWith('3', 7, 2, { is_secret: false });
    fireEvent.click(screen.getByRole('button', { name: 'Edit Mira' }));
    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'Founder' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save member' }));
    expect(await screen.findByText('Founder')).toBeInTheDocument();
    expect(organizationService.updateMember).toHaveBeenLastCalledWith('3', 7, 1, { role: 'Founder', gm_note: 'Wavering' });
  });

  it('moves a member up with the whole new order; the ends cannot move further', async () => {
    organizationService.reorderMembers.mockResolvedValue([PIP, MIRA, QUILL]);
    render(<Members rows={[MIRA, PIP, QUILL]} canManage />);
    expect(screen.getByRole('button', { name: 'Move Mira up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move Quill down' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Move Pip up' }));
    await waitFor(() => expect(names()).toEqual(['Pip', 'Mira', 'Quill']));
    expect(organizationService.reorderMembers).toHaveBeenCalledWith('3', 7, [2, 1, 3]);
  });

  it('removes only after a confirm, and says why when that fails', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    organizationService.removeMember.mockRejectedValueOnce({ response: { data: { detail: 'Nope' } } }).mockResolvedValue();
    render(<Members rows={[MIRA, PIP]} canManage />);
    const remove = () => fireEvent.click(screen.getByRole('button', { name: 'Remove Mira' }));
    remove();
    expect(organizationService.removeMember).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    remove();
    expect(await screen.findByText('Nope')).toBeInTheDocument();
    expect(names()).toEqual(['Mira', 'Pip']);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove Mira' })).toBeEnabled());
    remove();
    await waitFor(() => expect(names()).toEqual(['Pip']));
    confirm.mockRestore();
  });

  it('Player View hides secret members, notes and controls', () => {
    render(<Members rows={[MIRA, PIP]} canManage={false} preview />);
    expect(names()).toEqual(['Mira']);
    expect(screen.queryByText(/Wavering/)).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('a world-building campaign neither lists nor offers characters, and a move keeps them in the order', async () => {
    useCampaign.mockReturnValue({ campaign: { id: 3, campaign_mode: 'worldbuilding' } });
    const tomas = row(4, npc(11, 'Tomas'));
    organizationService.reorderMembers.mockResolvedValue([tomas, PIP, MIRA]);
    render(<Members rows={[MIRA, PIP, tomas]} canManage />);
    expect(names()).toEqual(['Mira', 'Tomas']);
    fireEvent.click(screen.getByRole('button', { name: 'Move Tomas up' }));
    await waitFor(() => expect(names()).toEqual(['Tomas', 'Mira']));
    expect(organizationService.reorderMembers).toHaveBeenCalledWith('3', 7, [4, 2, 1]);
    fireEvent.click(screen.getByRole('button', { name: 'Add member' }));
    expect(await screen.findByText('No other person to add.')).toBeInTheDocument();
    expect(characterService.getWorldCharacters).not.toHaveBeenCalled();
  });
});

describe('PersonOrganizations', () => {
  const renderPerson = (props) => render(
    <MemoryRouter><PersonOrganizations personType="npc" personId={10} {...props} /></MemoryRouter>);

  it('the GM adds the person to an organization from their page', async () => {
    organizationService.getMemberships.mockResolvedValue([MIRA]);
    organizationService.getOrganizations.mockResolvedValue([ORG, { id: 8, name: 'A Council' }]);
    organizationService.addMember.mockResolvedValue(row(5, MIRA.person, { organization: { ...ORG, id: 8, name: 'A Council' } }));
    renderPerson({ canManage: true });
    expect(await screen.findByRole('link', { name: 'The Ashen Hand' })).toHaveAttribute('href', '/campaigns/3/organizations/7');
    expect(organizationService.getMemberships).toHaveBeenCalledWith('3', 'npc', 10);
    expect(screen.queryByRole('button', { name: /Move/ })).toBeNull(); // the order is the organization's
    fireEvent.click(screen.getByRole('button', { name: 'Add organization' }));
    const pick = await screen.findByTestId('pick');
    expect([...pick.options].map(o => o.textContent)).toEqual(['—', 'A Council']);
    fireEvent.change(pick, { target: { value: 'organization:8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(names()).toEqual(['A Council', 'The Ashen Hand']));
    expect(organizationService.addMember).toHaveBeenCalledWith('3', 8, {
      person_type: 'npc', person_id: 10, role: '', gm_note: '', is_secret: false,
    });
  });

  it('the owner of a secret member reads it, marked Secret, with no controls', async () => {
    useContentScope.mockReturnValue({ scope: '3', isWorld: false, isGm: false, basePath: '/campaigns/3' });
    organizationService.getMemberships.mockResolvedValue([PIP]);
    renderPerson({ personType: 'character', personId: 20, canManage: false });
    expect(await screen.findByText('Secret')).toBeInTheDocument();
    expect(screen.getByText('Only you and the GM can see this.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('the owner makes one from the sheet, and it is listed', async () => {
    useContentScope.mockReturnValue({ scope: '3', isWorld: false, isGm: false, basePath: '/campaigns/3' });
    organizationService.getMemberships.mockResolvedValueOnce([]).mockResolvedValue([row(1, PIP.person, { role: 'Founder' })]);
    anchorService.create.mockRejectedValueOnce({ response: { data: { detail: 'This campaign has ended' } } }).mockResolvedValue({});
    renderPerson({ personType: 'character', personId: 20, canManage: false, canCreate: true });
    fireEvent.click(await screen.findByRole('button', { name: 'Create organization' }));
    expect(screen.queryByTestId('memberships-person')).toBeNull();
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Name *'), { target: { value: ' The Ashen Hand ' } });
    fireEvent.change(screen.getByLabelText(/role/), { target: { value: 'Founder' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This campaign has ended');
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(await screen.findByRole('link', { name: 'The Ashen Hand' })).toBeInTheDocument();
    expect(anchorService.create).toHaveBeenLastCalledWith('character', 20, 'organization', { name: 'The Ashen Hand' }, 'Founder');
    expect(screen.queryByTestId('create-organization-form')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add organization' })).toBeNull();
  });

  it('shows a player nothing at all when there is nothing to show', async () => {
    let resolve;
    organizationService.getMemberships.mockReturnValue(new Promise(r => { resolve = r; }));
    const { container } = renderPerson({ canManage: false });
    resolve([]);
    await waitFor(() => expect(organizationService.getMemberships).toHaveBeenCalled());
    await new Promise(r => setTimeout(r, 0));
    expect(container).toBeEmptyDOMElement();
  });

  it('says so when they cannot be loaded', async () => {
    organizationService.getMemberships.mockRejectedValue(new Error('down'));
    renderPerson({ canManage: true });
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load the organizations');
  });
});
