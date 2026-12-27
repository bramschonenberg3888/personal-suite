import { describe, it, expect } from 'vitest';
import { planSync, SyncGuardError } from '@/lib/finance/sync';

const remote = (...ids: string[]) => ids.map((id) => ({ id }));
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);

describe('planSync', () => {
  it('upserts everything from Notion and deletes only rows Notion no longer has', () => {
    const plan = planSync(ids(10), remote(...ids(9), 'new'));
    expect(plan.toDelete).toEqual(['p9']);
    expect(plan.toUpsert.map((e) => e.id)).toEqual([...ids(9), 'new']);
  });

  it('allows a first sync into an empty table', () => {
    const plan = planSync([], remote('a', 'b'));
    expect(plan.toDelete).toEqual([]);
    expect(plan.toUpsert).toHaveLength(2);
  });

  it('allows an empty Notion result when there is nothing local', () => {
    expect(planSync([], [])).toEqual({ toDelete: [], toUpsert: [] });
  });

  it('refuses when Notion returns nothing but local rows exist', () => {
    expect(() => planSync(ids(5), [])).toThrow(SyncGuardError);
    expect(() => planSync(ids(5), [])).toThrow(/no entries/);
  });

  it('refuses to delete more than 20% of local rows', () => {
    expect(() => planSync(ids(10), remote(...ids(7)))).toThrow(/delete 3 of 10/);
  });

  it('allows deleting exactly 20%', () => {
    expect(planSync(ids(10), remote(...ids(8))).toDelete).toEqual(['p8', 'p9']);
  });

  it('runs anyway with force', () => {
    expect(planSync(ids(5), [], { force: true }).toDelete).toEqual(ids(5));
    expect(planSync(ids(10), remote('p0'), { force: true }).toDelete).toHaveLength(9);
  });
});
