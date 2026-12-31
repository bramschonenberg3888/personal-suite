'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { useTheme } from 'next-themes';
import { ExcalidrawWrapper } from './excalidraw-wrapper';
import { useTRPC } from '@/trpc/client';
import { useMutation } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Loader2, Save } from 'lucide-react';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';

interface DrawingCanvasProps {
  drawingId: string;
  title: string;
  initialElements: unknown[];
  initialAppState?: Record<string, unknown> | null;
  initialFiles?: Record<string, { mimeType: string; dataUrl: string }>;
  libraryItems?: unknown[];
  // eslint-disable-next-line no-unused-vars
  onLibraryChange?: (items: unknown[]) => void;
}

export function DrawingCanvas({
  drawingId,
  title,
  initialElements,
  initialAppState,
  initialFiles,
  libraryItems,
  onLibraryChange,
}: DrawingCanvasProps) {
  const trpc = useTRPC();

  const [timestamp] = useState(() => Date.now());
  const [excalidrawAPI, setExcalidrawAPI] = useState<ExcalidrawImperativeAPI | null>(null);
  const { resolvedTheme } = useTheme();

  const updateDrawing = useMutation(trpc.drawing.update.mutationOptions());
  const saveFilesMutation = useMutation(trpc.drawing.saveFiles.mutationOptions());

  const isSaving = updateDrawing.isPending || saveFilesMutation.isPending;

  const handleSave = async () => {
    if (!excalidrawAPI) return;

    try {
      const elements = excalidrawAPI.getSceneElements();
      const appState = excalidrawAPI.getAppState();
      const files = excalidrawAPI.getFiles();

      // Convert readonly array to plain array for serialization
      const elementsArray = JSON.parse(JSON.stringify(elements));

      // Save elements and appState
      await updateDrawing.mutateAsync({
        id: drawingId,
        elements: elementsArray,
        appState: {
          viewBackgroundColor: appState.viewBackgroundColor,
          currentItemStrokeColor: appState.currentItemStrokeColor,
          currentItemBackgroundColor: appState.currentItemBackgroundColor,
          currentItemFillStyle: appState.currentItemFillStyle,
          currentItemStrokeWidth: appState.currentItemStrokeWidth,
          currentItemStrokeStyle: appState.currentItemStrokeStyle,
          currentItemRoughness: appState.currentItemRoughness,
          currentItemOpacity: appState.currentItemOpacity,
          currentItemFontFamily: appState.currentItemFontFamily,
          currentItemFontSize: appState.currentItemFontSize,
          currentItemTextAlign: appState.currentItemTextAlign,
          currentItemStartArrowhead: appState.currentItemStartArrowhead,
          currentItemEndArrowhead: appState.currentItemEndArrowhead,
          currentItemRoundness: appState.currentItemRoundness,
          gridSize: appState.gridSize,
          gridModeEnabled: appState.gridModeEnabled,
        },
      });

      // Save files if any
      if (files && typeof files === 'object') {
        const fileEntries = Object.entries(files)
          .filter(([, file]: [string, any]) => file?.dataURL)
          .map(([fileId, file]: [string, any]) => ({
            fileId,
            mimeType: file.mimeType,
            dataUrl: file.dataURL,
          }));

        if (fileEntries.length > 0) {
          await saveFilesMutation.mutateAsync({
            drawingId,
            files: fileEntries,
          });
        }
      }
    } catch {
      // Error is handled by tRPC mutation state
    }
  };

  // Convert initial files to Excalidraw format
  const initialBinaryFiles = useMemo(() => {
    if (!initialFiles) return undefined;
    return Object.fromEntries(
      Object.entries(initialFiles).map(([fileId, file]) => [
        fileId,
        {
          id: fileId,
          mimeType: file.mimeType,
          dataURL: file.dataUrl,
          created: timestamp,
        },
      ])
    );
  }, [initialFiles, timestamp]);

  // Clean up app state for Excalidraw
  const cleanAppState = initialAppState
    ? {
        viewBackgroundColor: (initialAppState.viewBackgroundColor as string) || '#ffffff',
      }
    : undefined;

  const handleLibraryChange = onLibraryChange
    ? (items: any) => onLibraryChange(items as unknown[])
    : undefined;

  // Save lives in the header so it never covers Excalidraw's toolbar on a phone
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b px-4 py-2 md:gap-4">
        <Button asChild variant="ghost" size="icon" className="size-11 shrink-0 md:size-9">
          <Link href="/drawings" aria-label="Back to drawings">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
        <Button onClick={handleSave} disabled={isSaving || !excalidrawAPI} size="sm">
          {isSaving ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Saving...
            </>
          ) : (
            <>
              <Save className="mr-2 h-4 w-4" />
              Save
            </>
          )}
        </Button>
      </div>

      <div className="min-h-0 flex-1">
        <ExcalidrawWrapper
          excalidrawAPI={setExcalidrawAPI}
          theme={resolvedTheme === 'dark' ? 'dark' : 'light'}
          initialData={
            {
              elements: initialElements,
              appState: cleanAppState,
              files: initialBinaryFiles,
              libraryItems: libraryItems,
            } as any
          }
          onLibraryChange={handleLibraryChange}
        />
      </div>
    </div>
  );
}
