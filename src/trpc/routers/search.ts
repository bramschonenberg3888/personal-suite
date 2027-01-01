import { z } from 'zod';
import { createTRPCRouter, protectedProcedure } from '../init';
import { makeSnippet, rankItems, tokenize, type SnippetParts } from '@/lib/search/search-shared';
import { dateToDay } from '@/lib/tasks/task-shared';

export const SEARCH_TYPES = ['note', 'task', 'project', 'client', 'label'] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export interface SearchResult {
  type: SearchType;
  id: string;
  title: string;
  hint: string | null;
  icon: string | null;
  snippet: SnippetParts | null;
}

const PER_TYPE = 8;
// Candidates per query; ranking happens in memory, so this only bounds the work
const CANDIDATES = 30;

const contains = (value: string) => ({ contains: value, mode: 'insensitive' as const });

// Every word must appear in one of the fields
const allWords = (tokens: string[], fields: string[]) =>
  tokens.map((token) => ({ OR: fields.map((field) => ({ [field]: contains(token) })) }));

function byId<T extends { id: string }>(...lists: T[][]): T[] {
  return [...new Map(lists.flat().map((item) => [item.id, item])).values()];
}

export const searchRouter = createTRPCRouter({
  // Plain ILIKE search (personal scale): words are ANDed, the title beats the body, newest wins a tie
  all: protectedProcedure
    .input(
      z.object({
        query: z.string().trim().max(200),
        types: z.array(z.enum(SEARCH_TYPES)).min(1).optional(),
      })
    )
    .query(async ({ ctx, input }): Promise<SearchResult[]> => {
      const tokens = tokenize(input.query);
      if (tokens.length === 0) return [];
      const userId = ctx.userId;
      const wanted = (type: SearchType) => !input.types || input.types.includes(type);

      const notes = async (): Promise<SearchResult[]> => {
        if (!wanted('note')) return [];
        const select = {
          id: true,
          title: true,
          icon: true,
          contentText: true,
          updatedAt: true,
          project: { select: { name: true } },
        } as const;
        const base = { userId, archivedAt: null };
        const [inTitle, anywhere] = await Promise.all([
          ctx.db.note.findMany({
            where: { ...base, AND: allWords(tokens, ['title']) },
            select,
            orderBy: { updatedAt: 'desc' },
            take: CANDIDATES,
          }),
          ctx.db.note.findMany({
            where: { ...base, AND: allWords(tokens, ['title', 'contentText']) },
            select,
            orderBy: { updatedAt: 'desc' },
            take: CANDIDATES,
          }),
        ]);
        const rows = byId(inTitle, anywhere).map((n) => ({ ...n, body: n.contentText }));
        return rankItems(rows, tokens)
          .slice(0, PER_TYPE)
          .map((n) => ({
            type: 'note' as const,
            id: n.id,
            title: n.title || 'Untitled',
            hint: n.project?.name ?? null,
            icon: n.icon,
            snippet: makeSnippet(n.contentText, tokens),
          }));
      };

      const tasks = async (): Promise<SearchResult[]> => {
        if (!wanted('task')) return [];
        const select = {
          id: true,
          title: true,
          description: true,
          status: true,
          dueDate: true,
          updatedAt: true,
          project: { select: { name: true } },
        } as const;
        const [inTitle, anywhere] = await Promise.all([
          ctx.db.task.findMany({
            where: { userId, AND: allWords(tokens, ['title']) },
            select,
            orderBy: { updatedAt: 'desc' },
            take: CANDIDATES,
          }),
          ctx.db.task.findMany({
            where: { userId, AND: allWords(tokens, ['title', 'description']) },
            select,
            orderBy: { updatedAt: 'desc' },
            take: CANDIDATES,
          }),
        ]);
        const rows = byId(inTitle, anywhere).map((t) => ({ ...t, body: t.description }));
        const ranked = rankItems(rows, tokens);
        // Done tasks after the open ones, each group keeping its ranking
        const sorted = [
          ...ranked.filter((t) => t.status !== 'done'),
          ...ranked.filter((t) => t.status === 'done'),
        ];
        return sorted.slice(0, PER_TYPE).map((t) => ({
          type: 'task' as const,
          id: t.id,
          title: t.title,
          hint:
            [
              t.status === 'done' ? 'Done' : null,
              t.project?.name,
              t.dueDate && dateToDay(t.dueDate),
            ]
              .filter(Boolean)
              .join(' · ') || null,
          icon: null,
          snippet: t.description ? makeSnippet(t.description, tokens) : null,
        }));
      };

      const projects = async (): Promise<SearchResult[]> => {
        if (!wanted('project')) return [];
        const rows = await ctx.db.project.findMany({
          where: { userId, archived: false, AND: allWords(tokens, ['name']) },
          select: { id: true, name: true, updatedAt: true, client: { select: { name: true } } },
          orderBy: { updatedAt: 'desc' },
          take: CANDIDATES,
        });
        return rankItems(
          rows.map((p) => ({ ...p, title: p.name })),
          tokens
        )
          .slice(0, PER_TYPE)
          .map((p) => ({
            type: 'project' as const,
            id: p.id,
            title: p.name,
            hint: p.client?.name ?? null,
            icon: null,
            snippet: null,
          }));
      };

      const clients = async (): Promise<SearchResult[]> => {
        if (!wanted('client')) return [];
        const rows = await ctx.db.client.findMany({
          where: { userId, AND: allWords(tokens, ['name']) },
          select: { id: true, name: true, updatedAt: true },
          orderBy: { updatedAt: 'desc' },
          take: CANDIDATES,
        });
        return rankItems(
          rows.map((c) => ({ ...c, title: c.name })),
          tokens
        )
          .slice(0, PER_TYPE)
          .map((c) => ({
            type: 'client' as const,
            id: c.id,
            title: c.name,
            hint: null,
            icon: null,
            snippet: null,
          }));
      };

      const labels = async (): Promise<SearchResult[]> => {
        if (!wanted('label')) return [];
        const [rows, groups] = await Promise.all([
          ctx.db.label.findMany({
            where: { userId, AND: allWords(tokens, ['name']) },
            select: { id: true, name: true, kind: true, updatedAt: true },
            orderBy: { updatedAt: 'desc' },
            take: CANDIDATES,
          }),
          ctx.db.labelGroup.findMany({ where: { userId }, select: { key: true, name: true } }),
        ]);
        const groupName = new Map(groups.map((g) => [g.key, g.name]));
        return rankItems(
          rows.map((l) => ({ ...l, title: l.name })),
          tokens
        )
          .slice(0, PER_TYPE)
          .map((l) => ({
            type: 'label' as const,
            id: l.id,
            title: l.name,
            hint: groupName.get(l.kind) ?? l.kind,
            icon: null,
            snippet: null,
          }));
      };

      const results = await Promise.all([notes(), tasks(), projects(), clients(), labels()]);
      return results.flat();
    }),

  // For the empty palette: what was touched last
  recent: protectedProcedure.query(async ({ ctx }): Promise<SearchResult[]> => {
    const userId = ctx.userId;
    const [notes, tasks] = await Promise.all([
      ctx.db.note.findMany({
        where: { userId, archivedAt: null },
        select: { id: true, title: true, icon: true },
        orderBy: { updatedAt: 'desc' },
        take: 5,
      }),
      ctx.db.task.findMany({
        where: { userId, status: { not: 'done' } },
        select: { id: true, title: true, dueDate: true },
        orderBy: { updatedAt: 'desc' },
        take: 5,
      }),
    ]);
    return [
      ...notes.map((n) => ({
        type: 'note' as const,
        id: n.id,
        title: n.title || 'Untitled',
        hint: null,
        icon: n.icon,
        snippet: null,
      })),
      ...tasks.map((t) => ({
        type: 'task' as const,
        id: t.id,
        title: t.title,
        hint: t.dueDate ? dateToDay(t.dueDate) : null,
        icon: null,
        snippet: null,
      })),
    ];
  }),
});
