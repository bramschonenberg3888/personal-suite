'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { FileText, Loader2, Trash2 } from 'lucide-react';
import { useTRPC } from '@/trpc/client';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ClientSelect, LabelPicker, ProjectSelect } from '@/components/workspace/pickers';
import type { TaskRow } from '@/components/workspace/types';
import {
  PRIORITY_LABELS,
  STATUS_LABELS,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type TaskPriority,
  type TaskStatus,
} from '@/lib/tasks/task-shared';
import { RECURRENCE_FREQS, type RecurrenceRule } from '@/lib/tasks/recurrence';
import { useTaskActions } from './use-task-actions';

const touchField = 'h-11 md:h-9';
const selectTrigger = 'w-full data-[size=default]:h-11 md:data-[size=default]:h-9';
const NO_REPEAT = 'none';
const FREQ_LABELS: Record<RecurrenceRule['freq'], string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
  yearly: 'Yearly',
};
// Monday first; values are JS weekday numbers
const WEEKDAYS = [
  [1, 'Mo'],
  [2, 'Tu'],
  [3, 'We'],
  [4, 'Th'],
  [5, 'Fr'],
  [6, 'Sa'],
  [0, 'Su'],
] as const;

interface TaskDetailDialogProps {
  task: TaskRow;
  onClose: () => void;
}

