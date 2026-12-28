export type ChartType = 'bar' | 'line' | 'area';
export type ChartGroupBy = 'month' | 'quarter' | 'year';

// Recharts and the status badges need literal colours
export const STATUS_COLORS: Record<string, string> = {
  betaald: '#10b981', // green - paid
  gefactureerd: '#f59e0b', // amber - invoiced, awaiting payment
  verzonden: '#3b82f6', // blue - sent
  concept: '#6b7280', // gray - draft
  'niet gefactureerd': '#ef4444', // red - not invoiced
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
  }).format(new Date(date));
};

export const statusColor = (status: string) =>
  STATUS_COLORS[status.toLowerCase()] ?? STATUS_COLORS.default;
