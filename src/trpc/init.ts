import { initTRPC, TRPCError } from '@trpc/server';
import superjson from 'superjson';
import { db } from '@/lib/db';
import { getAllowedSession, type AuthSession } from '@/lib/auth';

// All data belongs to this one user; sign-in only decides who may reach it.
export const DEFAULT_USER_ID = 'default-user';

async function ensureDefaultUser() {
  const user = await db.user.findUnique({
    where: { id: DEFAULT_USER_ID },
  });

  if (!user) {
    await db.user.create({
      data: {
        id: DEFAULT_USER_ID,
        name: 'User',
        email: 'user@personal-suite.local',
      },
    });
  }

  return DEFAULT_USER_ID;
}

export interface TRPCContext {
  db: typeof db;
  session: AuthSession | null;
  userId: string | null;
}

// session is null unless the request carries a session for AUTH_ALLOWED_EMAIL.
export async function createTRPCContext(opts: { headers: Headers }): Promise<TRPCContext> {
  const session = await getAllowedSession(opts.headers);
  const userId = session ? await ensureDefaultUser() : null;
  return { db, session, userId };
}

const t = initTRPC.context<TRPCContext>().create({
  transformer: superjson,
});

export const createTRPCRouter = t.router;
export const createCallerFactory = t.createCallerFactory;
export const baseProcedure = t.procedure;

export const protectedProcedure = t.procedure.use(async ({ ctx, next }) => {
  if (!ctx.session || !ctx.userId) {
    throw new TRPCError({ code: 'UNAUTHORIZED' });
  }
  return next({
    ctx: {
      ...ctx,
      session: ctx.session,
      userId: ctx.userId,
    },
  });
});
