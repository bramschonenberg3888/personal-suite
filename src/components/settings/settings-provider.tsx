'use client';

import { createContext, useContext } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTRPC } from '@/trpc/client';
import {
  DEFAULT_SETTINGS,
  mergeSettings,
  type Settings,
  type SettingsPatch,
} from '@/lib/settings/settings-shared';

const InitialSettingsContext = createContext<Settings | undefined>(undefined);

// The dashboard layout passes the saved settings down, so the first paint already has the right
// navigation instead of flashing the defaults.
export function SettingsProvider({
  initial,
  children,
}: {
  initial: Settings;
  children: React.ReactNode;
}) {
  return <InitialSettingsContext value={initial}>{children}</InitialSettingsContext>;
}

export function useSettings(): Settings {
  const trpc = useTRPC();
  const initial = useContext(InitialSettingsContext);
  const { data } = useQuery({
    ...trpc.settings.get.queryOptions(),
    initialData: initial,
    staleTime: 5 * 60_000,
  });
  return data ?? DEFAULT_SETTINGS;
}

export function useUpdateSettings() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const key = trpc.settings.get.queryKey();
  return useMutation(
    trpc.settings.update.mutationOptions({
      // Show the change at once; the server's merged copy replaces it when it arrives
      onMutate: async (patch: SettingsPatch) => {
        await queryClient.cancelQueries({ queryKey: key });
        queryClient.setQueryData<Settings>(key, (old) =>
          mergeSettings(old ?? DEFAULT_SETTINGS, patch)
        );
      },
      onSuccess: (saved) => queryClient.setQueryData(key, saved),
      onError: () => queryClient.invalidateQueries({ queryKey: key }),
    })
  );
}
