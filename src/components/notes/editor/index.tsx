'use client';

import dynamic from 'next/dynamic';
import { Skeleton } from '@/components/ui/skeleton';

export type { SaveState } from './note-editor';

// BlockNote (ProseMirror) is big and browser-only, so it loads on the note page only
export const NoteEditor = dynamic(() => import('./note-editor'), {
  ssr: false,
  loading: () => (
    <div className="space-y-3 py-2">
      <Skeleton className="h-5 w-3/4" />
      <Skeleton className="h-5 w-1/2" />
      <Skeleton className="h-5 w-2/3" />
    </div>
  ),
});
