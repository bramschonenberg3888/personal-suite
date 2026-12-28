import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { PrismaClient } from '@/generated/prisma/client';
import { makeSession } from '../helpers/auth-session';

const { mockUserFindUnique, mockUserCreate, mockGetAllowedSession } = vi.hoisted(() => ({
  mockUserFindUnique: vi.fn(),
  mockUserCreate: vi.fn(),
  mockGetAllowedSession: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  db: {
    user: {
      findUnique: mockUserFindUnique,
      create: mockUserCreate,
    },
  },
}));

vi.mock('@/lib/auth', () => ({
  getAllowedSession: mockGetAllowedSession,
}));

import {
  createCallerFactory,
  createTRPCContext,
  createTRPCRouter,
  DEFAULT_USER_ID,
  protectedProcedure,
} from '@/trpc/init';

const headers = new Headers({ cookie: 'better-auth.session_token=x' });

describe('tRPC Init', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('exports the default user id', () => {
    expect(DEFAULT_USER_ID).toBe('default-user');
  });

  describe('createTRPCContext', () => {
    it('passes the request headers to the session check', async () => {
      mockGetAllowedSession.mockResolvedValue(null);

      await createTRPCContext({ headers });

      expect(mockGetAllowedSession).toHaveBeenCalledWith(headers);
    });

    it('returns the session and default userId for an allowed session', async () => {
      const session = makeSession();
      mockGetAllowedSession.mockResolvedValue(session);
      mockUserFindUnique.mockResolvedValue({ id: DEFAULT_USER_ID, name: 'User' });

      const context = await createTRPCContext({ headers });

      expect(context.session).toBe(session);
      expect(context.userId).toBe(DEFAULT_USER_ID);
      expect(mockUserCreate).not.toHaveBeenCalled();
    });

    it('creates the default user if it does not exist', async () => {
      mockGetAllowedSession.mockResolvedValue(makeSession());
      mockUserFindUnique.mockResolvedValue(null);
      mockUserCreate.mockResolvedValue({ id: DEFAULT_USER_ID, name: 'User' });

      const context = await createTRPCContext({ headers });

      expect(context.userId).toBe(DEFAULT_USER_ID);
      expect(mockUserCreate).toHaveBeenCalledWith({
        data: {
          id: DEFAULT_USER_ID,
          name: 'User',
          email: 'user@personal-suite.local',
        },
      });
    });

    it('does not touch the database without an allowed session', async () => {
      mockGetAllowedSession.mockResolvedValue(null);

      const context = await createTRPCContext({ headers });

      expect(context.session).toBeNull();
      expect(context.userId).toBeNull();
      expect(mockUserFindUnique).not.toHaveBeenCalled();
    });

    it('propagates database errors', async () => {
      mockGetAllowedSession.mockResolvedValue(makeSession());
      mockUserFindUnique.mockRejectedValue(new Error('Database connection failed'));

      await expect(createTRPCContext({ headers })).rejects.toThrow('Database connection failed');
    });
  });

  describe('protectedProcedure', () => {
    const router = createTRPCRouter({
      whoami: protectedProcedure.query(({ ctx }) => ctx.userId),
    });
    const db = {} as PrismaClient;

    it('rejects a request without an allowed session', async () => {
      const caller = createCallerFactory(router)({ db, session: null, userId: null });

      await expect(caller.whoami()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    });

    it('runs the procedure for an allowed session', async () => {
      const caller = createCallerFactory(router)({
        db,
        session: makeSession(),
        userId: DEFAULT_USER_ID,
      });

      await expect(caller.whoami()).resolves.toBe(DEFAULT_USER_ID);
    });
  });
});
