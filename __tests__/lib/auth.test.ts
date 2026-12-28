import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeSession } from '../helpers/auth-session';

const { mockGetSession, mockEnv } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockEnv: {
    BETTER_AUTH_SECRET: 'unit-test-secret-unit-test-secret-1234',
    BETTER_AUTH_URL: 'http://localhost:3088',
    AUTH_GOOGLE_ID: 'google-id',
    AUTH_GOOGLE_SECRET: 'google-secret',
    AUTH_ALLOWED_EMAIL: 'Allowed@Example.test' as string | undefined,
  },
}));

vi.mock('@/env', () => ({ env: mockEnv }));
vi.mock('better-auth', () => ({
  betterAuth: () => ({ api: { getSession: mockGetSession } }),
}));

import { getAllowedSession, isAllowedUser } from '@/lib/auth';

const headers = new Headers();

describe('isAllowedUser', () => {
  it('accepts the allowed email case-insensitively when verified', () => {
    expect(
      isAllowedUser({ email: 'allowed@example.test', emailVerified: true }, 'ALLOWED@example.test')
    ).toBe(true);
  });

  it('rejects another email', () => {
    expect(
      isAllowedUser({ email: 'someone@example.test', emailVerified: true }, 'allowed@example.test')
    ).toBe(false);
  });

  it('rejects an unverified email', () => {
    expect(
      isAllowedUser({ email: 'allowed@example.test', emailVerified: false }, 'allowed@example.test')
    ).toBe(false);
  });

  it('rejects when there is no user or no allowed email', () => {
    expect(isAllowedUser(null, 'allowed@example.test')).toBe(false);
    expect(isAllowedUser({ email: 'allowed@example.test', emailVerified: true }, undefined)).toBe(
      false
    );
  });
});

describe('getAllowedSession', () => {
  beforeEach(() => {
    mockGetSession.mockReset();
    mockEnv.AUTH_ALLOWED_EMAIL = 'Allowed@Example.test';
  });

  it('returns the session for the allowed, verified account', async () => {
    const session = makeSession({ email: 'allowed@example.test' });
    mockGetSession.mockResolvedValue(session);

    await expect(getAllowedSession(headers)).resolves.toBe(session);
    expect(mockGetSession).toHaveBeenCalledWith({ headers });
  });

  it('returns null for a valid session of another account', async () => {
    mockGetSession.mockResolvedValue(makeSession({ email: 'someone-else@example.test' }));

    await expect(getAllowedSession(headers)).resolves.toBeNull();
  });

  it('returns null when the email is not verified', async () => {
    mockGetSession.mockResolvedValue(
      makeSession({ email: 'allowed@example.test', emailVerified: false })
    );

    await expect(getAllowedSession(headers)).resolves.toBeNull();
  });

  it('returns null without a session', async () => {
    mockGetSession.mockResolvedValue(null);

    await expect(getAllowedSession(headers)).resolves.toBeNull();
  });

  it('refuses everyone when AUTH_ALLOWED_EMAIL is not set', async () => {
    mockEnv.AUTH_ALLOWED_EMAIL = undefined;
    mockGetSession.mockResolvedValue(makeSession({ email: 'allowed@example.test' }));

    await expect(getAllowedSession(headers)).resolves.toBeNull();
  });
});
