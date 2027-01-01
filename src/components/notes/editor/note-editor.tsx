'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTheme } from 'next-themes';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { filterSuggestionItems, insertOrUpdateBlockForSlashMenu } from '@blocknote/core';
import {
  SuggestionMenuController,
  getDefaultReactSlashMenuItems,
  useCreateBlockNote,
  type DefaultReactSuggestionItem,
} from '@blocknote/react';
import { BlockNoteView } from '@blocknote/shadcn';
import '@blocknote/shadcn/style.css';
import { CheckSquare, FileText } from 'lucide-react';
import { useTRPC } from '@/trpc/client';
import { useDebounce } from '@/hooks/use-debounce';
import { extractRefs, type NoteRef } from '@/lib/notes/extract-refs';
import { TaskDetailDialog } from '@/components/tasks/task-detail-dialog';
import { IMAGE_TYPES, MAX_IMAGE_MB, fileToBase64 } from '../note-image';
import { NoteEditorContext, type NoteEditorContextValue } from './note-editor-context';
import { noteSchema, taskInputRule, type NoteBlock, type NoteEditorInstance } from './schema';

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

const SAVE_DELAY_MS = 1000;

interface NoteEditorProps {
  noteId: string;
  initialContent: unknown;
  onSaveStateChange?: (_state: SaveState) => void;
}

function refsKey(refs: NoteRef[]): NoteRef[] {
  return [...refs].sort((a, b) =>
    `${a.targetType}:${a.targetId}`.localeCompare(`${b.targetType}:${b.targetId}`)
  );
}

