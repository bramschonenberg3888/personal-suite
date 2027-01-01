'use client';

import { Plus, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCapture } from '@/components/capture/capture-host';
import { useCommandPalette } from '@/components/command/command-host';

// Phone only: capture and search without a keyboard. Sits above the bottom bar and its safe area.
export function MobileActions() {
  const palette = useCommandPalette();
  const { openCapture } = useCapture();
  return (
    <div className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 flex flex-col gap-3 md:hidden">
      <Button
        variant="secondary"
        size="icon"
        aria-label="Search"
        onClick={palette.open}
        className="size-12 rounded-full shadow-md"
      >
        <Search />
      </Button>
      <Button
        size="icon"
        aria-label="Quick capture"
        onClick={() => openCapture()}
        className="size-14 rounded-full shadow-lg"
      >
        <Plus className="size-6" />
      </Button>
    </div>
  );
}
