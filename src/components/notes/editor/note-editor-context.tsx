'use client';

import { createContext, useContext } from 'react';
import type { TaskRow } from '@/components/workspace/types';

export interface NoteEditorContextValue {
  noteId: string;
  // Live tasks behind the note's task blocks; `tasksLoaded` tells "missing" apart from "not fetched yet"
  tasks: Map<string, TaskRow>;
  tasksLoaded: boolean;
  // Current names of mentioned items and sub-pages, keyed `type:id`; missing = deleted
  refs: Record<string, string>;
  refsLoaded: boolean;
  openTask: (_taskId: string) => void;
}

export const NoteEditorContext = createContext<NoteEditorContextValue | null>(null);

export function useNoteEditor(): NoteEditorContextValue {
  const value = useContext(NoteEditorContext);
  if (!value) throw new Error('useNoteEditor must be used inside the note editor');
  return value;
}
