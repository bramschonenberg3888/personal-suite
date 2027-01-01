'use client';

import { useState } from 'react';
import type { TaskRow } from '@/components/workspace/types';
import { TaskDetailDialog } from './task-detail-dialog';
import { TaskRowItem } from './task-row';
import { useTaskActions } from './use-task-actions';

interface TaskListProps {
  tasks: TaskRow[];
  emptyText?: string;
  hideNote?: boolean;
}

export function TaskList({ tasks, emptyText = 'No tasks', hideNote }: TaskListProps) {
  const { setStatus } = useTaskActions();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = tasks.find((t) => t.id === openId) ?? null;
  const pendingId = setStatus.isPending ? setStatus.variables?.id : undefined;

  if (tasks.length === 0) {
    return <p className="text-muted-foreground py-4 text-sm">{emptyText}</p>;
  }
  return (
    <>
      <ul className="space-y-0.5">
        {tasks.map((task) => (
          <TaskRowItem
            key={task.id}
            task={task}
            hideNote={hideNote}
            pending={pendingId === task.id}
            onToggle={(t, done) => setStatus.mutate({ id: t.id, status: done ? 'done' : 'todo' })}
            onOpen={(t) => setOpenId(t.id)}
          />
        ))}
      </ul>
      {open && <TaskDetailDialog key={open.id} task={open} onClose={() => setOpenId(null)} />}
    </>
  );
}
