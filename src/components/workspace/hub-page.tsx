'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, FileText, FolderOpen, Loader2, Plus } from 'lucide-react';
import { useTRPC } from '@/trpc/client';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { TaskList } from '@/components/tasks/task-list';
import { TaskQuickAdd } from '@/components/tasks/task-quick-add';
import { MentionedIn } from '@/components/notes/mentioned-in';
import { useLabelGroups } from '@/components/workspace/use-label-groups';
import { LabelChip } from './label-chip';

type HubFilter = { clientId: string } | { projectId: string } | { labelId: string };
type HubTarget = 'client' | 'project' | 'label';

function targetOf(filter: HubFilter): { type: HubTarget; id: string } {
  if ('clientId' in filter) return { type: 'client', id: filter.clientId };
  if ('projectId' in filter) return { type: 'project', id: filter.projectId };
  return { type: 'label', id: filter.labelId };
}

// What a client, project or label pulls together: its notes, its open tasks (a client includes its
// projects, since their clientId follows the project) and the notes that mention it.
function HubContent({ filter, children }: { filter: HubFilter; children?: React.ReactNode }) {
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const target = targetOf(filter);
  const { data: notes = [], isLoading: notesLoading } = useQuery(
    trpc.notes.tree.queryOptions(filter)
  );
  const { data: tasks = [], isLoading: tasksLoading } = useQuery(
    trpc.tasks.list.queryOptions({ view: 'all', ...filter })
  );
  const createNote = useMutation(
    trpc.notes.create.mutationOptions({
      onSuccess: (note) => {
        queryClient.invalidateQueries(trpc.notes.pathFilter());
        router.push(`/notes/${note.id}`);
      },
    })
  );
  const newNoteInput =
    target.type === 'label' ? { title: '', labelIds: [target.id] } : { title: '', ...filter };
  const rootNotes = notes.filter((n) => !n.parentId || !notes.some((p) => p.id === n.parentId));

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Open tasks</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <TaskQuickAdd
            {...(target.type === 'label'
              ? { labelIds: [target.id] }
              : target.type === 'project'
                ? { projectId: target.id }
                : { clientId: target.id })}
          />
          {tasksLoading ? (
            <Skeleton className="h-16 w-full" />
          ) : (
            <TaskList tasks={tasks} emptyText="No open tasks" />
          )}
        </CardContent>
      </Card>
      <div className="space-y-6">
        {children}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Notes</CardTitle>
            <Button
              variant="outline"
              size="sm"
              onClick={() => createNote.mutate(newNoteInput)}
              disabled={createNote.isPending}
            >
              {createNote.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
              New note
            </Button>
          </CardHeader>
          <CardContent>
            {notesLoading ? (
              <Skeleton className="h-16 w-full" />
            ) : rootNotes.length === 0 ? (
              <p className="text-muted-foreground text-sm">No notes</p>
            ) : (
              <ul className="space-y-0.5">
                {rootNotes.map((note) => (
                  <li key={note.id}>
                    <Link
                      href={`/notes/${note.id}`}
                      className="hover:bg-muted flex items-center gap-2 rounded-md px-2 py-1.5 text-sm"
                    >
                      <span className="text-muted-foreground">
                        {note.icon ?? <FileText className="size-4" />}
                      </span>
                      {note.title || 'Untitled'}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <MentionedIn targetType={target.type} targetId={target.id} />
      </div>
    </div>
  );
}

function BackToNotes() {
  return (
    <Link
      href="/notes"
      className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
    >
      <ArrowLeft className="size-4" aria-hidden="true" /> Notes
    </Link>
  );
}

function NotFound({ what }: { what: string }) {
  return (
    <div className="space-y-4">
      <BackToNotes />
      <p className="text-muted-foreground">This {what} does not exist.</p>
    </div>
  );
}

export function ProjectHub({ id }: { id: string }) {
  const trpc = useTRPC();
  const { data: project, isLoading } = useQuery(trpc.projects.byId.queryOptions({ id }));
  if (isLoading) return <Skeleton className="h-10 w-1/2" />;
  if (!project) return <NotFound what="project" />;
  return (
    <div className="space-y-6">
      <BackToNotes />
      <PageHeader
        title={project.name}
        description={[
          project.client ? `Client: ${project.client.name}` : 'Personal project',
          project.archived && 'Archived',
        ]
          .filter(Boolean)
          .join(' · ')}
        actions={
          project.client && (
            <Button asChild variant="outline" size="sm">
              <Link href={`/clients/${project.client.id}/workspace`}>{project.client.name}</Link>
            </Button>
          )
        }
      />
      <HubContent filter={{ projectId: id }} />
    </div>
  );
}

export function ClientHub({ id }: { id: string }) {
  const trpc = useTRPC();
  const { data: client, isLoading } = useQuery(trpc.workspace.client.queryOptions({ id }));
  const { data: projects = [] } = useQuery(trpc.projects.list.queryOptions());
  if (isLoading) return <Skeleton className="h-10 w-1/2" />;
  if (!client) return <NotFound what="client" />;
  const own = projects.filter((p) => p.clientId === id);
  return (
    <div className="space-y-6">
      <BackToNotes />
      <PageHeader title={client.name} description="Notes, tasks and projects for this client" />
      <HubContent filter={{ clientId: id }}>
        <Card>
          <CardHeader>
            <CardTitle>Projects</CardTitle>
          </CardHeader>
          <CardContent>
            {own.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                No projects. Add them under Settings → Projects.
              </p>
            ) : (
              <ul className="space-y-0.5">
                {own.map((p) => (
                  <li key={p.id}>
                    <Link
                      href={`/projects/${p.id}`}
                      className="hover:bg-muted flex items-center gap-2 rounded-md px-2 py-1.5 text-sm"
                    >
                      <FolderOpen className="text-muted-foreground size-4" aria-hidden="true" />
                      {p.name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </HubContent>
    </div>
  );
}

export function LabelHub({ id }: { id: string }) {
  const trpc = useTRPC();
  const { data: label, isLoading } = useQuery(trpc.labels.byId.queryOptions({ id }));
  const { groupName } = useLabelGroups();
  if (isLoading) return <Skeleton className="h-10 w-1/2" />;
  if (!label) return <NotFound what="label" />;
  return (
    <div className="space-y-6">
      <BackToNotes />
      <PageHeader
        title={<LabelChip label={label} className="px-3 py-1 text-xl" />}
        description={`${groupName(label.kind)} label`}
      />
      <HubContent filter={{ labelId: id }} />
    </div>
  );
}
