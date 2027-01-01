'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { CAPTURE_SHORTCUT_LABEL } from '@/lib/shortcuts';
import { CaptureForm, type CaptureResult } from './capture-form';
import type { CaptureOptions } from './capture-host';

export function CaptureDialog({
  options,
  onClose,
}: {
  options: CaptureOptions;
  onClose: () => void;
}) {
  const [saved, setSaved] = useState<CaptureResult | null>(null);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Quick capture</DialogTitle>
          <DialogDescription>
            One line is enough. Open it from anywhere with {CAPTURE_SHORTCUT_LABEL}.
          </DialogDescription>
        </DialogHeader>
        <CaptureForm initialMode={options.mode} initialText={options.text} onDone={setSaved} />
        {saved && (
          <p role="status" className="text-success flex items-center gap-2 text-sm">
            <Check className="size-4 shrink-0" />
            <span className="min-w-0 truncate">
              {saved.kind === 'task'
                ? `Added “${saved.title}”${saved.inbox ? ' to the Inbox' : ''}`
                : `Saved note “${saved.title || 'Untitled'}”`}
            </span>
            {saved.kind === 'note' && (
              <Link
                href={`/notes/${saved.id}`}
                onClick={onClose}
                className="text-primary shrink-0 hover:underline"
              >
                Open
              </Link>
            )}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
