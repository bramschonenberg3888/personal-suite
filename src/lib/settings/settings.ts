import 'server-only';
import type { db as Db } from '@/lib/db';
import { parseSettings, type Settings } from './settings-shared';

// Stored values are read field by field, so a bad or outdated one falls back to its default
export async function loadSettings(db: typeof Db, userId: string): Promise<Settings> {
  const row = await db.userSettings.findUnique({ where: { userId } });
  return parseSettings(row?.data);
}
