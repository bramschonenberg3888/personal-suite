import Link from 'next/link';
import { cn } from '@/lib/utils';
import type { LabelColor } from '@/lib/tasks/task-shared';

const COLOR_CLASSES: Record<LabelColor, string> = {
  muted: 'bg-muted text-muted-foreground',
  primary: 'bg-primary/10 text-primary',
  info: 'bg-info/10 text-info',
  success: 'bg-success/10 text-success',
  warning: 'bg-warning/10 text-warning',
  destructive: 'bg-destructive/10 text-destructive',
  purple: 'bg-label-purple/10 text-label-purple',
  pink: 'bg-label-pink/10 text-label-pink',
  teal: 'bg-label-teal/10 text-label-teal',
  brown: 'bg-label-brown/10 text-label-brown',
  slate: 'bg-label-slate/10 text-label-slate',
  lime: 'bg-label-lime/10 text-label-lime',
};

// Solid dot for colour pickers
export const COLOR_SWATCH_CLASSES: Record<LabelColor, string> = {
  muted: 'bg-muted-foreground',
  primary: 'bg-primary',
  info: 'bg-info',
  success: 'bg-success',
  warning: 'bg-warning',
  destructive: 'bg-destructive',
  purple: 'bg-label-purple',
  pink: 'bg-label-pink',
  teal: 'bg-label-teal',
  brown: 'bg-label-brown',
  slate: 'bg-label-slate',
  lime: 'bg-label-lime',
};

export const COLOR_NAMES: Record<LabelColor, string> = {
  muted: 'Grey',
  primary: 'Blue',
  info: 'Light blue',
  success: 'Green',
  warning: 'Orange',
  destructive: 'Red',
  purple: 'Purple',
  pink: 'Pink',
  teal: 'Teal',
  brown: 'Brown',
  slate: 'Slate',
  lime: 'Lime',
};

export function labelColorClass(color: string | null | undefined): string {
  return COLOR_CLASSES[(color as LabelColor) ?? 'muted'] ?? COLOR_CLASSES.muted;
}

interface LabelChipProps {
  label: { id: string; name: string; color: string | null };
  link?: boolean;
  className?: string;
}

export function LabelChip({ label, link = false, className }: LabelChipProps) {
  const classes = cn(
    'inline-flex max-w-40 items-center truncate rounded-full px-2 py-0.5 text-xs font-medium',
    labelColorClass(label.color),
    className
  );
  if (link) {
    return (
      <Link href={`/labels/${label.id}`} className={cn(classes, 'hover:underline')}>
        {label.name}
      </Link>
    );
  }
  return <span className={classes}>{label.name}</span>;
}
