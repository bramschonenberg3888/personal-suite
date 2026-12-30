// The VAT field is typed as a percentage ("21", "9,5"); the API takes a fraction
export function parseVatPercent(input: string): number | null {
  const value = Number(input.trim().replace(',', '.'));
  if (!input.trim() || !Number.isFinite(value) || value < 0 || value > 100) return null;
  return Math.round(value * 100) / 10_000;
}

export function formatVatPercent(rate: number): string {
  return String(Math.round(rate * 10_000) / 100);
}