export function TaskDetailDialog({ task, onClose }: TaskDetailDialogProps) {
  const id = useId();
  const trpc = useTRPC();
  const { update, setStatus, remove } = useTaskActions();
  const { data: projects = [] } = useQuery(
    trpc.projects.list.queryOptions({ includeArchived: true })
  );

  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? '');
  const [status, setStatusValue] = useState(task.status as TaskStatus);
  const [priority, setPriority] = useState(task.priority as TaskPriority);
  const [dueDate, setDueDate] = useState(task.dueDate ?? '');
  const [recurrence, setRecurrence] = useState<RecurrenceRule | null>(task.recurrence);
  const [projectId, setProjectId] = useState(task.projectId);
  const [clientId, setClientId] = useState(task.clientId);
  const [labelIds, setLabelIds] = useState(task.labels.map((l) => l.id));
  const [confirmDelete, setConfirmDelete] = useState(false);

  const projectClientId = projects.find((p) => p.id === projectId)?.clientId ?? null;
  const pending = update.isPending || setStatus.isPending || remove.isPending;
  const error = update.error ?? setStatus.error ?? remove.error;

  const changeProject = (next: string | null) => {
    setProjectId(next);
    const client = projects.find((p) => p.id === next)?.clientId;
    if (client) setClientId(client);
  };

  const changeDueDate = (next: string) => {
    setDueDate(next);
    // A new due date re-anchors the month day of a monthly/yearly schedule
    setRecurrence((rule) => (next && rule ? { ...rule, monthDay: undefined } : null));
  };

  const save = async () => {
    if (!title.trim()) return;
    await update.mutateAsync({
      id: task.id,
      title: title.trim(),
      description: description.trim() || null,
      priority,
      dueDate: dueDate || null,
      recurrence,
      projectId,
      // A project with a client decides the client
      clientId: projectClientId ? undefined : clientId,
      labelIds,
    });
    if (status !== task.status) await setStatus.mutateAsync({ id: task.id, status });
    onClose();
  };

  const deleteTask = async () => {
    await remove.mutateAsync({ id: task.id });
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Task</DialogTitle>
          <DialogDescription className="sr-only">Change the task&apos;s details</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor={`${id}-title`}>Title</Label>
            <Input
              id={`${id}-title`}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={500}
              required
              className={touchField}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-description`}>Description</Label>
            <Textarea
              id={`${id}-description`}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={20_000}
              rows={3}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor={`${id}-status`}>Status</Label>
              <Select value={status} onValueChange={(v) => setStatusValue(v as TaskStatus)}>
                <SelectTrigger id={`${id}-status`} className={selectTrigger}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TASK_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {STATUS_LABELS[s]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-priority`}>Priority</Label>
              <Select value={priority} onValueChange={(v) => setPriority(v as TaskPriority)}>
                <SelectTrigger id={`${id}-priority`} className={selectTrigger}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TASK_PRIORITIES.map((p) => (
                    <SelectItem key={p} value={p}>
                      {PRIORITY_LABELS[p]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor={`${id}-due`}>Due date</Label>
              <Input
                id={`${id}-due`}
                type="date"
                value={dueDate}
                onChange={(e) => changeDueDate(e.target.value)}
                className={touchField}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-repeat`}>Repeat</Label>
              <Select
                value={recurrence?.freq ?? NO_REPEAT}
                onValueChange={(v) =>
                  setRecurrence(
                    v === NO_REPEAT
                      ? null
                      : { freq: v as RecurrenceRule['freq'], interval: recurrence?.interval ?? 1 }
                  )
                }
                disabled={!dueDate}
              >
                <SelectTrigger id={`${id}-repeat`} className={selectTrigger}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_REPEAT}>Does not repeat</SelectItem>
                  {RECURRENCE_FREQS.map((f) => (
                    <SelectItem key={f} value={f}>
                      {FREQ_LABELS[f]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {!dueDate && (
                <p className="text-muted-foreground text-xs">Set a due date to repeat</p>
              )}
            </div>
          </div>
          {recurrence && <RecurrenceFields id={id} rule={recurrence} onChange={setRecurrence} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor={`${id}-project`}>Project</Label>
              <ProjectSelect id={`${id}-project`} value={projectId} onChange={changeProject} />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-client`}>Client</Label>
              <ClientSelect
                id={`${id}-client`}
                value={projectClientId ?? clientId}
                onChange={setClientId}
                disabled={!!projectClientId}
              />
              {projectClientId && (
                <p className="text-muted-foreground text-xs">Set by the project</p>
              )}
            </div>
          </div>
          <div className="space-y-2">
            <Label>Labels</Label>
            <LabelPicker value={labelIds} onChange={setLabelIds} />
          </div>
          {task.note && (
            <p className="text-muted-foreground flex items-center gap-1.5 text-sm">
              <FileText className="size-4" aria-hidden="true" />
              From note{' '}
              <Link href={`/notes/${task.note.id}`} className="text-primary hover:underline">
                {task.note.title || 'Untitled'}
              </Link>
            </p>
          )}
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error.message}
            </p>
          )}
          <DialogFooter className="flex-row items-center justify-between gap-2 sm:justify-between">
            <Button
              type="button"
              variant={confirmDelete ? 'destructive' : 'ghost'}
              onClick={() => (confirmDelete ? void deleteTask() : setConfirmDelete(true))}
              disabled={pending}
              className={cn(!confirmDelete && 'text-destructive hover:text-destructive')}
            >
              <Trash2 />
              {confirmDelete ? 'Really delete' : 'Delete'}
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending || !title.trim()}>
                {pending && <Loader2 className="animate-spin" />}
                Save
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RecurrenceFields({
  id,
  rule,
  onChange,
}: {
  id: string;
  rule: RecurrenceRule;
  onChange: (_rule: RecurrenceRule) => void;
}) {
  const unit = { daily: 'days', weekly: 'weeks', monthly: 'months', yearly: 'years' }[rule.freq];
  const weekdays = rule.weekdays ?? [];
  const toggleDay = (day: number) => {
    const next = weekdays.includes(day) ? weekdays.filter((d) => d !== day) : [...weekdays, day];
    onChange({ ...rule, weekdays: next.length ? next : undefined });
  };
  return (
    <div className="bg-muted/40 space-y-3 rounded-md p-3">
      <div className="flex items-center gap-2 text-sm">
        <Label htmlFor={`${id}-interval`}>Every</Label>
        <Input
          id={`${id}-interval`}
          type="number"
          min={1}
          max={365}
          value={rule.interval}
          onChange={(e) =>
            onChange({ ...rule, interval: Math.min(365, Math.max(1, Number(e.target.value) || 1)) })
          }
          className="h-9 w-20"
        />
        <span>{unit}</span>
      </div>
      {rule.freq === 'weekly' && (
        <div className="flex flex-wrap gap-1" role="group" aria-label="Weekdays">
          {WEEKDAYS.map(([day, short]) => (
            <Button
              key={day}
              type="button"
              size="sm"
              variant={weekdays.includes(day) ? 'default' : 'outline'}
              aria-pressed={weekdays.includes(day)}
              onClick={() => toggleDay(day)}
              className="w-10"
            >
              {short}
            </Button>
          ))}
        </div>
      )}
      <p className="text-muted-foreground text-xs">
        The next task is created when you complete this one, on the schedule from the due date.
      </p>
    </div>
  );
}
