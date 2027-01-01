'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Briefcase,
  ChevronRight,
  FileText,
  FolderOpen,
  Inbox,
  Loader2,
  Plus,
  Search,
  Settings,
  User,
} from 'lucide-react';
import { useTRPC } from '@/trpc/client';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Snippet } from '@/components/search/snippet';
import { useLabelGroups } from '@/components/workspace/use-label-groups';
import type { NoteTreeRow } from '@/components/workspace/types';
import { buildNoteTree, type NoteNode } from './notes-tree';
import { NotesSettingsDialog } from './notes-settings-dialog';

const ANY = '__any__';

function Row({
  href,
  icon,
  label,
  detail,
  active,
  depth,
  expanded,
  onToggle,
  onAdd,
  addLabel,
}: {
  href?: string;
  icon: React.ReactNode;
  label: string;
  detail?: React.ReactNode;
  active?: boolean;
  depth: number;
  expanded?: boolean;
  onToggle?: () => void;
  onAdd?: () => void;
  addLabel?: string;
}) {
  const content = (
    <>
      <span className="text-muted-foreground shrink-0">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{label}</span>
        {detail && (
          <span className="text-muted-foreground block truncate text-xs font-normal">{detail}</span>
        )}
      </span>
    </>
  );
  return (
    <div
      className={cn(
        'group flex min-h-9 items-center gap-0.5 rounded-md pr-1 text-sm md:min-h-8',
        active ? 'bg-accent text-accent-foreground font-medium' : 'hover:bg-accent/60'
      )}
      style={{ paddingLeft: `${depth * 12}px` }}
    >
      {onToggle ? (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-label={expanded ? `Collapse ${label}` : `Expand ${label}`}
          className="text-muted-foreground hover:text-foreground flex size-6 shrink-0 items-center justify-center rounded"
        >
          <ChevronRight className={cn('size-3.5 transition-transform', expanded && 'rotate-90')} />
        </button>
      ) : (
        <span className="size-6 shrink-0" />
      )}
      {href ? (
        <Link
          href={href}
          aria-current={active ? 'page' : undefined}
          className="flex min-w-0 flex-1 items-center gap-2 py-1"
        >
          {content}
        </Link>
      ) : (
        <span className="flex min-w-0 flex-1 items-center gap-2 py-1 font-medium">{content}</span>
      )}
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          aria-label={addLabel}
          className="text-muted-foreground hover:text-foreground flex size-6 shrink-0 items-center justify-center rounded opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
        >
          <Plus className="size-3.5" />
        </button>
      )}
    </div>
  );
}

