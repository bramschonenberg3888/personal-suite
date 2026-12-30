import type { Dispatch } from 'react';
import { X } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { INVOICE_STATUS_LABELS, MONTH_NAMES, NOT_INVOICED_LABEL } from './invoice-format';
import { NOT_INVOICED } from './invoice-calculations';

interface InvoiceFiltersProps {
  selectedYear: string;
  setSelectedYear: Dispatch<string>;
  selectedQuarter: string;
  setSelectedQuarter: Dispatch<string>;
  selectedMonth: string;
  setSelectedMonth: Dispatch<string>;
  selectedWeek: string;
  setSelectedWeek: Dispatch<string>;
  selectedStatus: string;
  setSelectedStatus: Dispatch<string>;
  selectedClientType: string;
  setSelectedClientType: Dispatch<string>;
  dateFilters: { years: number[]; quarters: string[]; months: number[]; weeks: number[] };
  filterOptions: { statuses: string[]; clientTypes: string[] } | undefined;
  hasFilters: boolean;
  clearFilters: () => void;
}

export function InvoiceFilters({
  selectedYear,
  setSelectedYear,
  selectedQuarter,
  setSelectedQuarter,
  selectedMonth,
  setSelectedMonth,
  selectedWeek,
  setSelectedWeek,
  selectedStatus,
  setSelectedStatus,
  selectedClientType,
  setSelectedClientType,
  dateFilters,
  filterOptions,
  hasFilters,
  clearFilters,
}: InvoiceFiltersProps) {
  return (
    <Card>
      <CardContent className="flex flex-wrap items-end justify-between gap-4 pt-6">
        <div className="flex flex-wrap gap-4">
          <div>
            <label className="mb-1 block text-sm font-medium">Year</label>
            <Select value={selectedYear} onValueChange={setSelectedYear}>
              <SelectTrigger className="w-28">
                <SelectValue placeholder="All" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                {dateFilters.years.map((year) => (
                  <SelectItem key={year} value={year.toString()}>
                    {year}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">Quarter</label>
            <Select value={selectedQuarter} onValueChange={setSelectedQuarter}>
              <SelectTrigger className="w-28">
                <SelectValue placeholder="All" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                {dateFilters.quarters.map((q) => (
                  <SelectItem key={q} value={q}>
                    {q}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">Month</label>
            <Select value={selectedMonth} onValueChange={setSelectedMonth}>
              <SelectTrigger className="w-36">
                <SelectValue placeholder="All" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                {dateFilters.months.map((m) => (
                  <SelectItem key={m} value={m.toString()}>
                    {MONTH_NAMES[m - 1]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">Week</label>
            <Select value={selectedWeek} onValueChange={setSelectedWeek}>
              <SelectTrigger className="w-28">
                <SelectValue placeholder="All" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                {dateFilters.weeks.map((w) => (
                  <SelectItem key={w} value={w.toString()}>
                    Week {w}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {filterOptions && (
            <div>
              <label className="mb-1 block text-sm font-medium">Status</label>
              <Select value={selectedStatus} onValueChange={setSelectedStatus}>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="All" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  {filterOptions.statuses.map((status) => (
                    <SelectItem key={status} value={status}>
                      {INVOICE_STATUS_LABELS[status] ?? status}
                    </SelectItem>
                  ))}
                  <SelectItem value={NOT_INVOICED}>{NOT_INVOICED_LABEL}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {filterOptions && filterOptions.clientTypes.length > 0 && (
            <div>
              <label className="mb-1 block text-sm font-medium">Client Type</label>
              <Select value={selectedClientType} onValueChange={setSelectedClientType}>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="All" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  {filterOptions.clientTypes.map((ct) => (
                    <SelectItem key={ct} value={ct}>
                      {ct}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            <X className="mr-1 h-4 w-4" />
            Clear filters
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
