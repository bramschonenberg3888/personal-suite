'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { isCaptureShortcut } from '@/lib/shortcuts';
import type { CaptureMode } from './capture-form';

const CaptureDialog = dynamic(() => import('./capture-dialog').then((m) => m.CaptureDialog), {
  ssr: false,
});

export interface CaptureOptions {
  mode?: CaptureMode;
  text?: string;
}

const CaptureContext = createContext<{ openCapture: (_options?: CaptureOptions) => void }>({
  openCapture: () => {},
});

export function useCapture() {
  return useContext(CaptureContext);
}

export function CaptureHost({ children }: { children: React.ReactNode }) {
  // A new key each time it opens, so the form always starts clean
  const [session, setSession] = useState<{ key: number; options: CaptureOptions } | null>(null);

  const openCapture = useCallback((options: CaptureOptions = {}) => {
    setSession((current) => current ?? { key: Date.now(), options });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isCaptureShortcut(e)) return;
      e.preventDefault();
      openCapture();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openCapture]);

  const value = useMemo(() => ({ openCapture }), [openCapture]);
  return (
    <CaptureContext value={value}>
      {children}
      {session && (
        <CaptureDialog
          key={session.key}
          options={session.options}
          onClose={() => setSession(null)}
        />
      )}
    </CaptureContext>
  );
}
