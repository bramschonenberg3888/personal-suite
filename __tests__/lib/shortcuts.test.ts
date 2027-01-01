import { describe, it, expect } from 'vitest';
import { isCaptureShortcut, isPaletteShortcut } from '@/lib/shortcuts';

const key = (over: Partial<KeyboardEvent>) => ({
  key: '',
  code: '',
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...over,
});

describe('shortcuts', () => {
  it('Ctrl or Cmd+K opens the palette, nothing else does', () => {
    expect(isPaletteShortcut(key({ key: 'k', ctrlKey: true }))).toBe(true);
    expect(isPaletteShortcut(key({ key: 'K', metaKey: true }))).toBe(true);
    expect(isPaletteShortcut(key({ key: 'k' }))).toBe(false);
    expect(isPaletteShortcut(key({ key: 'k', ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isPaletteShortcut(key({ key: 'j', ctrlKey: true }))).toBe(false);
  });

  it('Alt+N opens capture whatever character the layout types', () => {
    expect(isCaptureShortcut(key({ code: 'KeyN', key: 'ñ', altKey: true }))).toBe(true);
    expect(isCaptureShortcut(key({ code: 'KeyN', key: 'n' }))).toBe(false);
    expect(isCaptureShortcut(key({ code: 'KeyN', altKey: true, ctrlKey: true }))).toBe(false);
  });
});
