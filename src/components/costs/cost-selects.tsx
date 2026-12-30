'use client';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  COST_CATEGORIES,
  COST_CATEGORY_LABELS,
  VAT_SECTIONS,
  VAT_SECTION_LABELS,
  type CostCategory,
  type VatSection,
} from '@/lib/finance/costs-shared';

const EMPTY = '__empty__';

interface ChoiceSelectProps<T extends string> {
  id: string;
  value: T | null;
  onChange: (_value: T | null) => void;
  emptyLabel: string;
}

function ChoiceSelect<T extends string>({
  id,
  value,
  onChange,
  emptyLabel,
  options,
  labels,
}: ChoiceSelectProps<T> & { options: readonly T[]; labels: Record<T, string> }) {
  return (
    <Select
      value={value ?? EMPTY}
      onValueChange={(next) => onChange(options.find((option) => option === next) ?? null)}
    >
      <SelectTrigger id={id} className="w-full data-[size=default]:h-11 md:data-[size=default]:h-9">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={EMPTY}>{emptyLabel}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option} value={option}>
            {labels[option]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function VatSectionSelect(props: ChoiceSelectProps<VatSection>) {
  return <ChoiceSelect {...props} options={VAT_SECTIONS} labels={VAT_SECTION_LABELS} />;
}

export function CategorySelect(props: ChoiceSelectProps<CostCategory>) {
  return <ChoiceSelect {...props} options={COST_CATEGORIES} labels={COST_CATEGORY_LABELS} />;
}
