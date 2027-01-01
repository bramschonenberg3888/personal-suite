'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  BlockNoteSchema,
  createExtension,
  defaultBlockSpecs,
  defaultInlineContentSpecs,
} from '@blocknote/core';
import { createReactBlockSpec, createReactInlineContentSpec } from '@blocknote/react';
import { FileText, Flag, Loader2, Repeat, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { TaskCheckbox } from '@/components/tasks/task-checkbox';
import { PRIORITY_CLASS } from '@/components/tasks/task-row';
import { formatDueDate, isOverdue } from '@/components/tasks/task-format';
import { useTaskActions } from '@/components/tasks/use-task-actions';
import type { TaskPriority } from '@/lib/tasks/task-shared';
import type { LinkTargetType } from '@/lib/notes/extract-refs';
import { useNoteEditor } from './note-editor-context';

// ---- Task block: shows a real Task, looked up live by id --------------------------------------

function NewTaskInput({
  onCreated,
  onCancel,
}: {
  onCreated: (_id: string) => void;
  onCancel: () => void;
}) {
  const { noteId } = useNoteEditor();
  const { create } = useTaskActions();
  const [title, setTitle] = useState('');

  const submit = async () => {
    const trimmed = title.trim();
    if (!trimmed) return onCancel();
    const task = await create.mutateAsync({ title: trimmed, noteId });
    onCreated(task.id);
  };

  return (
    <div className="flex w-full items-center gap-1" contentEditable={false}>
      <span className="flex size-8 shrink-0 items-center justify-center">
        <span className="border-muted-foreground/50 size-4.5 rounded-full border" />
      </span>
      <input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void submit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onCancel();
          }
        }}
        onBlur={() => {
          if (!create.isPending) void submit();
        }}
        placeholder="New task, press Enter to add"
        aria-label="New task title"
        maxLength={500}
        disabled={create.isPending}
        className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-base outline-none"
      />
      {create.isPending && <Loader2 className="text-muted-foreground size-4 animate-spin" />}
      {create.error && <span className="text-destructive text-xs">{create.error.message}</span>}
    </div>
  );
}

function TaskBlockView({ taskId, onRemove }: { taskId: string; onRemove: () => void }) {
  const { tasks, tasksLoaded, openTask, noteId } = useNoteEditor();
  const { setStatus } = useTaskActions();
  const task = tasks.get(taskId);

  if (!task) {
    if (!tasksLoaded) {
      return (
        <div className="bg-muted h-8 w-full animate-pulse rounded-md" contentEditable={false} />
      );
    }
    return (
      <div
        className="text-muted-foreground flex w-full items-center gap-2 text-sm"
        contentEditable={false}
        data-testid="task-block-deleted"
      >
        <span className="px-2 italic">Task deleted</span>
        <button
          type="button"
          onClick={onRemove}
          className="hover:text-foreground inline-flex items-center gap-1 rounded px-1 text-xs underline-offset-2 hover:underline"
        >
          <X className="size-3" aria-hidden="true" /> Remove
        </button>
      </div>
    );
  }

  const done = task.status === 'done';
  const priority = task.priority as TaskPriority;
  return (
    <div
      className="flex w-full items-center gap-1"
      contentEditable={false}
      data-testid="task-block"
    >
      <TaskCheckbox
        checked={done}
        onChange={(checked) => setStatus.mutate({ id: task.id, status: checked ? 'done' : 'todo' })}
        label={`Mark "${task.title}" as ${done ? 'not done' : 'done'}`}
        disabled={setStatus.isPending}
      />
      <button
        type="button"
        onClick={() => openTask(task.id)}
        className={cn(
          'min-w-0 truncate text-left hover:underline',
          done && 'text-muted-foreground line-through'
        )}
      >
        {task.title}
      </button>
      <span className="text-muted-foreground ml-2 flex shrink-0 items-center gap-2 text-xs">
        {task.dueDate && (
          <span className={cn(isOverdue(task) && 'text-destructive font-medium')}>
            {formatDueDate(task.dueDate)}
          </span>
        )}
        {task.recurrence && <Repeat className="size-3" aria-label="Repeats" />}
        {priority !== 'none' && (
          <Flag
            className={cn('size-3', PRIORITY_CLASS[priority])}
            aria-label={`${priority} priority`}
          />
        )}
        {task.note && task.note.id !== noteId && (
          <Link href={`/notes/${task.note.id}`} className="hover:text-foreground truncate">
            from {task.note.title || 'Untitled'}
          </Link>
        )}
      </span>
    </div>
  );
}

