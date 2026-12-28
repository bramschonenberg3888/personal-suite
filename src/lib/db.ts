import { PrismaClient } from '@/generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { attachDatabasePool } from '@vercel/functions';
import { Pool } from 'pg';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

// Each serverless instance has its own pool, so keep it small.
export const POOL_MAX = 5;

function createClient() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: POOL_MAX,
  });

  // Lets Vercel release idle connections before it suspends the function.
  if (process.env.VERCEL) {
    attachDatabasePool(pool);
  }

  return new PrismaClient({
    adapter: new PrismaPg(pool),
    log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
  });
}

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = db;
}
