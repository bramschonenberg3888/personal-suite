'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { useTRPC } from '@/trpc/client';
import type { LinkTargetType } from '@/lib/notes/extract-refs';

// Live notes whose content mentions (or embeds as a sub-page) the target
export function MentionedIn({
  targetType,
  targetId,
}: {
  targetType: LinkTargetType;
  targetId: string;
}) {
  const trpc = useTRPC();
  const { data = [], isLoading } = useQuery(
    trpc.notes.backlinks.queryOptions({ targetType, targetId })
  );
  return (
    <section className="space-y-2 border-t pt-4" data-testid="mentioned-in">
      <h2 className="text-sm font-medium">Mentioned in</h2>
      {isLoading ? (
        <p className="text-muted-foreground text-sm">Loading…</p>
      ) : data.length === 0 ? (
        <p className="text-muted-foreground text-sm">Not mentioned in any note</p>
      ) : (
        <ul className="space-y-0.5">
          {data.map((note) => (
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
  );
}