export default function NoteEditor({ noteId, initialContent, onSaveStateChange }: NoteEditorProps) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { resolvedTheme } = useTheme();
  const uploadImage = useMutation(trpc.notes.uploadImage.mutationOptions());
  const createNote = useMutation(trpc.notes.create.mutationOptions());

  const editor = useCreateBlockNote(
    {
      schema: noteSchema,
      initialContent:
        Array.isArray(initialContent) && initialContent.length > 0
          ? (initialContent as NoteBlock[])
          : undefined,
      extensions: [taskInputRule],
      uploadFile: async (file: File) => {
        if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) {
          throw new Error('Use a PNG, JPG, WebP or GIF image');
        }
        if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
          throw new Error(`Image too large (max ${MAX_IMAGE_MB} MB)`);
        }
        const { url } = await uploadImage.mutateAsync({
          noteId,
          base64: await fileToBase64(file),
          mimeType: file.type as (typeof IMAGE_TYPES)[number],
        });
        return url;
      },
    },
    [noteId]
  );

  // What the blocks point at: task ids for the live task rows, refs for mention/page names
  const [refs, setRefs] = useState(() => extractRefs(initialContent));
  const taskIds = useMemo(() => [...refs.taskIds].sort(), [refs.taskIds]);
  const mentionRefs = useMemo(() => refsKey(refs.mentions), [refs.mentions]);

  const tasksQuery = useQuery(
    trpc.tasks.byIds.queryOptions({ ids: taskIds }, { placeholderData: keepPreviousData })
  );
  const refsQuery = useQuery(
    trpc.workspace.resolveRefs.queryOptions(
      { refs: mentionRefs },
      { placeholderData: keepPreviousData, enabled: mentionRefs.length > 0 }
    )
  );

  // ---- Autosave ----
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const dirty = useRef(false);
  const saveContent = useMutation(trpc.notes.saveContent.mutationOptions());

  useEffect(() => onSaveStateChange?.(saveState), [saveState, onSaveStateChange]);

  const save = useCallback(async () => {
    if (!dirty.current) return;
    dirty.current = false;
    setSaveState('saving');
    const content = editor.document as unknown as Record<string, unknown>[];
    // Keep the cached note in step, so reopening it doesn't start the editor from stale content
    queryClient.setQueryData(trpc.notes.byId.queryKey({ id: noteId }), (old) =>
      old ? { ...old, content: content as unknown as typeof old.content } : old
    );
    try {
      await saveContent.mutateAsync({ id: noteId, content });
      setSaveState(dirty.current ? 'dirty' : 'saved');
      queryClient.invalidateQueries(trpc.notes.backlinks.pathFilter());
      queryClient.invalidateQueries(trpc.tasks.list.pathFilter());
    } catch {
      dirty.current = true;
      setSaveState('error');
    }
  }, [editor, noteId, queryClient, saveContent, trpc]);

  const debouncedSave = useDebounce(() => void save(), SAVE_DELAY_MS);
  const updateRefs = useDebounce(() => setRefs(extractRefs(editor.document)), 300);

  const onChange = useCallback(() => {
    dirty.current = true;
    setSaveState('dirty');
    debouncedSave();
    updateRefs();
  }, [debouncedSave, updateRefs]);

  // Leaving the page (or switching notes) saves what is pending right away
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  }, [save]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.current) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      void saveRef.current();
    };
  }, []);

  // ---- Menus ----
  const getSlashItems = useCallback(
    async (query: string) => {
      const custom: DefaultReactSuggestionItem[] = [
        {
          title: 'Task',
          subtext: 'A real task, also listed under Tasks',
          aliases: ['todo', 'task', 'checkbox'],
          group: 'Notes & tasks',
          icon: <CheckSquare size={18} />,
          onItemClick: () =>
            insertOrUpdateBlockForSlashMenu(editor, { type: 'task', props: { taskId: '' } }),
        },
        {
          title: 'Page',
          subtext: 'A sub-page inside this note',
          aliases: ['page', 'subpage', 'child'],
          group: 'Notes & tasks',
          icon: <FileText size={18} />,
          onItemClick: () => {
            void createNote.mutateAsync({ parentId: noteId, title: 'Untitled' }).then((child) => {
              insertOrUpdateBlockForSlashMenu(editor, {
                type: 'page',
                props: { noteId: child.id },
              });
              queryClient.invalidateQueries(trpc.notes.pathFilter());
            });
          },
        },
      ];
      return filterSuggestionItems([...custom, ...getDefaultReactSlashMenuItems(editor)], query);
    },
    [createNote, editor, noteId, queryClient, trpc]
  );

  const getMentionItems = useCallback(
    async (query: string): Promise<DefaultReactSuggestionItem[]> => {
      const options = await queryClient.fetchQuery(
        trpc.workspace.mentionSearch.queryOptions({ query: query.slice(0, 100) })
      );
      return options
        .filter((o) => !(o.targetType === 'note' && o.targetId === noteId))
        .map((o) => ({
          title: o.label,
          subtext: o.hint ?? undefined,
          group: o.hint ?? undefined,
          onItemClick: () =>
            (editor as NoteEditorInstance).insertInlineContent([
              {
                type: 'mention',
                props: { targetType: o.targetType, targetId: o.targetId, label: o.label },
              },
              ' ',
            ]),
        }));
    },
    [editor, noteId, queryClient, trpc]
  );

  // ---- Context for the custom blocks ----
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const tasksById = useMemo(
    () => new Map((tasksQuery.data ?? []).map((t) => [t.id, t])),
    [tasksQuery.data]
  );
  const context = useMemo<NoteEditorContextValue>(
    () => ({
      noteId,
      tasks: tasksById,
      tasksLoaded: tasksQuery.isSuccess && !tasksQuery.isPlaceholderData,
      refs: refsQuery.data ?? {},
      refsLoaded: refsQuery.isSuccess && !refsQuery.isPlaceholderData,
      openTask: setOpenTaskId,
    }),
    [
      noteId,
      tasksById,
      tasksQuery.isSuccess,
      tasksQuery.isPlaceholderData,
      refsQuery.data,
      refsQuery.isSuccess,
      refsQuery.isPlaceholderData,
    ]
  );
  const openTask = openTaskId ? tasksById.get(openTaskId) : undefined;
  // A task mentioned (not embedded) is not in tasksById; fetch it on demand
  const mentionedTask = useQuery(
    trpc.tasks.byIds.queryOptions(
      { ids: openTaskId ? [openTaskId] : [] },
      { enabled: !!openTaskId && !openTask }
    )
  );
  const dialogTask = openTask ?? mentionedTask.data?.[0];

  return (
    <NoteEditorContext.Provider value={context}>
      <BlockNoteView
        editor={editor}
        onChange={onChange}
        theme={resolvedTheme === 'dark' ? 'dark' : 'light'}
        slashMenu={false}
        className="note-editor -mx-2 sm:-mx-12"
        data-testid="note-editor"
      >
        <SuggestionMenuController triggerCharacter="/" getItems={getSlashItems} />
        <SuggestionMenuController triggerCharacter="@" getItems={getMentionItems} />
      </BlockNoteView>
      {dialogTask && (
        <TaskDetailDialog
          key={dialogTask.id}
          task={dialogTask}
          onClose={() => setOpenTaskId(null)}
        />
      )}
    </NoteEditorContext.Provider>
  );
}
