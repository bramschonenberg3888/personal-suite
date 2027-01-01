'use client';

import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CaptureForm, type CaptureMode, type CaptureResult } from './capture-form';

// What the share sheet sends: a page title, some text and a URL, all optional
function sharedText(mode: CaptureMode, title: string, text: string, url: string): string {
  if (mode === 'note')
    return [title, [text, url].filter(Boolean).join('\n')].filter(Boolean).join('\n');
  return [title || text, url].filter(Boolean).join(' ');
}

function CaptureScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const modeParam = params.get('mode');
  const mode: CaptureMode | undefined =
    modeParam === 'task' || modeParam === 'note' ? modeParam : undefined;
  const title = params.get('title') ?? '';
  const text = params.get('text') ?? '';
  const url = params.get('url') ?? '';
  // A share without an explicit mode is most often a link to keep, so it starts as a task
  const effectiveMode = mode ?? (title || text || url ? 'task' : undefined);

  const done = (result: CaptureResult) => {
    if (result.kind === 'note') router.replace(`/notes/${result.id}`);
    else if (window.history.length > 1) router.back();
    else router.replace('/tasks');
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-start p-4 pt-[max(1rem,env(safe-area-inset-top))]">
      <Card>
        <CardHeader>
          <CardTitle>Quick capture</CardTitle>
        </CardHeader>
        <CardContent>
          <CaptureForm
            initialMode={effectiveMode}
            initialText={sharedText(effectiveMode ?? 'task', title, text, url)}
            onDone={done}
          />
        </CardContent>
      </Card>
    </main>
  );
}

export function CapturePage() {
  return (
    <Suspense>
      <CaptureScreen />
    </Suspense>
  );
}
