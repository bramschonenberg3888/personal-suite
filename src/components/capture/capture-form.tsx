'use client';

import { useId, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Flag, FolderOpen, Inbox, Loader2, Repeat } from 'lucide-react';
import { useTRPC } from '@/trpc/client';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useSettings } from '@/components/settings/settings-provider';
import { formatDueDate } from '@/components/tasks/task-format';
import { useTaskActions } from '@/components/tasks/use-task-actions';
import { LabelChip } from '@/components/workspace/label-chip';
import { describeRecurrence } from '@/lib/tasks/recurrence';
import { parseQuickAdd } from '@/lib/tasks/quick-add';
import { PRIORITY_LABELS, amsterdamToday, dateToDay } from '@/lib/tasks/task-shared';

export type CaptureMode = 'task' | 'note';

export interface CaptureResult {
  kind: CaptureMode;
  id: string;
  title: string;
  inbox: boolean;
}

interface CaptureFormProps {
  initialMode?: CaptureMode;
  initialText?: string;
  onDone: (_result: CaptureResult) => void;
  // Keep the field after saving and let the caller decide what happens next
  autoFocus?: boolean;
}

const MAX_TITLE = 300;

const MODES: { value: CaptureMode; label: string }[] = [
  { value: 'task', label: 'Task' },
  { value: 'note', label: 'Note' },
];

function Chip({
  icon: Icon,
  children,
  className,
}: {
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'bg-muted text-muted-foreground inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium',
        className
      )}
    >
      <Icon className="size-3" />
      {children}
    </span>
  );
}

export function CaptureForm({
  initialMode,
  initialText = '',
  onDone,
  autoFocus = true,
}: CaptureFormProps) {
  const id = useId();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { capture } = useSettings();
  const { create: createTask } = useTaskActions();
  const [mode, setMode] = useState<CaptureMode>(initialMode ?? capture.defaultMode);
  const [text, setText] = useState(initialText);

  const { data: labels = [] } = useQuery(trpc.labels.list.queryOptions());
  const { data: projects = [] } = useQuery(trpc.projects.list.queryOptions());
  const createNote = useMutation(
    trpc.notes.create.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries(trpc.notes.tree.pathFilter());
        queryClient.invalidateQueries(trpc.search.pathFilter());
      },
    })
  );

  const today = amsterdamToday();
  const parsed = useMemo(
    () => parseQuickAdd(text, labels, projects, amsterdamToday()),
    [text, labels, projects]
  );
  const dueDate = parsed.dueDate ?? (capture.defaultDue === 'today' ? dateToDay(today) : null);
  const inbox = dueDate === null && parsed.projectId === null;
  const labelChips = labels.filter((l) => parsed.labelIds.includes(l.id));
  const project = projects.find((p) => p.id === parsed.projectId);

  const lines = text.split(/\r?\n/);
  const noteTitle = (lines[0] ?? '').trim().slice(0, MAX_TITLE);
  const noteBody = lines.slice(1).join('\n');
  const taskTitle = parsed.title.replace(/\s+/g, ' ').trim();
  const canSave = mode === 'task' ? taskTitle.length > 0 : text.trim().length > 0;
  const pending = createTask.isPending || createNote.isPending;
  const error = createTask.error ?? createNote.error;

  const submit = async () => {
    if (!canSave || pending) return;
    if (mode === 'task') {
      const task = await createTask.mutateAsync({
        title: taskTitle.slice(0, 500),
        dueDate,
        ...(parsed.priority !== 'none' && { priority: parsed.priority }),
        ...(parsed.recurrence && { recurrence: parsed.recurrence }),
        ...(parsed.labelIds.length > 0 && { labelIds: parsed.labelIds }),
        ...(parsed.projectId && { projectId: parsed.projectId }),
      });
      setText('');
      onDone({ kind: 'task', id: task.id, title: task.title, inbox });
    } else {
      const note = await createNote.mutateAsync({ title: noteTitle, body: noteBody });
      setText('');
      onDone({ kind: 'note', id: note.id, title: note.title, inbox: false });
    }
  };

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div role="radiogroup" aria-label="Capture as" className="flex gap-1">
        {MODES.map((m) => (
          <button
            key={m.value}
            type="button"
            role="radio"
            aria-checked={mode === m.value}
            onClick={() => setMode(m.value)}
            className={cn(
              'min-h-11 rounded-md px-3 text-sm font-medium md:min-h-8',
              mode === m.value
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-muted'
            )}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${id}-text`} className="sr-only">
          {mode === 'task' ? 'Task' : 'Note'}
        </Label>
        <Textarea
          id={`${id}-text`}
          value={text}
          autoFocus={autoFocus}
          rows={mode === 'note' ? 6 : 2}
          maxLength={50_000}
          placeholder={
            mode === 'task'
              ? 'Call Jan tomorrow !high #work +Acme every week'
              : 'Title on the first line, then the note'
          }
          onChange={(e) =>
            setText(mode === 'task' ? e.target.value.replace(/\r?\n/g, ' ') : e.target.value)
          }
          onKeyDown={(e) => {
            // Tab flips between Task and Note; Shift+Tab still moves focus on
            if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
              e.preventDefault();
              setMode(mode === 'task' ? 'note' : 'task');
            } else if (e.key === 'Enter' && !e.shiftKey && !e.altKey) {
              // A task is one line, so Enter saves; a note needs Ctrl/Cmd+Enter
              if (mode === 'task' || e.ctrlKey || e.metaKey) {
                e.preventDefault();
                void submit();
              }
            }
          }}
          className="min-h-11 resize-none"
        />
      </div>

      <div aria-live="polite" className="flex min-h-6 flex-wrap items-center gap-1.5">
        {mode === 'task' && text.trim() !== '' && (
          <>
            {dueDate && <Chip icon={CalendarDays}>{formatDueDate(dueDate)}</Chip>}
            {parsed.priority !== 'none' && (
              <Chip icon={Flag}>{PRIORITY_LABELS[parsed.priority]}</Chip>
            )}
            {parsed.recurrence && (
              <Chip icon={Repeat}>{describeRecurrence(parsed.recurrence)}</Chip>
            )}
            {labelChips.map((l) => (
              <LabelChip key={l.id} label={l} />
            ))}
            {project && <Chip icon={FolderOpen}>{project.name}</Chip>}
            {inbox && taskTitle && <Chip icon={Inbox}>Goes to the Inbox</Chip>}
            {!taskTitle && <span className="text-muted-foreground text-xs">Add a title</span>}
          </>
        )}
        {mode === 'task' && text.trim() === '' && (
          <span className="text-muted-foreground text-xs">
            Dates, !priority, #label, +project and “every week” are read from the text. Put a
            backslash before a word to keep it as text.
          </span>
        )}
        {mode === 'note' && (
          <span className="text-muted-foreground text-xs">
            First line is the title. Ctrl+Enter saves.
          </span>
        )}
      </div>

      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error.message}
        </p>
      )}

      <div className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground text-xs">Tab switches Task and Note</span>
        <Button type="submit" disabled={!canSave || pending} className="h-11 md:h-9">
          {pending && <Loader2 className="animate-spin" />}
          {mode === 'task' ? 'Add task' : 'Save note'}
        </Button>
      </div>
    </form>
  );
}
