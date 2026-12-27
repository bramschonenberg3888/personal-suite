export const MAX_DELETE_RATIO = 0.2;

export class SyncGuardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SyncGuardError';
  }
}

export interface SyncPlan<T> {
  toDelete: string[];
  toUpsert: T[];
}

export function planSync<T extends { id: string }>(
  localIds: readonly string[],
  remoteEntries: readonly T[],
  options: { force?: boolean } = {}
): SyncPlan<T> {
  const remoteIds = new Set(remoteEntries.map((e) => e.id));
  const toDelete = localIds.filter((id) => !remoteIds.has(id));

  if (!options.force) {
    if (remoteEntries.length === 0 && localIds.length > 0) {
      throw new SyncGuardError(
        `Notion returned no entries, but ${localIds.length} exist locally. Nothing was changed.`
      );
    }
    if (toDelete.length > localIds.length * MAX_DELETE_RATIO) {
      throw new SyncGuardError(
        `This sync would delete ${toDelete.length} of ${localIds.length} local entries (more than ${
          MAX_DELETE_RATIO * 100
        }%). Nothing was changed.`
      );
    }
  }

  return { toDelete, toUpsert: [...remoteEntries] };
}
