'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Briefcase,
  CheckSquare,
  FileText,
  FolderOpen,
  NotebookPen,
  Plus,
  Settings,
  Tag,
} from 'lucide-react';
import { useTRPC } from '@/trpc/client';
import {
  CommandDialog,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from '@/components/ui/command';
import { useCapture } from '@/components/capture/capture-host';
import { navItems } from '@/components/layout/nav-items';
import { Snippet } from '@/components/search/snippet';
import type { SearchResultRow } from '@/components/workspace/types';
import { matchTokens, tokenize } from '@/lib/search/search-shared';
import { CAPTURE_SHORTCUT_LABEL } from '@/lib/shortcuts';

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (_open: boolean) => void;
}

const TYPE_HEADINGS: Record<SearchResultRow['type'], string> = {
  note: 'Notes',
  task: 'Tasks',
  project: 'Projects',
  client: 'Clients',
  label: 'Labels',
};
const TYPE_ORDER: SearchResultRow['type'][] = ['note', 'task', 'project', 'client', 'label'];

const TYPE_ICONS = {
  note: FileText,
  task: CheckSquare,
  project: FolderOpen,
  client: Briefcase,
  label: Tag,
} as const;

function hrefFor(result: Pick<SearchResultRow, 'type' | 'id'>): string {
  switch (result.type) {
    case 'note':
      return `/notes/${result.id}`;
    case 'task':
      return `/tasks?task=${result.id}`;
    case 'project':
      return `/projects/${result.id}`;
    case 'client':
      return `/clients/${result.id}/workspace`;
    case 'label':
      return `/labels/${result.id}`;
  }
}

function ResultItem({ result, onSelect }: { result: SearchResultRow; onSelect: () => void }) {
  const Icon = TYPE_ICONS[result.type];
  return (
    <CommandItem value={`${result.type}:${result.id}`} onSelect={onSelect}>
      {result.icon ? <span className="w-5 text-center">{result.icon}</span> : <Icon />}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{result.title}</span>
        {(result.snippet || result.hint) && (
          <span className="text-muted-foreground truncate text-xs">
            {result.snippet ? <Snippet parts={result.snippet} /> : result.hint}
          </span>
        )}
      </span>
    </CommandItem>
  );
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { openCapture } = useCapture();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 200);
    return () => clearTimeout(timer);
  }, [query]);

  const typed = query.trim();
  const tokens = useMemo(() => tokenize(typed), [typed]);

  const recent = useQuery(trpc.search.recent.queryOptions(undefined, { enabled: open && !typed }));
  const search = useQuery(
    trpc.search.all.queryOptions(
      { query: debounced },
      { enabled: open && debounced.length > 0, placeholderData: keepPreviousData }
    )
  );
  const createNote = useMutation(
    trpc.notes.create.mutationOptions({
      onSuccess: (note) => {
        queryClient.invalidateQueries(trpc.notes.tree.pathFilter());
        router.push(`/notes/${note.id}`);
      },
    })
  );

  const close = (next: boolean) => {
    if (!next) {
      setQuery('');
      setDebounced('');
    }
    onOpenChange(next);
  };
  const go = (href: string) => {
    close(false);
    router.push(href);
  };
  const run = (action: () => void) => {
    close(false);
    action();
  };

  const actions = [
    {
      key: 'capture',
      label: 'Quick capture',
      icon: Plus,
      shortcut: CAPTURE_SHORTCUT_LABEL,
      run: () => openCapture(),
    },
    {
      key: 'new-note',
      label: 'New note',
      icon: NotebookPen,
      run: () => createNote.mutate({ title: '' }),
    },
    { key: 'settings', label: 'Settings', icon: Settings, run: () => router.push('/settings') },
  ];
  const destinations = navItems.map((item) => ({
    key: item.href,
    label: item.label,
    icon: item.icon,
    href: item.href,
  }));

  // With a query the static items are filtered here; the server ranks the results
  const shownActions = typed ? actions.filter((a) => matchTokens(a.label, tokens)) : actions;
  const shownDestinations = typed
    ? destinations.filter((d) => matchTokens(d.label, tokens))
    : destinations;

  const results = typed ? (search.data ?? []) : [];
  const recentItems = typed ? [] : (recent.data ?? []);

  return (
    <CommandDialog
      open={open}
      onOpenChange={close}
      shouldFilter={false}
      title="Search and commands"
      description="Jump to a note, task, project, client or label, or run a command"
    >
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder="Search, or type a task to add…"
      />
      <CommandList className="max-h-[min(24rem,60dvh)]">
        {shownActions.length > 0 && (
          <CommandGroup heading="Actions">
            {shownActions.map((a) => (
              <CommandItem key={a.key} value={`action:${a.key}`} onSelect={() => run(a.run)}>
                <a.icon />
                {a.label}
                {a.shortcut && <CommandShortcut>{a.shortcut}</CommandShortcut>}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {shownDestinations.length > 0 && (
          <CommandGroup heading="Go to">
            {shownDestinations.map((d) => (
              <CommandItem key={d.key} value={`go:${d.key}`} onSelect={() => go(d.href)}>
                <d.icon />
                {d.label}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {recentItems.length > 0 && (
          <CommandGroup heading="Recent">
            {recentItems.map((r) => (
              <ResultItem key={`${r.type}:${r.id}`} result={r} onSelect={() => go(hrefFor(r))} />
            ))}
          </CommandGroup>
        )}
        {TYPE_ORDER.map((type) => {
          const ofType = results.filter((r) => r.type === type);
          if (ofType.length === 0) return null;
          return (
            <CommandGroup key={type} heading={TYPE_HEADINGS[type]}>
              {ofType.map((r) => (
                <ResultItem key={r.id} result={r} onSelect={() => go(hrefFor(r))} />
              ))}
            </CommandGroup>
          );
        })}
        {typed && search.isFetching && results.length === 0 && (
          <p className="text-muted-foreground px-3 py-2 text-sm">Searching…</p>
        )}
        {typed && (
          <CommandGroup heading="Create">
            <CommandItem
              value="create:task"
              onSelect={() => run(() => openCapture({ mode: 'task', text: typed }))}
            >
              <CheckSquare />
              <span className="truncate">Create task “{typed}”</span>
            </CommandItem>
            <CommandItem
              value="create:note"
              onSelect={() => run(() => openCapture({ mode: 'note', text: typed }))}
            >
              <FileText />
              <span className="truncate">Create note “{typed}”</span>
            </CommandItem>
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}