export function NotesSidebar() {
  const trpc = useTRPC();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [labelId, setLabelId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const notesQuery = useQuery(trpc.notes.tree.queryOptions());
  const { data: projects = [] } = useQuery(trpc.projects.list.queryOptions());
  const { data: clients = [] } = useQuery(trpc.workspace.clients.queryOptions());
  const { data: labels = [] } = useQuery(trpc.labels.list.queryOptions());
  const trimmed = query.trim();
  const { groupName } = useLabelGroups();
  const searchQuery = useQuery(
    trpc.search.all.queryOptions(
      { query: trimmed, types: ['note'] },
      { enabled: trimmed.length > 0 }
    )
  );

  const create = useMutation(
    trpc.notes.create.mutationOptions({
      onSuccess: (note) => {
        queryClient.invalidateQueries(trpc.notes.tree.pathFilter());
        router.push(`/notes/${note.id}`);
      },
    })
  );

  const tree = useMemo(() => {
    const notes = notesQuery.data ?? [];
    const filtered = labelId ? notes.filter((n) => n.labels.some((l) => l.id === labelId)) : notes;
    return buildNoteTree(filtered, projects, clients, { includeEmptyProjects: !labelId });
  }, [notesQuery.data, projects, clients, labelId]);

  const activeId = pathname.startsWith('/notes/') ? pathname.split('/')[2] : null;
  const toggle = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const renderNotes = (nodes: NoteNode<NoteTreeRow>[], depth: number): React.ReactNode =>
    nodes.map((node) => {
      const key = `note:${node.note.id}`;
      const hasChildren = node.children.length > 0;
      const expanded = !collapsed.has(key);
      return (
        <div key={node.note.id}>
          <Row
            href={`/notes/${node.note.id}`}
            icon={node.note.icon ?? <FileText className="size-4" />}
            label={node.note.title || 'Untitled'}
            active={activeId === node.note.id}
            depth={depth}
            expanded={expanded}
            onToggle={hasChildren ? () => toggle(key) : undefined}
          />
          {hasChildren && expanded && renderNotes(node.children, depth + 1)}
        </div>
      );
    });

  return (
    <nav aria-label="Notes" className="space-y-3">
      <div className="flex gap-2">
        <Button
          className="h-11 flex-1 md:h-9"
          onClick={() => create.mutate({ title: '' })}
          disabled={create.isPending}
        >
          {create.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
          New note
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="size-11 md:size-9"
          onClick={() => setSettingsOpen(true)}
          aria-label="Projects and labels"
        >
          <Settings />
        </Button>
      </div>
      <div className="relative">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search notes"
          aria-label="Search notes"
          className="h-11 pl-8 md:h-9"
        />
      </div>
      {labels.length > 0 && (
        <Select value={labelId ?? ANY} onValueChange={(v) => setLabelId(v === ANY ? null : v)}>
          <SelectTrigger
            aria-label="Filter by label"
            className="w-full data-[size=default]:h-11 md:data-[size=default]:h-9"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>All labels</SelectItem>
            {labels.map((l) => (
              <SelectItem key={l.id} value={l.id}>
                {l.name}
                <span className="text-muted-foreground"> · {groupName(l.kind)}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      {trimmed ? (
        <div className="space-y-0.5" aria-live="polite">
          {searchQuery.isLoading && (
            <p className="text-muted-foreground px-2 py-1 text-sm">Searching…</p>
          )}
          {searchQuery.data?.length === 0 && (
            <p className="text-muted-foreground px-2 py-1 text-sm">No notes found</p>
          )}
          {searchQuery.data?.map((n) => (
            <Row
              key={n.id}
              href={`/notes/${n.id}`}
              icon={n.icon ?? <FileText className="size-4" />}
              label={n.title}
              detail={n.snippet ? <Snippet parts={n.snippet} /> : n.hint}
              active={activeId === n.id}
              depth={0}
            />
          ))}
        </div>
      ) : notesQuery.isLoading ? (
        <p className="text-muted-foreground px-2 text-sm">Loading notes…</p>
      ) : (
        <div className="space-y-0.5">
          <Row
            icon={<Inbox className="size-4" />}
            label="Inbox"
            depth={0}
            expanded={!collapsed.has('inbox')}
            onToggle={() => toggle('inbox')}
            onAdd={() => create.mutate({ title: '' })}
            addLabel="New note in Inbox"
          />
          {!collapsed.has('inbox') &&
            (tree.inbox.length ? (
              renderNotes(tree.inbox, 1)
            ) : (
              <p className="text-muted-foreground py-1 pl-9 text-xs">No loose notes</p>
            ))}
          {tree.clients.map((group) => {
            const key = `client:${group.client?.id ?? 'personal'}`;
            const expanded = !collapsed.has(key);
            return (
              <div key={key}>
                <Row
                  href={group.client ? `/clients/${group.client.id}/workspace` : undefined}
                  icon={
                    group.client ? <Briefcase className="size-4" /> : <User className="size-4" />
                  }
                  label={group.client?.name ?? 'Personal'}
                  depth={0}
                  expanded={expanded}
                  onToggle={() => toggle(key)}
                  onAdd={
                    group.client
                      ? () => create.mutate({ title: '', clientId: group.client!.id })
                      : undefined
                  }
                  addLabel={group.client ? `New note for ${group.client.name}` : undefined}
                />
                {expanded && (
                  <>
                    {group.projects.map(({ project, notes }) => {
                      const projectKey = `project:${project.id}`;
                      const projectExpanded = !collapsed.has(projectKey);
                      return (
                        <div key={project.id}>
                          <Row
                            href={`/projects/${project.id}`}
                            icon={<FolderOpen className="size-4" />}
                            label={project.name}
                            active={pathname === `/projects/${project.id}`}
                            depth={1}
                            expanded={projectExpanded}
                            onToggle={notes.length ? () => toggle(projectKey) : undefined}
                            onAdd={() => create.mutate({ title: '', projectId: project.id })}
                            addLabel={`New note in ${project.name}`}
                          />
                          {projectExpanded && renderNotes(notes, 2)}
                        </div>
                      );
                    })}
                    {renderNotes(group.notes, 1)}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
      {create.error && (
        <p role="alert" className="text-destructive text-sm">
          {create.error.message}
        </p>
      )}
      {settingsOpen && <NotesSettingsDialog onClose={() => setSettingsOpen(false)} />}
    </nav>
  );
}
