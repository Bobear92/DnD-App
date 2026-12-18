import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => ({
  ...await vi.importActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));
vi.mock('@/shared/components/layout/MainLayout', () => ({ default: ({ children }) => <div>{children}</div> }));
vi.mock('@/campaigns/CampaignContext', () => ({ useCampaign: vi.fn() }));
vi.mock('../organizationService', () => ({
  default: { getOrganizations: vi.fn(), createOrganization: vi.fn(), deleteOrganization: vi.fn() },
  mapEmblemUrl: (p) => (p ? `/${p}` : null),
}));

import { useCampaign } from '@/campaigns/CampaignContext';
import organizationService from '../organizationService';
import OrganizationList from './OrganizationList';

const ORGS = [
  { id: 1, name: 'The Ashen Hand', org_type: 'Resistance', status: 'secret', summary: 'Rebels', is_shared: false },
  { id: 2, name: 'City Council', org_type: 'Council', status: 'active', summary: null, is_shared: true, image_path: 'c.png' },
];

const renderAs = (userRole) => {
  useCampaign.mockReturnValue({ campaign: { id: 3, name: 'Lost Mines', userRole } });
  return render(
    <MemoryRouter initialEntries={['/campaigns/3/organizations']}>
      <Routes><Route path="/campaigns/:campaignId/organizations" element={<OrganizationList />} /></Routes>
    </MemoryRouter>,
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  organizationService.getOrganizations.mockResolvedValue(ORGS);
});
afterEach(() => vi.restoreAllMocks());

describe('OrganizationList', () => {
  it('lists them with type, status, emblem and whether each is shared', async () => {
    renderAs('gm');
    expect(await screen.findByText('The Ashen Hand')).toBeInTheDocument();
    expect(organizationService.getOrganizations).toHaveBeenCalledWith('3');
    expect(screen.getByText('Resistance')).toBeInTheDocument();
    expect(screen.getByText('Secret')).toBeInTheDocument();
    expect(screen.getByAltText('City Council emblem')).toHaveAttribute('src', '/c.png');
    expect(screen.getByTestId('organization-shared-1')).toHaveAttribute('title', 'Not shared with anyone');
    expect(screen.getByTestId('organization-shared-2')).toHaveAttribute('title', 'Shared with players');
  });

  it('a card opens its page', async () => {
    renderAs('gm');
    fireEvent.click(await screen.findByText('City Council'));
    expect(mockNavigate).toHaveBeenCalledWith('/campaigns/3/organizations/2');
  });

  it('search matches name, type and summary', async () => {
    renderAs('gm');
    await screen.findByText('City Council');
    const search = screen.getByLabelText('Search organizations');
    fireEvent.change(search, { target: { value: 'rebels' } });
    expect(screen.getByText('The Ashen Hand')).toBeInTheDocument();
    expect(screen.queryByText('City Council')).toBeNull();
    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(screen.getByText('No matching organizations')).toBeInTheDocument();
  });

  it('Player View keeps only what is shared, with no controls', async () => {
    renderAs('gm');
    await screen.findByText('The Ashen Hand');
    fireEvent.click(screen.getByRole('button', { name: 'Player View' }));
    expect(screen.queryByText('The Ashen Hand')).toBeNull();
    expect(screen.getByText('City Council')).toBeInTheDocument();
    expect(screen.queryByLabelText('Delete City Council')).toBeNull();
    expect(screen.queryByText('New Organization')).toBeNull();
  });

  it('a player gets no create, delete, sharing marker or Player View', async () => {
    organizationService.getOrganizations.mockResolvedValue([{ ...ORGS[1], is_shared: null }]);
    renderAs('player');
    await screen.findByText('City Council');
    expect(screen.queryByText('New Organization')).toBeNull();
    expect(screen.queryByLabelText('Delete City Council')).toBeNull();
    expect(screen.queryByTestId('organization-shared-2')).toBeNull();
    expect(screen.queryByText('Player View')).toBeNull();
  });

  it('creates one and opens it', async () => {
    organizationService.createOrganization.mockResolvedValue({ id: 9 });
    renderAs('gm');
    await screen.findByText('City Council');
    fireEvent.click(screen.getByText('New Organization'));
    expect(screen.getByRole('button', { name: 'Create Organization' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Name *'), { target: { value: ' Thieves Guild ' } });
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'Guild' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Organization' }));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/campaigns/3/organizations/9'));
    expect(organizationService.createOrganization).toHaveBeenCalledWith('3', {
      name: 'Thieves Guild', org_type: 'Guild', status: 'active', summary: null,
    });
  });

  it('deletes only after a confirm, without opening the card', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    organizationService.deleteOrganization.mockResolvedValue();
    renderAs('gm');
    fireEvent.click(await screen.findByLabelText('Delete City Council'));
    expect(organizationService.deleteOrganization).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByLabelText('Delete City Council'));
    await waitFor(() => expect(screen.queryByText('City Council')).toBeNull());
    expect(organizationService.deleteOrganization).toHaveBeenCalledWith('3', 2);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('says when loading failed, not that there are none', async () => {
    organizationService.getOrganizations.mockRejectedValue(new Error('down'));
    renderAs('gm');
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load organizations');
    expect(screen.queryByText('No organizations yet')).toBeNull();
  });
});
