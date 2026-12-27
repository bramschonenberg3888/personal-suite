export const SIMPLICATE_STATUS = {
  synced: 'synced',
  failed: 'failed',
  // Hours were posted (simplicateHoursId is set) but the linked mileage was not
  mileageFailed: 'mileage_failed',
} as const;

interface SimplicateSyncFields {
  simplicateHoursId: string | null;
  simplicateStatus: string | null;
}

export function isFullySynced(e: SimplicateSyncFields): boolean {
  return !!e.simplicateHoursId && e.simplicateStatus !== SIMPLICATE_STATUS.mileageFailed;
}

export function isPushFailed(e: SimplicateSyncFields): boolean {
  return (
    e.simplicateStatus === SIMPLICATE_STATUS.mileageFailed ||
    (e.simplicateStatus === SIMPLICATE_STATUS.failed && !e.simplicateHoursId)
  );
}
