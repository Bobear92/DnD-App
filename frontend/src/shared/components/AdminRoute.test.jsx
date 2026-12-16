import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

vi.mock('../../auth/AuthContext', () => ({ useAuth: vi.fn() }));

import { useAuth } from '../../auth/AuthContext';
import AdminRoute from './AdminRoute';

function renderAdmin() {
  return render(
    <MemoryRouter initialEntries={['/admin']}>
      <Routes>
        <Route path="/login" element={<div>Login Page</div>} />
        <Route path="/campaigns" element={<div>Your Worlds</div>} />
        <Route path="/admin" element={<AdminRoute><div>Admin Inbox</div></AdminRoute>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('AdminRoute', () => {
  it('renders nothing while auth is loading', () => {
    useAuth.mockReturnValue({ user: null, loading: true });
    const { container } = renderAdmin();
    expect(container).toBeEmptyDOMElement();
  });

  it('sends a logged-out visitor to /login', () => {
    useAuth.mockReturnValue({ user: null, loading: false });
    renderAdmin();
    expect(screen.getByText('Login Page')).toBeInTheDocument();
  });

  it('sends a logged-in non-admin (a GM included) back to /campaigns', () => {
    useAuth.mockReturnValue({ user: { id: 2, username: 'gm', is_admin: false }, loading: false });
    renderAdmin();
    expect(screen.getByText('Your Worlds')).toBeInTheDocument();
    expect(screen.queryByText('Admin Inbox')).toBeNull();
  });

  it('renders the page for the admin', () => {
    useAuth.mockReturnValue({ user: { id: 1, username: 'robert', is_admin: true }, loading: false });
    renderAdmin();
    expect(screen.getByText('Admin Inbox')).toBeInTheDocument();
  });
});
