import { describe, expect, it } from 'vitest';
import { selectToDelete } from '../../scripts/backup-retention.mjs';

const name = (date: string, time = '120000') => `personal_suite-${date}-${time}.dump`;

describe('selectToDelete', () => {
  it('keeps everything while there are few backups', () => {
    const names = [name('20261201'), name('20261202'), name('20261203')];
    expect(selectToDelete(names)).toEqual([]);
  });

  it('keeps the newest 14 and drops older ones within the same month', () => {
    const names = Array.from({ length: 20 }, (_, i) =>
      name(`202612${String(i + 1).padStart(2, '0')}`)
    );
    const deleted: string[] = selectToDelete(names, { keepRecent: 14, keepMonthly: 1 });
    expect(deleted).toHaveLength(6);
    expect([...deleted].sort()).toEqual(names.slice(0, 6));
    expect(deleted).not.toContain(name('20261220'));
  });

  it('keeps the newest backup of each of the last months', () => {
    const names = [
      name('20260901'),
      name('20260915'),
      name('20261001'),
      name('20261020'),
      name('20261101'),
      name('20261125'),
      name('20261220'),
    ];
    const deleted: string[] = selectToDelete(names, { keepRecent: 1, keepMonthly: 3 });
    // keeps Dec 20 (newest) and the newest of Dec, Nov and Oct; September is outside 3 months
    expect([...deleted].sort()).toEqual(
      [name('20260901'), name('20260915'), name('20261001'), name('20261101')].sort()
    );
  });

  it('never touches files that are not backups', () => {
    const names = ['notes.txt', 'personal_suite-20261201-120000.dump.partial', name('20261201')];
    expect(selectToDelete(names, { keepRecent: 0, keepMonthly: 0 })).toEqual([name('20261201')]);
  });
});
