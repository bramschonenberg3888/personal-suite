export const MAX_ENTRY_MINUTES = 1440;

// Accepts "1:30", "1.5", "1,5", "90m", "1h", "1h30m" and returns whole minutes, or null when it isn't a usable duration.
export function parseDuration(input: string): number | null {
  const text = input.trim().toLowerCase().replace(/\s+/g, '');
  if (!text) return null;

  let minutes: number | null = null;

  const clock = /^(\d{1,2}):([0-5]\d)$/.exec(text);
  const units = /^(?:(\d{1,2})h)?(?:(\d{1,4})m)?$/.exec(text);
  const decimal = /^(\d{1,2}(?:[.,]\d{1,2})?)h?$/.exec(text);

  if (clock) {
    minutes = Number(clock[1]) * 60 + Number(clock[2]);
  } else if (units && (units[1] || units[2])) {
    minutes = Number(units[1] ?? 0) * 60 + Number(units[2] ?? 0);
  } else if (decimal) {
    minutes = Math.round(Number(decimal[1].replace(',', '.')) * 60);
  }

  if (minutes === null || !Number.isFinite(minutes)) return null;
  if (minutes < 1 || minutes > MAX_ENTRY_MINUTES) return null;
  return minutes;
}

export function formatDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

// Minutes between two "HH:mm" times on the same day minus a break; an end before the start means past midnight.
export function minutesBetween(start: string, end: string, breakMinutes = 0): number | null {
  const parse = (value: string) => {
    const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
    return match ? Number(match[1]) * 60 + Number(match[2]) : null;
  };
  const from = parse(start);
  const to = parse(end);
  if (from === null || to === null) return null;
  let diff = to - from;
  if (diff <= 0) diff += MAX_ENTRY_MINUTES;
  diff -= breakMinutes;
  return diff >= 1 && diff <= MAX_ENTRY_MINUTES ? diff : null;
}
