import type { Dispatch } from 'react';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  Cell,
  PieChart,
  Pie,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  CHART_COLORS,
  MONTH_NAMES,
  STATUS_COLORS,
  formatCurrency,
  type ChartGroupBy,
  type ChartType,
} from './invoice-format';

interface Slice {
  name: string;
  value: number;
  count: number;
}

const tooltipStyle = {
  backgroundColor: 'var(--card)',
  border: '1px solid var(--border)',
  borderRadius: '6px',
};

const kTick = (value: number) => `€${(value / 1000).toFixed(0)}k`;

function periodTick(groupBy: ChartGroupBy, value: string) {
  if (groupBy === 'month') {
    const [year, month] = value.split('-');
    return `${MONTH_NAMES[parseInt(month) - 1]?.slice(0, 3)} '${year.slice(2)}`;
  } else if (groupBy === 'quarter') {
    const [year, q] = value.split('-');
    return `${q} '${year.slice(2)}`;
  }
  return value;
}

function periodLabel(groupBy: ChartGroupBy, label: string) {
  if (groupBy === 'month') {
    const [year, month] = label.split('-');
    return `${MONTH_NAMES[parseInt(month) - 1]} ${year}`;
  } else if (groupBy === 'quarter') {
    const [year, q] = label.split('-');
    return `${q} ${year}`;
  }
  return label;
}

interface RevenueOverTimeChartProps {
  data: { period: string; revenue: number }[];
  chartType: ChartType;
  setChartType: Dispatch<ChartType>;
  chartGroupBy: ChartGroupBy;
  setChartGroupBy: Dispatch<ChartGroupBy>;
}

export function RevenueOverTimeChart({
  data,
  chartType,
  setChartType,
  chartGroupBy,
  setChartGroupBy,
}: RevenueOverTimeChartProps) {
  const axes = (
    <>
      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
      <XAxis
        dataKey="period"
        tick={{ fontSize: 12 }}
        tickFormatter={(value) => periodTick(chartGroupBy, value)}
      />
      <YAxis tick={{ fontSize: 12 }} tickFormatter={kTick} />
      <Tooltip
        formatter={(value) => [formatCurrency(value as number), 'Revenue']}
        labelFormatter={(label) => periodLabel(chartGroupBy, String(label))}
        contentStyle={tooltipStyle}
      />
      <Legend />
    </>
  );

  return (
    <Card className="lg:col-span-2">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4 space-y-0">
        <CardTitle className="text-base">Revenue Over Time</CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          <Tabs value={chartType} onValueChange={(v) => setChartType(v as ChartType)}>
            <TabsList>
              <TabsTrigger value="bar">Bar</TabsTrigger>
              <TabsTrigger value="line">Line</TabsTrigger>
              <TabsTrigger value="area">Area</TabsTrigger>
            </TabsList>
          </Tabs>
          <Tabs value={chartGroupBy} onValueChange={(v) => setChartGroupBy(v as ChartGroupBy)}>
            <TabsList>
              <TabsTrigger value="month">Month</TabsTrigger>
              <TabsTrigger value="quarter">Quarter</TabsTrigger>
              <TabsTrigger value="year">Year</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </CardHeader>
      <CardContent>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            {chartType === 'bar' ? (
              <BarChart data={data}>
                {axes}
                <Bar dataKey="revenue" name="Revenue" fill="var(--primary)" radius={[4, 4, 0, 0]} />
              </BarChart>
            ) : chartType === 'line' ? (
              <LineChart data={data}>
                {axes}
                <Line
                  type="monotone"
                  dataKey="revenue"
                  name="Revenue"
                  stroke="var(--primary)"
                  strokeWidth={2}
                  dot={{ fill: 'var(--primary)', strokeWidth: 2 }}
                />
              </LineChart>
            ) : (
              <AreaChart data={data}>
                <defs>
                  <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="var(--primary)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                {axes}
                <Area
                  type="monotone"
                  dataKey="revenue"
                  name="Revenue"
                  stroke="var(--primary)"
                  fillOpacity={1}
                  fill="url(#colorRevenue)"
                />
              </AreaChart>
            )}
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

function BreakdownList({ items, colors }: { items: Slice[]; colors: string[] }) {
  return (
    <div className="mt-4 space-y-2">
      {items.map((item, index) => (
        <div key={item.name} className="flex items-center justify-between text-sm">
          <div className="flex items-center gap-2">
            <div className="h-3 w-3 rounded-full" style={{ backgroundColor: colors[index] }} />
            <span>{item.name}</span>
            <span className="text-muted-foreground">({item.count})</span>
          </div>
          <span className="font-medium">{formatCurrency(item.value)}</span>
        </div>
      ))}
    </div>
  );
}

const statusSliceColor = (index: number, name: string) =>
  STATUS_COLORS[name.toLowerCase()] ?? CHART_COLORS[index % CHART_COLORS.length];

const indexColor = (index: number) => CHART_COLORS[index % CHART_COLORS.length];

export function StatusBreakdownCard({ data }: { data: Slice[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">By Status</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                outerRadius={80}
                label={({ name, percent }) => `${name} (${((percent ?? 0) * 100).toFixed(0)}%)`}
                labelLine={false}
              >
                {data.map((entry, index) => (
                  <Cell key={entry.name} fill={statusSliceColor(index, entry.name)} />
                ))}
              </Pie>
              <Tooltip formatter={(value) => formatCurrency(value as number)} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <BreakdownList items={data} colors={data.map((d, i) => statusSliceColor(i, d.name))} />
      </CardContent>
    </Card>
  );
}

export function ClientTypeBreakdownCard({ data }: { data: Slice[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">By Client Type</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
              <XAxis type="number" tick={{ fontSize: 12 }} tickFormatter={kTick} />
              <YAxis type="category" dataKey="name" tick={{ fontSize: 12 }} width={80} />
              <Tooltip formatter={(value) => [formatCurrency(value as number), 'Revenue']} />
              <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                {data.map((entry, index) => (
                  <Cell key={entry.name} fill={indexColor(index)} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <BreakdownList items={data} colors={data.map((_, i) => indexColor(i))} />
      </CardContent>
    </Card>
  );
}
