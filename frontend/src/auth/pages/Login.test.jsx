import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

// ── Mocks ────────────────────────────────────────────────────────────────────

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock('../authService', () => ({
  PASSWORD_MIN_LENGTH: 8,
  default: {
    login: vi.fn(),
    getCurrentUser: vi.fn(),
    register: vi.fn(),
    signupCodeRequired: vi.fn(),
  },
}));

const mockSetUser = vi.fn();
vi.mock('../AuthContext', () => ({
  useAuth: () => ({ setUser: mockSetUser }),
}));

import authService from '../authService';
import Login from './Login';

// ── Helpers ──────────────────────────────────────────────────────────────────

function renderLogin(initialEntries = ['/login']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <Login />
    </MemoryRouter>
  );
}

const FAKE_USER = { id: 1, email: 'gm@dnd.com', username: 'gm' };

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  authService.signupCodeRequired.mockResolvedValue(false);
});

// ── The app's name ───────────────────────────────────────────────────────────

describe('Login — the app name', () => {
  it('shows the name and the tagline', () => {
    renderLogin();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Called to the Fire');
    expect(screen.getByText("Come sit by the fire, and let's tell stories together.")).toBeInTheDocument();
  });
});

// ── Login tests ──────────────────────────────────────────────────────────────

describe('Login — successful login', () => {
  beforeEach(() => {
    authService.login.mockResolvedValue({
      success: true,
      data: { access_token: 'tok' },
    });
    authService.getCurrentUser.mockResolvedValue({
      success: true,
      data: FAKE_USER,
    });
  });

  it('calls authService.login with email and password', async () => {
    renderLogin();
    await userEvent.type(screen.getByLabelText(/email/i), 'gm@dnd.com');
    await userEvent.type(screen.getByLabelText(/password/i), 'password123');
    await userEvent.click(screen.getByRole('button', { name: /enter the realm/i }));

    await waitFor(() => expect(authService.login).toHaveBeenCalledWith({
      email: 'gm@dnd.com',
      password: 'password123',
    }));
  });

  it('calls setUser from AuthContext — not just localStorage', async () => {
    // This test specifically guards against the regression where Login only
    // wrote to localStorage but never called setUser, leaving AuthContext.user
    // null and causing ProtectedRoute to bounce the user back to /login.
    renderLogin();
    await userEvent.type(screen.getByLabelText(/email/i), 'gm@dnd.com');
    await userEvent.type(screen.getByLabelText(/password/i), 'password123');
    await userEvent.click(screen.getByRole('button', { name: /enter the realm/i }));

    await waitFor(() => expect(mockSetUser).toHaveBeenCalledWith(FAKE_USER));
  });

  it('navigates to /campaigns when no campaign is stored', async () => {
    renderLogin();
    await userEvent.type(screen.getByLabelText(/email/i), 'gm@dnd.com');
    await userEvent.type(screen.getByLabelText(/password/i), 'password123');
    await userEvent.click(screen.getByRole('button', { name: /enter the realm/i }));

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/campaigns'));
  });

  it('navigates to the campaign dashboard when a campaign is stored', async () => {
    localStorage.setItem('selectedCampaign', JSON.stringify({ id: 7, name: 'Test Campaign' }));
    renderLogin();
    await userEvent.type(screen.getByLabelText(/email/i), 'gm@dnd.com');
    await userEvent.type(screen.getByLabelText(/password/i), 'password123');
    await userEvent.click(screen.getByRole('button', { name: /enter the realm/i }));

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/campaigns/7/dashboard'));
  });
});

