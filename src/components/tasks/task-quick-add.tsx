'use client';

import { useId, useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useTaskActions } from './use-task-actions';

interface TaskQuickAddProps {
  defaultDueDate?: string;
  clientId?: string;
  projectId?: string;
  labelIds?: string[];
}

export function TaskQuickAdd({ defaultDueDate, clientId, projectId, labelIds }: TaskQuickAddProps) {
  const id = useId();
  const { create } = useTaskActions();
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState(defaultDueDate ?? '');
  // A new default (another tab) resets the date but keeps what was typed
  const [prevDefault, setPrevDefault] = useState(defaultDueDate);
  if (defaultDueDate !== prevDefault) {
    setPrevDefault(defaultDueDate);
    setDueDate(defaultDueDate ?? '');
  }

  const submit = async () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    await create.mutateAsync({
      title: trimmed,
      dueDate: dueDate || null,
      ...(projectId ? { projectId } : clientId ? { clientId } : {}),
      ...(labelIds && { labelIds }),
    });
    setTitle('');
  };

  return (
    <form
      className="flex flex-col gap-2 sm:flex-row sm:flex-wrap"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <label htmlFor={`${id}-title`} className="sr-only">
        New task
      </label>
      <Input
        id={`${id}-title`}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Add a task…"
        maxLength={500}
        className="h-11 flex-1 md:h-9"
      />
      <div className="flex gap-2">
        <label htmlFor={`${id}-due`} className="sr-only">
          Due date
        </label>
        <Input
          id={`${id}-due`}
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          className="h-11 flex-1 sm:w-40 md:h-9"
        />
        <Button type="submit" disabled={!title.trim() || create.isPending} className="h-11 md:h-9">
          {create.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
          Add
        </Button>
      </div>
      {create.error && (
        <p role="alert" className="text-destructive text-sm sm:basis-full">
          {create.error.message}
        </p>
      )}
    </form>
  );
}
