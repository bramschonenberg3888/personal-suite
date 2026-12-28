import { describe, expect, it } from 'vitest';
import { compareCounts, parseCounts } from '../../scripts/backup-helpers.mjs';

describe('parseCounts', () => {
  it('parses table|count lines', () => {
    expect(parseCounts('CostEntry|65\nDrawing|8\n')).toEqual({ CostEntry: 65, Drawing: 8 });
  });

  it('returns an empty object for no tables', () => {
    expect(parseCounts('\n')).toEqual({});
  });

  it('rejects unexpected output instead of guessing', () => {
    expect(() => parseCounts('psql: error: connection failed')).toThrow('Unexpected row count');
    expect(() => parseCounts('User|abc')).toThrow('Unexpected row count');
  });
});

describe('compareCounts', () => {
  it('reports no problems when counts match', () => {
    expect(compareCounts({ A: 1, B: 0 }, { A: 1, B: 0 })).toEqual([]);
  });

  it('reports a differing count and a missing table', () => {
    expect(compareCounts({ A: 2, B: 1 }, { A: 1 })).toEqual([
      'A: live 2, restored 1',
      'B missing in restore',
    ]);
  });

  it('ignores extra tables in the restore', () => {
    expect(compareCounts({ A: 1 }, { A: 1, B: 5 })).toEqual([]);
  });
});
