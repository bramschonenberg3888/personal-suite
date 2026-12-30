import { Client, isFullDataSource, isFullDatabase } from '@notionhq/client';
import { env } from '@/env';

export const NOTION_API_VERSION = '2025-09-03';

export function getNotionClient(): Client {
  if (!env.NOTION_API_KEY) {
    throw new Error('NOTION_API_KEY is not configured');
  }
  return new Client({ auth: env.NOTION_API_KEY, notionVersion: NOTION_API_VERSION });
}

const dataSourceIdCache = new Map<string, string>();

// Since API 2025-09-03 a database holds data sources; rows and schema live on the data source
export async function getDataSourceId(notion: Client, databaseId: string): Promise<string> {
  const cached = dataSourceIdCache.get(databaseId);
  if (cached) return cached;

  const database = await notion.databases.retrieve({ database_id: databaseId });
  const dataSourceId = isFullDatabase(database) ? database.data_sources[0]?.id : undefined;
  if (!dataSourceId) {
    throw new Error('Unable to access the database. Make sure it is shared with your integration.');
  }

  dataSourceIdCache.set(databaseId, dataSourceId);
  return dataSourceId;
}

export async function getDataSourceProperties(
  notion: Client,
  databaseId: string
): Promise<Record<string, { type: string }> | null> {
  const dataSource = await notion.dataSources.retrieve({
    data_source_id: await getDataSourceId(notion, databaseId),
  });
  return isFullDataSource(dataSource) ? dataSource.properties : null;
}
