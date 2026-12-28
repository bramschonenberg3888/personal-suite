import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const poolInstances: unknown[] = [];
const poolOptions: Array<Record<string, unknown>> = [];
const attachDatabasePool = vi.fn();

vi.mock('pg', () => ({
  Pool: class {
    constructor(options: Record<string, unknown>) {
      poolOptions.push(options);
      poolInstances.push(this);
    }
  },
}));
vi.mock('@prisma/adapter-pg', () => ({ PrismaPg: class {} }));
vi.mock('@/generated/prisma/client', () => ({ PrismaClient: class {} }));
vi.mock('@vercel/functions', () => ({ attachDatabasePool }));

describe('db pool', () => {
  beforeEach(() => {
    vi.resetModules();
    poolInstances.length = 0;
    poolOptions.length = 0;
    attachDatabasePool.mockClear();
    delete (globalThis as { prisma?: unknown }).prisma;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('caps the pool size', async () => {
    vi.stubEnv('VERCEL', '');
    const { POOL_MAX } = await import('@/lib/db');

    expect(poolOptions).toHaveLength(1);
    expect(poolOptions[0].max).toBe(POOL_MAX);
    expect(POOL_MAX).toBe(5);
  });

  it('does not attach the pool outside Vercel', async () => {
    vi.stubEnv('VERCEL', '');
    await import('@/lib/db');

    expect(attachDatabasePool).not.toHaveBeenCalled();
  });

  it('attaches the pool on Vercel', async () => {
    vi.stubEnv('VERCEL', '1');
    await import('@/lib/db');

    expect(attachDatabasePool).toHaveBeenCalledTimes(1);
    expect(attachDatabasePool).toHaveBeenCalledWith(poolInstances[0]);
  });
});
