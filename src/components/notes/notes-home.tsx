'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { useTRPC } from '@/trpc/client';
import { PageHeader } from '@/components/layout/page-header';

const RECENT = 12;

export function NotesHome() {
  const trpc = useTRPC();
  const { data = [] } = useQuery(trpc.notes.tree.queryOptions());
  const recent = [...data]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, RECENT);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notes"
        description="Type / for blocks, @ to mention a note, task, project, client or label, and [] for a task."
      />
      <section className="space-y-2">
        <h2 className="text-sm font-medium">Recently edited</h2>
        {recent.length === 0 ? (
          <p className="text-muted-foreground text-sm">No notes yet. Start with New note.</p>
        ) : (
          <ul className="space-y-0.5">
            {recent.map((note) => (
              <li key={note.id}>
                <Link
                  href={`/notes/${note.id}`}
                  className="hover:bg-muted flex items-center gap-2 rounded-md px-2 py-1.5 text-sm"
                >
                  <span className="text-muted-foreground">
                    {note.icon ?? <FileText className="size-4" />}
                  </span>
                  {note.title || 'Untitled'}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
