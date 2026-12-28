import type { AuthSession } from '@/lib/auth';

export function makeSession(user: Partial<AuthSession['user']> = {}): AuthSession {
  const now = new Date();
  return {
    session: {
      id: 'session-id',
      token: 'session-token',
      userId: 'auth-user-id',
      expiresAt: new Date(now.getTime() + 60_000),
      createdAt: now,
      updatedAt: now,
      ipAddress: null,
      userAgent: null,
    },
    user: {
      id: 'auth-user-id',
      name: 'Allowed User',
      email: 'allowed@example.test',
      emailVerified: true,
      image: null,
      createdAt: now,
      updatedAt: now,
      ...user,
    },
  };
}
