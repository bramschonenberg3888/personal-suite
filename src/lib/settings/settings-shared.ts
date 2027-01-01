// Pure helpers with no Prisma import, so browser code can use them too.
import { z } from 'zod';

export const ACCENTS = ['blue', 'violet', 'pink', 'teal', 'green', 'orange', 'slate'] as const;
export type Accent = (typeof ACCENTS)[number];

export const ACCENT_LABELS: Record<Accent, string> = {
  blue: 'Blue',
  violet: 'Violet',
  pink: 'Pink',
  teal: 'Teal',
  green: 'Green',
  orange: 'Orange',
  slate: 'Slate',
};

export const ACCENT_STORAGE_KEY = 'accent';
export const UPCOMING_DAY_OPTIONS = [7, 14, 30, 60] as const;
export const TASK_DEFAULT_VIEWS = ['last', 'today', 'upcoming', 'inbox', 'all'] as const;
export type TaskDefaultView = (typeof TASK_DEFAULT_VIEWS)[number];

// Home is always shown, so it can never be hidden or lost from the order
export const PINNED_NAV_HREF = '/';

const href = z
  .string()
  .max(100)
  .regex(/^\/[a-z-]*$/);

// Validators only; the defaults are below, so a patch (all fields optional) never gains defaults
const sections = {
  startPage: href,
  nav: z.object({ hidden: z.array(href).max(20), order: z.array(href).max(20) }),
  accent: z.enum(ACCENTS),
  home: z.object({
    showToday: z.boolean(),
    todayLimit: z.number().int().min(3).max(50),
  }),
  tasks: z.object({
    upcomingDays: z
      .number()
      .int()
      .refine((n) => (UPCOMING_DAY_OPTIONS as readonly number[]).includes(n)),
    defaultView: z.enum(TASK_DEFAULT_VIEWS),
  }),
  capture: z.object({
    defaultMode: z.enum(['task', 'note']),
    defaultDue: z.enum(['none', 'today']),
  }),
};

export const settingsSchema = z.object(sections);
export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  startPage: '/hours',
  nav: { hidden: [], order: [] },
  accent: 'blue',
  home: { showToday: true, todayLimit: 8 },
  tasks: { upcomingDays: 14, defaultView: 'last' },
  capture: { defaultMode: 'task', defaultDue: 'none' },
};

export const settingsPatchSchema = z
  .object({
    startPage: sections.startPage,
    nav: sections.nav.partial(),
    accent: sections.accent,
    home: sections.home.partial(),
    tasks: sections.tasks.partial(),
    capture: sections.capture.partial(),
  })
  .partial();

export type SettingsPatch = z.infer<typeof settingsPatchSchema>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Reads a stored value field by field, so one bad or outdated field falls back to its default
// instead of resetting everything.
export function parseSettings(raw: unknown): Settings {
  const source = isRecord(raw) ? raw : {};
  const out: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(sections)) {
    const fallback = DEFAULT_SETTINGS[key as keyof Settings];
    const value = source[key];
    if (schema instanceof z.ZodObject && isRecord(fallback)) {
      const defaults: Record<string, unknown> = fallback;
      const stored = isRecord(value) ? value : {};
      const inner: Record<string, unknown> = {};
      for (const [field, fieldSchema] of Object.entries(schema.shape)) {
        const parsed = (fieldSchema as z.ZodType).safeParse(stored[field]);
        inner[field] = parsed.success ? parsed.data : defaults[field];
      }
      out[key] = inner;
    } else {
      const parsed = schema.safeParse(value);
      out[key] = parsed.success ? parsed.data : fallback;
    }
  }
  return out as Settings;
}

// Patch sections replace only the fields they carry; arrays are replaced whole
export function mergeSettings(current: Settings, patch: SettingsPatch): Settings {
  return {
    startPage: patch.startPage ?? current.startPage,
    accent: patch.accent ?? current.accent,
    nav: { ...current.nav, ...patch.nav },
    home: { ...current.home, ...patch.home },
    tasks: { ...current.tasks, ...patch.tasks },
    capture: { ...current.capture, ...patch.capture },
  };
}

// Applies the saved order (unknown hrefs ignored, new items keep their place at the end) and the
// hidden list; Home is never hidden and always first unless moved.
export function resolveNav<T extends { href: string }>(
  settings: Pick<Settings, 'nav'>,
  items: readonly T[]
): T[] {
  const hidden = new Set(settings.nav.hidden.filter((h) => h !== PINNED_NAV_HREF));
  const rank = new Map(settings.nav.order.map((h, i) => [h, i]));
  const sorted = items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const ra = rank.get(a.item.href) ?? Number.MAX_SAFE_INTEGER;
      const rb = rank.get(b.item.href) ?? Number.MAX_SAFE_INTEGER;
      return ra - rb || a.index - b.index;
    })
    .map(({ item }) => item);
  return sorted.filter((item) => !hidden.has(item.href));
}

export function resolveStartPage(settings: Pick<Settings, 'startPage'>, hrefs: string[]): string {
  return hrefs.includes(settings.startPage) ? settings.startPage : '/hours';
}
