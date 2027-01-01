'use client';

import Link from 'next/link';
import { Flag, FileText, Repeat } from 'lucide-react';
import { cn } from '@/lib/utils';
import { STATUS_LABELS, type TaskPriority, type TaskStatus } from '@/lib/tasks/task-shared';
import { describeRecurrence } from '@/lib/tasks/recurrence';
import { Badge } from '@/components/ui/badge';
import { LabelChip } from '@/components/workspace/label-chip';
import type { TaskRow as Task } from '@/components/workspace/types';
import { TaskCheckbox } from './task-checkbox';
import { formatDueDate, isOverdue } from './task-format';

export const PRIORITY_CLASS: Record<TaskPriority, string> = {
  none: 'hidden',
  low: 'text-info',
  medium: 'text-warning',
  high: 'text-destructive',
};

interface TaskRowProps {
  task: Task;
  onToggle: (_task: Task, _done: boolean) => void;
  onOpen: (_task: Task) => void;
  pending?: boolean;
  // Hide the note link when the row is shown inside that note's context
  hideNote?: boolean;
}

export function TaskRowItem({ task, onToggle, onOpen, pending, hideNote }: TaskRowProps) {
  const done = task.status === 'done';
  const overdue = isOverdue(task);
  const priority = task.priority as TaskPriority;
  return (
    <li
      className="hover:bg-muted/50 flex items-start gap-1 rounded-md px-1 py-1"
      data-testid="task-row"
    >
      <TaskCheckbox
        checked={done}
        onChange={(checked) => onToggle(task, checked)}
        label={`Mark "${task.title}" as ${done ? 'not done' : 'done'}`}
        disabled={pending}
      />
      <div className="min-w-0 flex-1 py-1">
        <button
          type="button"
          onClick={() => onOpen(task)}
          className={cn(
            'w-full text-left text-sm break-words hover:underline',
            done && 'text-muted-foreground line-through'
          )}
        >
          {task.title}
        </button>
        <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {task.dueDate && (
            <span className={cn(overdue && 'text-destructive font-medium')}>
              {formatDueDate(task.dueDate)}
            </span>
          )}
          {task.recurrence && (
            <span
              className="inline-flex items-center gap-1"
              title={describeRecurrence(task.recurrence)}
            >
              <Repeat className="size-3" aria-hidden="true" />
              <span className="sr-only">{describeRecurrence(task.recurrence)}</span>
            </span>
          )}
          {priority !== 'none' && (
            <span className={cn('inline-flex items-center gap-1', PRIORITY_CLASS[priority])}>
              <Flag className="size-3" aria-hidden="true" />
              <span className="capitalize">{priority}</span>
            </span>
          )}
          {(task.status === 'doing' || task.status === 'waiting') && (
            <Badge variant="secondary">{STATUS_LABELS[task.status as TaskStatus]}</Badge>
          )}
          {task.project ? (
            <Link href={`/projects/${task.project.id}`} className="hover:text-foreground truncate">
              {task.project.name}
              {task.client && ` · ${task.client.name}`}
            </Link>
          ) : (
            task.client && (
              <Link
                href={`/clients/${task.client.id}/workspace`}
                className="hover:text-foreground truncate"
              >
                {task.client.name}
              </Link>
            )
          )}
          {!hideNote && task.note && (
            <Link
              href={`/notes/${task.note.id}`}
              className="hover:text-foreground inline-flex max-w-48 items-center gap-1"
            >
              <FileText className="size-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{task.note.title || 'Untitled'}</span>
            </Link>
          )}
          {task.labels.map((label) => (
            <LabelChip key={label.id} label={label} link />
          ))}
        </div>
      </div>
    </li>
  );
}
