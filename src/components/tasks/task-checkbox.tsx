'use client';

import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

interface TaskCheckboxProps {
  checked: boolean;
  onChange: (_checked: boolean) => void;
  label: string;
  disabled?: boolean;
  className?: string;
}

// A plain button with checkbox semantics; the hit area is bigger than the box for phones
export function TaskCheckbox({ checked, onChange, label, disabled, className }: TaskCheckboxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={cn(
        'group flex size-8 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50',
        className
      )}
    >
      <span
        className={cn(
          'flex size-4.5 items-center justify-center rounded-full border transition-colors',
          checked
            ? 'border-primary bg-primary text-primary-foreground'
            : 'border-muted-foreground/50 group-hover:border-primary'
        )}
      >
        {checked && <Check className="size-3" strokeWidth={3} />}
      </span>
    </button>
  );
}
