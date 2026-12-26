import { describe, it, expect, vi, beforeEach } from 'vitest';

const { api } = vi.hoisted(() => ({ api: { get: vi.fn(), post: vi.fn() } }));
vi.mock('@/lib/apiClient', () => ({ createApiClient: () => api }));

import authService, { errorText, PASSWORD_MIN_LENGTH } from './authService';

beforeEach(() => vi.clearAllMocks());

const err = (detail) => ({ response: { data: { detail } } });

describe('errorText — always hands the UI a string (a 422 list used to crash the login page)', () => {
  it('passes a string detail through', () => {
    expect(errorText(err('Invalid email or password'), 'x')).toBe('Invalid email or password');
  });

  it('joins a FastAPI validation list into its messages', () => {
    const detail = [
      { type: 'string_too_short', loc: ['body', 'password'], msg: 'String should have at least 8 characters' },
      { type: 'value_error', loc: ['body', 'email'], msg: 'value is not a valid email address' },
    ];
    expect(errorText(err(detail), 'x')).toBe(
      'String should have at least 8 characters; value is not a valid email address',
    );
  });

  it('falls back when there is no usable detail', () => {
    expect(errorText(err(undefined), 'Login failed')).toBe('Login failed');
    expect(errorText(err([]), 'Login failed')).toBe('Login failed');
    expect(errorText(err([{}]), 'Login failed')).toBe('Login failed');
    expect(errorText({}, 'Login failed')).toBe('Login failed');
    expect(errorText(undefined, 'Login failed')).toBe('Login failed');
  });

  it('mirrors the backend password minimum', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(8);
  });
});

describe('sign-up code (production-ready T6)', () => {
  it('signupCodeRequired reads the server answer, and is false when the server cannot be asked', async () => {
    api.get.mockResolvedValueOnce({ data: { code_required: true } });
    expect(await authService.signupCodeRequired()).toBe(true);
    expect(api.get).toHaveBeenCalledWith('/signup');
    api.get.mockResolvedValueOnce({ data: { code_required: false } });
    expect(await authService.signupCodeRequired()).toBe(false);
    api.get.mockRejectedValueOnce(new Error('network'));
    expect(await authService.signupCodeRequired()).toBe(false);
  });

  it('register flags codeRequired on a 403 only', async () => {
    const refuse = (status, detail) => api.post.mockRejectedValueOnce({ response: { status, data: { detail } } });
    refuse(403, "That sign-up code isn't right.");
    expect(await authService.register({})).toEqual({
      success: false, error: "That sign-up code isn't right.", codeRequired: true,
    });
    refuse(400, 'Username already taken');
    expect((await authService.register({})).codeRequired).toBe(false);
  });
});
