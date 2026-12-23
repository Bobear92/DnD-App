import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

// The real Sidebar and Header (MainLayout.test.jsx stubs them to test the context healing): these tests are about the
// phone drawer, responsive T2 (docs/tickets/responsive-design.md).
vi.mock('../../../auth/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('../../../campaigns/CampaignContext', () => ({ useCampaign: vi.fn() }));
vi.mock('../../../campaigns/campaignService', () => ({ default: { getCampaignById: vi.fn() } }));

import { useAuth } from '../../../auth/AuthContext';
import { useCampaign } from '../../../campaigns/CampaignContext';
import campaignService from '../../../campaigns/campaignService';
import MainLayout from './MainLayout';

const USER = { id: 42, email: 'gm@dnd.com', username: 'gm' };
const CAMPAIGN = { id: 3, name: 'Yaara', created_by: USER.id, userRole: 'gm', campaign_mode: 'full' };

function renderLayout() {
  return render(
    <MemoryRouter initialEntries={['/campaigns/3/dashboard']}>
      <Routes>
        <Route path="/campaigns/:campaignId/*" element={<MainLayout><div>page content</div></MainLayout>} />
        <Route path="/campaigns" element={<div>campaign list</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

// hidden: the open modal marks the rest of the page aria-hidden, the desktop sidebar included.
const linkNames = (root) => within(root).getAllByRole('link', { hidden: true }).map(a => a.textContent.trim());

beforeEach(() => {
  vi.clearAllMocks();
  useAuth.mockReturnValue({ user: USER, logout: vi.fn() });
  useCampaign.mockReturnValue({ campaign: CAMPAIGN, enterCampaign: vi.fn() });
  campaignService.getCampaignById.mockResolvedValue({ success: true, data: CAMPAIGN });
});

describe('MainLayout — phone drawer', () => {
  it('starts closed, with a menu button in the header', () => {
    renderLayout();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open menu' })).toBeInTheDocument();
  });

  it('opens from the menu button with the same links as the desktop sidebar', async () => {
    const user = userEvent.setup();
    renderLayout();
    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    const drawer = await screen.findByRole('dialog');
    expect(linkNames(drawer)).toEqual(linkNames(screen.getByTestId('desktop-sidebar')));
    expect(linkNames(drawer)).toContain('Session Notes');
  });

  it('has no collapse toggle inside the drawer', async () => {
    const user = userEvent.setup();
    renderLayout();
    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).queryByRole('button', { name: /collapse sidebar/i })).not.toBeInTheDocument();
  });

  it('closes when a link is tapped, and the page changes', async () => {
    const user = userEvent.setup();
    renderLayout();
    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    const drawer = await screen.findByRole('dialog');
    await user.click(within(drawer).getByRole('link', { name: 'Switch Campaign' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText('campaign list')).toBeInTheDocument();
  });

  it('closes when the link tapped is the page already open', async () => {
    const user = userEvent.setup();
    renderLayout();
    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    const drawer = await screen.findByRole('dialog');
    await user.click(within(drawer).getByRole('link', { name: 'Dashboard' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('MainLayout — breakpoints', () => {
  // jsdom applies no CSS, so the breakpoint split is pinned by its classes; the Playwright sweep checks the result.
  it('hides the desktop sidebar below md and the menu button from md up', () => {
    renderLayout();
    expect(screen.getByTestId('desktop-sidebar')).toHaveClass('hidden', 'md:flex');
    expect(screen.getByRole('button', { name: 'Open menu' })).toHaveClass('md:hidden');
  });

  it('uses the dynamic viewport height, which the iPhone address bar does not cover', () => {
    const { container } = renderLayout();
    expect(container.firstChild).toHaveClass('h-dvh');
    expect(container.firstChild).not.toHaveClass('h-screen');
  });

  it('makes the header controls at least 40px to tap', () => {
    renderLayout();
    expect(screen.getByRole('button', { name: 'Open menu' })).toHaveClass('w-10', 'h-10');
    expect(screen.getByRole('button', { name: 'Account menu' })).toHaveClass('h-10');
  });

  it('leaves room below the page to scroll its last button clear of the floating Feedback button (T6)', () => {
    renderLayout();
    const main = screen.getByTestId('main-scroll');
    expect(main.tagName).toBe('MAIN');
    expect(main).toHaveClass('overflow-auto', 'pb-16');
  });
});
