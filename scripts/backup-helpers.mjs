// One query for all public tables: prints "table|rowcount" lines.
export const COUNTS_SQL = `select tablename || '|' || (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', schemaname, tablename), false, true, '')))[1]::text from pg_tables where schemaname = 'public' order by tablename`;

export function parseCounts(text) {
  const counts = {};
  for (const line of text.split('\n').filter((l) => l.trim())) {
    const match = line.trim().match(/^([A-Za-z0-9_]+)\|(\d+)$/);
    if (!match) throw new Error(`Unexpected row count line: ${line}`);
    counts[match[1]] = Number(match[2]);
  }
  return counts;
}

export function compareCounts(live, restored) {
  const problems = [];
  for (const [table, count] of Object.entries(live)) {
    if (!(table in restored)) problems.push(`${table} missing in restore`);
    else if (restored[table] !== count)
      problems.push(`${table}: live ${count}, restored ${restored[table]}`);
  }
  return problems;
}
