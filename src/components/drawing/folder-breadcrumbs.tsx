'use client';

import { useTRPC } from '@/trpc/client';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { ChevronRight, Home } from 'lucide-react';

interface FolderBreadcrumbsProps {
  currentFolderId: string | null;
  onNavigate: (_id: string | null) => void;
}

export function FolderBreadcrumbs({ currentFolderId, onNavigate }: FolderBreadcrumbsProps) {
  const trpc = useTRPC();

  const { data: path } = useQuery(
    trpc.drawing.folder.getPath.queryOptions(
      { folderId: currentFolderId! },
      { enabled: !!currentFolderId }
    )
  );

  return (
    <nav className="flex items-center gap-1 text-sm">
      <Button
        variant="ghost"
        size="sm"
        className="h-11 px-2 md:h-8"
        onClick={() => onNavigate(null)}
        disabled={!currentFolderId}
      >
        <Home className="h-4 w-4" />
        <span className="sr-only">Home</span>
      </Button>

      {path?.map((segment, index) => (
        <div key={segment.id} className="flex items-center gap-1">
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
          <Button
            variant="ghost"
            size="sm"
            className="h-11 px-2 md:h-8"
            onClick={() => onNavigate(segment.id)}
            disabled={index === path.length - 1}
          >
            {segment.name}
          </Button>
        </div>
      ))}
    </nav>
  );
}
