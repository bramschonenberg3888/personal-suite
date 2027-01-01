'use client';

import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { NotesSidebar } from './notes-sidebar';

// Desktop: tree on the left, note on the right. Phone: the tree is the /notes page itself and a
// note takes the full width.
export function NotesLayout({ children }: { children: React.ReactNode }) {
  const onIndex = usePathname() === '/notes';
  return (
    <div className="md:grid md:grid-cols-[16rem_minmax(0,1fr)] md:gap-8">
      <aside
        className={cn(
          'md:sticky md:top-0 md:max-h-[calc(100dvh-3rem)] md:self-start md:overflow-y-auto md:pb-4',
          !onIndex && 'hidden md:block'
        )}
      >
        <NotesSidebar />
      </aside>
      <div className={cn('min-w-0', onIndex && 'hidden md:block')}>{children}</div>
    </div>
  );
}
