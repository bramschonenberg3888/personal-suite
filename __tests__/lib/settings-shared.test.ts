import { describe, it, expect } from 'vitest';
import {
  DEFAULT_SETTINGS,
  mergeSettings,
  parseSettings,
  resolveNav,
  resolveStartPage,
  settingsPatchSchema,
} from '@/lib/settings/settings-shared';

const items = [{ href: '/' }, { href: '/hours' }, { href: '/tasks' }, { href: '/notes' }];
const hrefs = (list: { href: string }[]) => list.map((i) => i.href);

describe('parseSettings', () => {
  it('gives the defaults for nothing or garbage', () => {
    expect(parseSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('nope')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings([1, 2])).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps good fields and resets only the bad ones', () => {
    const parsed = parseSettings({
      accent: 'pink',
      startPage: 'not a path',
      home: { showToday: false, todayLimit: 9999 },
      tasks: 'broken',
    });
    expect(parsed.accent).toBe('pink');
    expect(parsed.startPage).toBe('/hours');
    expect(parsed.home).toEqual({ showToday: false, todayLimit: 8 });
    expect(parsed.tasks).toEqual(DEFAULT_SETTINGS.tasks);
  });

  it('defaults are what the app did before settings existed', () => {
    expect(DEFAULT_SETTINGS.startPage).toBe('/hours');
    expect(DEFAULT_SETTINGS.accent).toBe('blue');
    expect(DEFAULT_SETTINGS.capture.defaultDue).toBe('none');
  });
});

describe('mergeSettings', () => {
  it('replaces only the fields in the patch', () => {
    const merged = mergeSettings(DEFAULT_SETTINGS, {
      home: { todayLimit: 12 },
      nav: { hidden: ['/drawings'] },
    });
    expect(merged.home).toEqual({ showToday: true, todayLimit: 12 });
    expect(merged.nav).toEqual({ hidden: ['/drawings'], order: [] });
    expect(merged.accent).toBe('blue');
  });

  it('rejects invalid patches', () => {
    expect(settingsPatchSchema.safeParse({ tasks: { upcomingDays: 5 } }).success).toBe(false);
    expect(settingsPatchSchema.safeParse({ accent: 'red' }).success).toBe(false);
    expect(settingsPatchSchema.safeParse({ tasks: { upcomingDays: 30 } }).success).toBe(true);
  });
});

describe('resolveNav', () => {
  it('keeps the default order with default settings', () => {
    expect(hrefs(resolveNav(DEFAULT_SETTINGS, items))).toEqual(hrefs(items));
  });

  it('applies the saved order and puts unknown items at the end', () => {
    const settings = mergeSettings(DEFAULT_SETTINGS, {
      nav: { order: ['/notes', '/gone', '/hours'] },
    });
    expect(hrefs(resolveNav(settings, items))).toEqual(['/notes', '/hours', '/', '/tasks']);
  });

  it('hides items but never Home', () => {
    const settings = mergeSettings(DEFAULT_SETTINGS, { nav: { hidden: ['/', '/tasks'] } });
    expect(hrefs(resolveNav(settings, items))).toEqual(['/', '/hours', '/notes']);
  });
});

describe('resolveStartPage', () => {
  it('falls back to hours when the page is not in the navigation', () => {
    expect(resolveStartPage({ startPage: '/tasks' }, ['/', '/tasks'])).toBe('/tasks');
    expect(resolveStartPage({ startPage: '/gone' }, ['/', '/tasks'])).toBe('/hours');
  });
});
