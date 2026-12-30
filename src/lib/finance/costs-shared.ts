// Pure helpers with no Prisma import, so browser code can use them too.
export const VAT_SECTIONS = ['5b', '4a', 'none'] as const;
export type VatSection = (typeof VAT_SECTIONS)[number];

export const VAT_SECTION_LABELS: Record<VatSection, string> = {
  '5b': '5b · Dutch VAT',
  '4a': '4a · Outside the EU',
  none: 'No VAT',
};

export const COST_CATEGORIES = [
  'software',
  'hardware',
  'office',
  'learning',
  'administration',
  'other',
] as const;
export type CostCategory = (typeof COST_CATEGORIES)[number];

export const COST_CATEGORY_LABELS: Record<CostCategory, string> = {
  software: 'Software and AI',
  hardware: 'Hardware',
  office: 'Office',
  learning: 'Learning',
  administration: 'Bank and administration',
  other: 'Other',
};

export const vatSectionLabel = (value: string) => VAT_SECTION_LABELS[value as VatSection] ?? value;
export const costCategoryLabel = (value: string) =>
  COST_CATEGORY_LABELS[value as CostCategory] ?? value;

// Includes the zero-width characters that come along with text copied from a PDF or web page
const WHITESPACE = /[\s\u200b-\u200d\u2060]+/g;

export function cleanSupplierName(name: string): string {
  return name.replace(WHITESPACE, ' ').trim();
}

const supplierKey = (name: string) => cleanSupplierName(name).toLowerCase();

export function isSameSupplierName(a: string, b: string): boolean {
  return supplierKey(a) === supplierKey(b);
}

export function matchSupplier<T extends { name: string; aliases: string[] }>(
  name: string,
  suppliers: readonly T[]
): T | undefined {
  if (!supplierKey(name)) return undefined;
  return (
    suppliers.find((s) => isSameSupplierName(s.name, name)) ??
    suppliers.find((s) => s.aliases.some((alias) => isSameSupplierName(alias, name)))
  );
}

interface AttentionFields {
  invoiceDate: Date | null;
  amountExclVat: number | null;
  supplierId: string | null;
  vatSection: string | null;
}

// Keep in step with the needsAttention filter in where.ts
export function missingCostFields(cost: AttentionFields): string[] {
  return [
    cost.supplierId === null && 'supplier',
    cost.invoiceDate === null && 'date',
    cost.amountExclVat === null && 'amount',
    cost.vatSection === null && 'VAT treatment',
  ].filter((field) => field !== false);
}

export function needsAttention(cost: AttentionFields): boolean {
  return missingCostFields(cost).length > 0;
}

export const toVatSection = (value: string | null | undefined): VatSection | null =>
  VAT_SECTIONS.find((section) => section === value) ?? null;
export const toCostCategory = (value: string | null | undefined): CostCategory | null =>
  COST_CATEGORIES.find((category) => category === value) ?? null;
