'use client';

import { useCallback, useId, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  Check,
  CloudUpload,
  FileText,
  Loader2,
  Plus,
} from 'lucide-react';
import { useTRPC } from '@/trpc/client';
import { useDebounce } from '@/hooks/use-debounce';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { ClientSelect, LabelPicker, ProjectSelect } from '@/components/workspace/pickers';
import type { NoteDetail } from '@/components/workspace/types';
import { NoteEditor, type SaveState } from './editor';
import { MentionedIn } from './mentioned-in';

export function NotePage({ id }: { id: string }) {
  const trpc = useTRPC();
  const { data: note, isLoading, error } = useQuery(trpc.notes.byId.queryOptions({ id }));

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (error || !note) {
    return (
      <div className="flex flex-col items-start gap-4">
        <p className="text-muted-foreground">This note does not exist or was archived.</p>
        <Button asChild variant="outline">
          <Link href="/notes">
            <ArrowLeft /> Back to notes
          </Link>
        </Button>
      </div>
    );
  }
  return <NoteView key={note.id} note={note} />;
}

const SAVE_LABELS: Record<SaveState, string> = {
  saved: 'Saved',
  dirty: 'Unsaved changes',
  saving: 'Saving…',
  error: 'Not saved, retrying on your next change',
};

function SaveIndicator({ state }: { state: SaveState }) {
  const Icon = { saved: Check, dirty: CloudUpload, saving: Loader2, error: AlertCircle }[state];
  return (
    <span
      className={
        state === 'error'
          ? 'text-destructive flex items-center gap-1 text-xs'
          : 'text-muted-foreground flex items-center gap-1 text-xs'
      }
      role="status"
      data-testid="save-state"
      data-state={state}
    >
      <Icon className={state === 'saving' ? 'size-3 animate-spin' : 'size-3'} aria-hidden="true" />
      {SAVE_LABELS[state]}
    </span>
  );
}

function NoteView({ note }: { note: NoteDetail }) {
  const id = useId();
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(note.title);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [archiving, setArchiving] = useState(false);

  const refresh = () => {
    queryClient.invalidateQueries(trpc.notes.pathFilter());
    queryClient.invalidateQueries(trpc.workspace.resolveRefs.pathFilter());
  };
  const update = useMutation(trpc.notes.update.mutationOptions({ onSuccess: refresh }));
  const createChild = useMutation(
    trpc.notes.create.mutationOptions({
      onSuccess: (child) => {
        refresh();
        router.push(`/notes/${child.id}`);
      },
    })
  );
  const archive = useMutation(
    trpc.notes.archive.mutationOptions({
      onSuccess: () => {
        refresh();
        queryClient.invalidateQueries(trpc.tasks.pathFilter());
        router.push(note.parent ? `/notes/${note.parent.id}` : '/notes');
      },
    })
  );

  const saveTitle = useDebounce((next: string) => {
    if (next.trim() !== note.title) update.mutate({ id: note.id, title: next.trim() });
  }, 600);

  const projectClientId = note.project?.clientId ?? null;
  const onSaveStateChange = useCallback((state: SaveState) => setSaveState(state), []);

  return (
    <article className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <Link
            href={note.parent ? `/notes/${note.parent.id}` : '/notes'}
            className="text-muted-foreground hover:text-foreground inline-flex min-w-0 items-center gap-1"
          >
            <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {note.parent ? note.parent.title || 'Untitled' : 'Notes'}
            </span>
          </Link>
        </div>
        <div className="flex items-center gap-2">
          <SaveIndicator state={saveState} />
          <Button variant="ghost" size="sm" onClick={() => setArchiving(true)}>
            <Archive /> Archive
          </Button>
        </div>
      </div>

      <label htmlFor={`${id}-title`} className="sr-only">
        Title
      </label>
      <input
        id={`${id}-title`}
        value={title}
        onChange={(e) => {
          setTitle(e.target.value);
          saveTitle(e.target.value);
        }}
        placeholder="Untitled"
        maxLength={300}
        className="placeholder:text-muted-foreground/60 w-full bg-transparent text-2xl font-semibold outline-none sm:text-3xl"
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor={`${id}-project`} className="text-muted-foreground text-xs">
            Project
          </Label>
          <ProjectSelect
            id={`${id}-project`}
            value={note.projectId}
            onChange={(projectId) => update.mutate({ id: note.id, projectId })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${id}-client`} className="text-muted-foreground text-xs">
            Client{projectClientId && ' (set by the project)'}
          </Label>
          <ClientSelect
            id={`${id}-client`}
            value={note.clientId}
            onChange={(clientId) => update.mutate({ id: note.id, clientId })}
            disabled={!!projectClientId}
          />
        </div>
        <div className="space-y-1">
          <span className="text-muted-foreground text-xs font-medium">Labels</span>
          <LabelPicker
            value={note.labels.map((l) => l.id)}
            onChange={(labelIds) => update.mutate({ id: note.id, labelIds })}
          />
        </div>
      </div>
      {update.error && (
        <p role="alert" className="text-destructive text-sm">
          {update.error.message}
        </p>
      )}

      <div className="min-h-64 border-t pt-4">
        <NoteEditor
          noteId={note.id}
          initialContent={note.content}
          onSaveStateChange={onSaveStateChange}
        />
      </div>

      <section className="space-y-2 border-t pt-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium">Sub-pages</h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => createChild.mutate({ parentId: note.id, title: '' })}
            disabled={createChild.isPending}
          >
            {createChild.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
            Add sub-page
          </Button>
        </div>
        {note.children.length === 0 ? (
          <p className="text-muted-foreground text-sm">No sub-pages</p>
        ) : (
          <ul className="space-y-0.5">
            {note.children.map((child) => (
              <li key={child.id}>
                <Link
                  href={`/notes/${child.id}`}
                  className="hover:bg-muted flex items-center gap-2 rounded-md px-2 py-1.5 text-sm"
                >
                  <span className="text-muted-foreground">
                    {child.icon ?? <FileText className="size-4" />}
                  </span>
                  {child.title || 'Untitled'}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <MentionedIn targetType="note" targetId={note.id} />

      {archiving && (
        <Dialog open onOpenChange={(open) => !open && setArchiving(false)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Archive this note?</DialogTitle>
              <DialogDescription>
                The note and its sub-pages disappear from Notes. Their tasks stay in Tasks.
              </DialogDescription>
            </DialogHeader>
            {archive.error && (
              <p role="alert" className="text-destructive text-sm">
                {archive.error.message}
              </p>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setArchiving(false)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={() => archive.mutate({ id: note.id })}
                disabled={archive.isPending}
              >
                {archive.isPending && <Loader2 className="animate-spin" />}
                Archive
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </article>
  );
}
