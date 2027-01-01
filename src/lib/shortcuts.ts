// Keyboard shortcuts in one place. Matchers take the event, so browser and tests share them.
export const PALETTE_SHORTCUT_LABEL = 'Ctrl K';
export const CAPTURE_SHORTCUT_LABEL = 'Alt N';

type KeyEventLike = Pick<
  KeyboardEvent,
  'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'
>;

export function isPaletteShortcut(e: KeyEventLike): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k';
}

// `code`, not `key`: on a Mac Alt+N types a different character
export function isCaptureShortcut(e: KeyEventLike): boolean {
  return e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyN';
}

// BlockNote uses Ctrl/Cmd+K for links, so the palette leaves the note editor alone
export function isInNoteEditor(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('.bn-editor') !== null;
}
