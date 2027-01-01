'use client';

import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTRPC } from '@/trpc/client';
import type { LabelGroupRow } from './types';

// The user's label groups in their own order. `groupName` falls back to the key for a label whose
// group is gone or still loading.
export function useLabelGroups() {
  const trpc = useTRPC();
  const query = useQuery({ ...trpc.labelGroups.list.queryOptions(), staleTime: 60_000 });
  const groups = query.data ?? EMPTY;
  const groupName = useCallback(
    (key: string) => groups.find((g) => g.key === key)?.name ?? key,
    [groups]
  );
  return { groups, groupName, isLoading: query.isPending };
}

const EMPTY: LabelGroupRow[] = [];
