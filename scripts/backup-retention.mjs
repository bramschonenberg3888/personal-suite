export const BACKUP_PATTERN = /^personal_suite-(\d{6})\d{2}-\d{6}\.dump$/;

// Keeps the newest `keepRecent` backups plus the newest one of each of the last `keepMonthly` months.
export function selectToDelete(names, { keepRecent = 14, keepMonthly = 6 } = {}) {
  const backups = names
    .filter((n) => BACKUP_PATTERN.test(n))
    .sort()
    .reverse();
  const keep = new Set(backups.slice(0, keepRecent));

  const months = [...new Set(backups.map((n) => n.match(BACKUP_PATTERN)[1]))].slice(0, keepMonthly);
  for (const month of months) {
    keep.add(backups.find((n) => n.match(BACKUP_PATTERN)[1] === month));
  }
  return backups.filter((n) => !keep.has(n));
}
