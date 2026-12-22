import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/shared/contentScope', () => ({ useContentScope: () => ({ scope: '3', basePath: '/campaigns/3' }) }));
vi.mock('./organizationService', () => ({
  default: { getLinkedOrganizations: vi.fn(), getOrganizations: vi.fn() },
  mapEmblemUrl: (p) => `/${p}`,
}));

vi.mock('@/shared/anchorService', () => ({ default: { linkExisting: vi.fn(), unlink: vi.fn() } }));
// A native <select> stands in for the Radix one (its portal does not open in jsdom).
vi.mock('@/components/ui/select', () => ({
  Select: ({ value, onValueChange, children }) => (
    <select data-testid="pick" value={value} onChange={e => onValueChange(e.target.value)}><option value="">—</option>{children}</select>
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

import anchorService from '@/shared/anchorService';
import organizationService from './organizationService';
import LinkedOrganizations from './LinkedOrganizations';

const row = (id, extra = {}, org = {}) => ({
  id, description: null, is_shared: null, ...extra,
  organization: { id: id * 10, name: `Org ${id}`, org_type: null, image_path: null, ...org },
});
const show = (props) => render(
  <MemoryRouter><LinkedOrganizations contentType="timeline_event" contentId={8} {...props} /></MemoryRouter>);

beforeEach(() => vi.clearAllMocks());

describe('LinkedOrganizations', () => {
  it('lists each one with its page, type, how it is linked, and the GM marker when it is not shared', async () => {
    organizationService.getLinkedOrganizations.mockResolvedValue([
      row(1, { description: 'Founded here', is_shared: false }, { org_type: 'Cult', image_path: 'e.png' }),
      row(2, { is_shared: true }),
    ]);
    organizationService.getOrganizations.mockResolvedValue([]);
    const { container } = show({ canManage: true });
    expect(await screen.findByRole('link', { name: 'Org 1' })).toHaveAttribute('href', '/campaigns/3/organizations/10');
    expect(organizationService.getLinkedOrganizations).toHaveBeenCalledWith('3', 'timeline_event', 8);
    expect(screen.getByText('Cult')).toBeInTheDocument();
    expect(screen.getByText('Founded here')).toBeInTheDocument();
    expect(container.querySelector('img')).toHaveAttribute('src', '/e.png');
    expect(screen.getAllByText('Not shared')).toHaveLength(1);
  });

  it('a player sees no sharing marker', async () => {
    organizationService.getLinkedOrganizations.mockResolvedValue([row(1)]);
    show();
    await screen.findByText('Org 1');
    expect(screen.queryByText('Not shared')).toBeNull();
  });

  it("the GM's Player View leaves out the ones shared with no one", async () => {
    organizationService.getLinkedOrganizations.mockResolvedValue([row(1, { is_shared: false }), row(2, { is_shared: true })]);
    show();
    await screen.findByText('Org 2');
    expect(screen.queryByText('Org 1')).toBeNull();
  });

  it('the GM links one that is not linked yet, and unlinks', async () => {
    organizationService.getOrganizations.mockResolvedValue([{ id: 10, name: 'Org 1' }, { id: 20, name: 'Org 2' }]);
    organizationService.getLinkedOrganizations.mockResolvedValueOnce([row(1)])
      .mockResolvedValueOnce([row(1), row(2)]).mockResolvedValue([row(2)]);
    show({ canManage: true });
    const pick = await screen.findByTestId('pick');
    expect([...pick.options].map(o => o.textContent)).toEqual(['—', 'Org 2']);
    fireEvent.change(pick, { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('How the organization is linked'), { target: { value: ' Founded ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Link organization' }));
    expect(await screen.findByRole('link', { name: 'Org 2' })).toBeInTheDocument();
    expect(anchorService.linkExisting).toHaveBeenCalledWith('organization', 20, 'timeline_event', 8, 'Founded');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Unlink Org 1' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Unlink Org 1' }));
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Org 1' })).toBeNull());
    expect(anchorService.unlink).toHaveBeenCalledWith('organization', 10, 'timeline_event', 1);
  });

  it('with none, shows nothing — no heading that would hint at a hidden one', async () => {
    let loaded;
    organizationService.getLinkedOrganizations.mockReturnValue(new Promise(r => { loaded = r; }));
    const { container } = show();
    loaded([]);
    await new Promise(r => setTimeout(r));
    expect(container).toBeEmptyDOMElement();
  });

  it('says so when it cannot load', async () => {
    organizationService.getLinkedOrganizations.mockRejectedValue(new Error('x'));
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load the organizations');
  });
});
