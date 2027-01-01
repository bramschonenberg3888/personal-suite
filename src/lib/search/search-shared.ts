// Pure helpers with no Prisma import, so browser code can use them too.
export const MAX_QUERY_WORDS = 6;

export interface SnippetParts {
  before: string;
  match: string;
  after: string;
}

// Lower-cased words of the query; every one of them must match (AND)
export function tokenize(query: string): string[] {
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, MAX_QUERY_WORDS)
    .map((t) => t.slice(0, 80));
}

export function matchTokens(text: string, tokens: string[]): boolean {
  const lower = text.toLowerCase();
  return tokens.length > 0 && tokens.every((t) => lower.includes(t));
}

// Title beats body: prefix of the title > all words in the title > some words in the title > body only.
// Returns null when a word appears in neither.
export function scoreItem(
  item: { title: string; body?: string | null },
  tokens: string[]
): number | null {
  if (tokens.length === 0) return null;
  const title = item.title.toLowerCase();
  const all = `${title}\n${(item.body ?? '').toLowerCase()}`;
  if (!tokens.every((t) => all.includes(t))) return null;

  const inTitle = tokens.filter((t) => title.includes(t)).length;
  if (title.startsWith(tokens.join(' '))) return 400;
  if (title.startsWith(tokens[0]) && inTitle === tokens.length) return 300;
  if (inTitle === tokens.length) return 200;
  return 100 + inTitle * 10;
}

// Highest score first; the newer item wins a tie
export function rankItems<T extends { title: string; body?: string | null; updatedAt?: Date }>(
  items: T[],
  tokens: string[]
): T[] {
  return items
    .map((item) => ({ item, score: scoreItem(item, tokens) }))
    .filter((r): r is { item: T; score: number } => r.score !== null)
    .sort(
      (a, b) =>
        b.score - a.score || (b.item.updatedAt?.getTime() ?? 0) - (a.item.updatedAt?.getTime() ?? 0)
    )
    .map((r) => r.item);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// A short excerpt around the first match, split so the UI can wrap `match` in <mark> (never as HTML)
export function makeSnippet(text: string, tokens: string[], radius = 40): SnippetParts | null {
  if (tokens.length === 0) return null;
  const flat = text.replace(/\s+/g, ' ').trim();
  const found = new RegExp(tokens.map(escapeRegExp).join('|'), 'i').exec(flat);
  if (!found) return null;

  const start = found.index;
  const end = start + found[0].length;
  const from = Math.max(0, start - radius);
  const to = Math.min(flat.length, end + radius);
  return {
    before: `${from > 0 ? '…' : ''}${flat.slice(from, start)}`,
    match: flat.slice(start, end),
    after: `${flat.slice(end, to)}${to < flat.length ? '…' : ''}`,
  };
}
