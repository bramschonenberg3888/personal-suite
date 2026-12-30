export type ChartType = 'bar' | 'line' | 'area';
export type ChartGroupBy = 'month' | 'quarter' | 'year';

export const INVOICE_STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  sent: 'Sent',
  paid: 'Paid',
  void: 'Void',
};
export const NOT_INVOICED_LABEL = 'Not invoiced';

// Recharts needs literal colours; keyed by lower-case label
export const STATUS_COLORS: Record<string, string> = {
  paid: '#10b981', // green
  sent: '#f59e0b', // amber, awaiting payment
  draft: '#6b7280', // gray
  void: '#9ca3af', // light gray
  'not invoiced': '#ef4444', // red
  default: '#6b7280',
};

export const CHART_COLORS = [
  '#3b82f6', // blue
  '#10b981', // green
  '#f59e0b', // amber
  '#ef4444', // red
  '#8b5cf6', // purple
  '#06b6d4', // cyan
];

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const formatCurrency = (value: number) => {
  return new Intl.NumberFormat('nl-NL', {
    style: 'currency',
    currency: 'EUR',
  }).format(value);
};

export const formatCurrencyShort = (value: number) => {
  if (value >= 1000) {
    return new Intl.NumberFormat('nl-NL', {
      style: 'currency',
      currency: 'EUR',
      maximumFractionDigits: 0,
    }).format(value);
  }
  return formatCurrency(value);
};

export const formatDate = (date: Date | null) => {
  if (!date) return '-';
  return new Intl.DateTimeFormat('nl-NL', {
    dateStyle: 'medium',
    timeZone: 'Europe/Amsterdam',
  }).format(new Date(date));
};

export const statusColor = (status: string) =>
  STATUS_COLORS[status.toLowerCase()] ?? STATUS_COLORS.default;

// Work dates are stored as the wall-clock time written as UTC, so read them back in UTC
export const formatWorkDate = (date: Date | null) => {
  if (!date) return '-';
  return new Intl.DateTimeFormat('nl-NL', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(date)
  );
};