describe('Login — failed login', () => {
  it('shows the error message and does not navigate', async () => {
    authService.login.mockResolvedValue({
      success: false,
      error: 'Invalid credentials',
    });

    renderLogin();
    await userEvent.type(screen.getByLabelText(/email/i), 'bad@dnd.com');
    await userEvent.type(screen.getByLabelText(/password/i), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: /enter the realm/i }));

    await waitFor(() => expect(screen.getByText('Invalid credentials')).toBeInTheDocument());
    expect(mockSetUser).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('shows error when getCurrentUser fails after login', async () => {
    authService.login.mockResolvedValue({ success: true, data: { access_token: 'tok' } });
    authService.getCurrentUser.mockResolvedValue({ success: false, error: 'Server error' });

    renderLogin();
    await userEvent.type(screen.getByLabelText(/email/i), 'gm@dnd.com');
    await userEvent.type(screen.getByLabelText(/password/i), 'password123');
    await userEvent.click(screen.getByRole('button', { name: /enter the realm/i }));

    await waitFor(() => expect(screen.getByText('Failed to load user data')).toBeInTheDocument());
    expect(mockSetUser).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

// ── Register tests ───────────────────────────────────────────────────────────

describe('Login — registration', () => {
  beforeEach(() => {
    authService.register.mockResolvedValue({ success: true });
    authService.login.mockResolvedValue({ success: true, data: { access_token: 'tok' } });
    authService.getCurrentUser.mockResolvedValue({ success: true, data: FAKE_USER });
  });

  it('switches to register mode when "Create an account" is clicked', async () => {
    renderLogin();
    await userEvent.click(screen.getByRole('button', { name: /create an account/i }));
    expect(screen.getByLabelText(/username/i)).toBeInTheDocument();
  });

  it('calls setUser and navigates after successful registration', async () => {
    renderLogin();
    await userEvent.click(screen.getByRole('button', { name: /create an account/i }));
    await userEvent.type(screen.getByLabelText(/email/i), 'new@dnd.com');
    await userEvent.type(screen.getByLabelText(/username/i), 'newplayer');
    await userEvent.type(screen.getByLabelText(/password/i), 'password123');
    await userEvent.click(screen.getByRole('button', { name: /begin your journey/i }));

    await waitFor(() => expect(mockSetUser).toHaveBeenCalledWith(FAKE_USER));
    expect(mockNavigate).toHaveBeenCalledWith('/campaigns');
  });

  it('refuses a password under 8 characters without calling the API (post-deploy T2)', async () => {
    renderLogin();
    await userEvent.click(screen.getByRole('button', { name: /create an account/i }));
    expect(screen.getByText('At least 8 characters.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/email/i), 'new@dnd.com');
    await userEvent.type(screen.getByLabelText(/username/i), 'newplayer');
    const pw = screen.getByLabelText(/password/i);
    expect(pw).toHaveAttribute('minLength', '8');
    await userEvent.type(pw, 'short12');
    fireEvent.submit(pw.closest('form'));
    expect(await screen.findByText('Password must be at least 8 characters')).toBeInTheDocument();
    expect(authService.register).not.toHaveBeenCalled();
  });

  it('the login form has no length rule (existing short passwords still sign in)', () => {
    renderLogin();
    expect(screen.getByLabelText(/password/i)).not.toHaveAttribute('minLength');
    expect(screen.queryByText('At least 8 characters.')).toBeNull();
  });

  it('shows error on registration failure', async () => {
    authService.register.mockResolvedValue({ success: false, error: 'Email already taken' });

    renderLogin();
    await userEvent.click(screen.getByRole('button', { name: /create an account/i }));
    await userEvent.type(screen.getByLabelText(/email/i), 'taken@dnd.com');
    await userEvent.type(screen.getByLabelText(/username/i), 'someone');
    await userEvent.type(screen.getByLabelText(/password/i), 'password123');
    await userEvent.click(screen.getByRole('button', { name: /begin your journey/i }));

    await waitFor(() => expect(screen.getByText('Email already taken')).toBeInTheDocument());
    expect(mockSetUser).not.toHaveBeenCalled();
  });
});

describe('Login — sign-up code (production-ready T6)', () => {
  async function fillRegister() {
    await userEvent.type(screen.getByLabelText(/email/i), 'new@dnd.com');
    await userEvent.type(screen.getByLabelText(/username/i), 'newplayer');
    await userEvent.type(screen.getByLabelText(/password/i), 'password123');
  }
  const submit = () => userEvent.click(screen.getByRole('button', { name: /begin your journey/i }));

  beforeEach(() => {
    authService.register.mockResolvedValue({ success: true });
    authService.login.mockResolvedValue({ success: true, data: { access_token: 'tok' } });
    authService.getCurrentUser.mockResolvedValue({ success: true, data: FAKE_USER });
  });

  it('asks for the code when the server needs one, and sends it', async () => {
    authService.signupCodeRequired.mockResolvedValue(true);
    renderLogin();
    await userEvent.click(screen.getByRole('button', { name: /create an account/i }));
    const code = await screen.findByLabelText(/sign-up code/i);
    expect(code).toBeRequired();
    await fillRegister();
    await userEvent.type(code, 'Dragon-42');
    await submit();
    await waitFor(() => expect(authService.register).toHaveBeenCalledWith({
      email: 'new@dnd.com', username: 'newplayer', password: 'password123', signup_code: 'Dragon-42',
    }));
  });

  it('has no code field and sends no code when sign-up is open', async () => {
    renderLogin();
    await userEvent.click(screen.getByRole('button', { name: /create an account/i }));
    await fillRegister();
    await submit();
    await waitFor(() => expect(authService.register).toHaveBeenCalledWith({
      email: 'new@dnd.com', username: 'newplayer', password: 'password123',
    }));
    expect(screen.queryByLabelText(/sign-up code/i)).toBeNull();
  });

  it('never shows the code field on the login form', async () => {
    authService.signupCodeRequired.mockResolvedValue(true);
    renderLogin();
    // Prove the answer has arrived (the register form shows the field) before asserting login does not.
    await userEvent.click(screen.getByRole('button', { name: /create an account/i }));
    await screen.findByLabelText(/sign-up code/i);
    await userEvent.click(screen.getByRole('button', { name: /login here/i }));
    expect(screen.queryByLabelText(/sign-up code/i)).toBeNull();
  });

  it('shows the field after a refusal when the server could not be asked first, keeping what was typed', async () => {
    authService.register.mockResolvedValue({
      success: false, codeRequired: true, error: 'You need a sign-up code to create an account.',
    });
    renderLogin();
    await userEvent.click(screen.getByRole('button', { name: /create an account/i }));
    await fillRegister();
    await submit();
    expect(await screen.findByLabelText(/sign-up code/i)).toBeInTheDocument();
    expect(screen.getByText('You need a sign-up code to create an account.')).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toHaveValue('new@dnd.com');
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe('Login — expired session (shared API client sends ?expired=1)', () => {
  it('explains why the user is back at the login page', () => {
    renderLogin(['/login?expired=1']);
    expect(screen.getByTestId('session-expired')).toHaveTextContent('Your session expired');
  });

  it('shows nothing extra on a normal visit', () => {
    renderLogin();
    expect(screen.queryByTestId('session-expired')).toBeNull();
  });
});

describe('Login — forgot password link (T4)', () => {
  it('is offered on the login form only', async () => {
    renderLogin();
    expect(screen.getByRole('link', { name: /forgot password/i })).toHaveAttribute('href', '/forgot-password');
    await userEvent.click(screen.getByRole('button', { name: /create an account/i }));
    expect(screen.queryByRole('link', { name: /forgot password/i })).toBeNull();
  });
});
