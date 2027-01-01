'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTRPC } from '@/trpc/client';

// Task changes show up in task lists, note task blocks and hub pages, so refresh them all
export function useTaskActions() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const onSuccess = () => queryClient.invalidateQueries(trpc.tasks.pathFilter());

  const setStatus = useMutation(trpc.tasks.setStatus.mutationOptions({ onSuccess }));
  const create = useMutation(trpc.tasks.create.mutationOptions({ onSuccess }));
  const update = useMutation(trpc.tasks.update.mutationOptions({ onSuccess }));
  const remove = useMutation(
    trpc.tasks.delete.mutationOptions({
      onSuccess: () => {
        onSuccess();
        queryClient.invalidateQueries(trpc.notes.backlinks.pathFilter());
      },
    })
  );
  return { setStatus, create, update, remove };
}