export const TaskBlock = createReactBlockSpec(
  { type: 'task', propSchema: { taskId: { default: '' } }, content: 'none' },
  {
    render: ({ block, editor }) =>
      block.props.taskId ? (
        <TaskBlockView taskId={block.props.taskId} onRemove={() => editor.removeBlocks([block])} />
      ) : (
        <NewTaskInput
          onCreated={(taskId) => editor.updateBlock(block, { props: { taskId } })}
          onCancel={() => editor.removeBlocks([block])}
        />
      ),
  }
);

// ---- Page block: a link to a sub-page --------------------------------------------------------

function PageBlockView({ noteId, onRemove }: { noteId: string; onRemove: () => void }) {
  const { refs, refsLoaded } = useNoteEditor();
  const title = refs[`note:${noteId}`];
  if (title === undefined && refsLoaded) {
    return (
      <div
        className="text-muted-foreground flex items-center gap-2 text-sm"
        contentEditable={false}
      >
        <FileText className="size-4" aria-hidden="true" />
        <span className="italic">Page deleted</span>
        <button type="button" onClick={onRemove} className="text-xs hover:underline">
          Remove
        </button>
      </div>
    );
  }
  return (
    <Link
      href={`/notes/${noteId}`}
      contentEditable={false}
      className="hover:bg-muted flex w-full items-center gap-2 rounded-md px-1 py-1 font-medium"
    >
      <FileText className="text-muted-foreground size-4" aria-hidden="true" />
      <span className="underline decoration-muted-foreground/40 underline-offset-4">
        {title ?? '…'}
      </span>
    </Link>
  );
}

export const PageBlock = createReactBlockSpec(
  { type: 'page', propSchema: { noteId: { default: '' } }, content: 'none' },
  {
    render: ({ block, editor }) => (
      <PageBlockView noteId={block.props.noteId} onRemove={() => editor.removeBlocks([block])} />
    ),
  }
);

// ---- Mention: @note, @task, @project, @client, @label -----------------------------------------

export const MENTION_HREF: Record<Exclude<LinkTargetType, 'task'>, (_id: string) => string> = {
  note: (id) => `/notes/${id}`,
  project: (id) => `/projects/${id}`,
  client: (id) => `/clients/${id}/workspace`,
  label: (id) => `/labels/${id}`,
};

function MentionView({
  targetType,
  targetId,
  label,
}: {
  targetType: string;
  targetId: string;
  label: string;
}) {
  const { refs, refsLoaded, openTask } = useNoteEditor();
  const current = refs[`${targetType}:${targetId}`];
  const deleted = refsLoaded && current === undefined;
  const text = `@${current ?? label}`;
  const classes = cn(
    'note-mention rounded px-1 py-0.5 text-[0.95em] font-medium',
    deleted
      ? 'bg-muted text-muted-foreground line-through'
      : 'bg-primary/10 text-primary hover:bg-primary/15'
  );
  if (deleted) {
    return (
      <span className={classes} title="Deleted" data-testid="mention-deleted">
        {text} <span className="sr-only">(deleted)</span>
      </span>
    );
  }
  if (targetType === 'task') {
    return (
      <button type="button" className={classes} onClick={() => openTask(targetId)}>
        {text}
      </button>
    );
  }
  const href = MENTION_HREF[targetType as keyof typeof MENTION_HREF];
  return href ? (
    <Link href={href(targetId)} className={classes}>
      {text}
    </Link>
  ) : (
    <span className={classes}>{text}</span>
  );
}

export const Mention = createReactInlineContentSpec(
  {
    type: 'mention',
    propSchema: {
      targetType: { default: 'note' },
      targetId: { default: '' },
      label: { default: '' },
    },
    content: 'none',
  },
  {
    render: ({ inlineContent }) => (
      <MentionView
        targetType={inlineContent.props.targetType}
        targetId={inlineContent.props.targetId}
        label={inlineContent.props.label}
      />
    ),
  }
);

// ---- Schema ----------------------------------------------------------------------------------

// `[] ` on an empty line makes a real task instead of BlockNote's plain checkbox. The built-in
// checklist keeps working from the / menu, but its own `[] ` rule is removed with its extensions.
export const taskInputRule = createExtension({
  key: 'task-input-rule',
  inputRules: [
    {
      find: /^\s?\[\s*\]\s$/,
      replace: () => ({ type: 'task', props: { taskId: '' } }),
    },
  ],
});

// No audio, video or generic file blocks: only images can be uploaded
const { audio: _audio, video: _video, file: _file, ...blockSpecs } = defaultBlockSpecs;

export const noteSchema = BlockNoteSchema.create({
  blockSpecs: {
    ...blockSpecs,
    checkListItem: { ...defaultBlockSpecs.checkListItem, extensions: [] },
    task: TaskBlock(),
    page: PageBlock(),
  },
  inlineContentSpecs: { ...defaultInlineContentSpecs, mention: Mention },
});

export type NoteEditorInstance = typeof noteSchema.BlockNoteEditor;
export type NoteBlock = typeof noteSchema.PartialBlock;
