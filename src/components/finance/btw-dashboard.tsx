'use client';

import { useState, useMemo } from 'react';
import { useTRPC } from '@/trpc/client';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Loader2 } from 'lucide-react';
import { QUARTERS, btwQuarterSummary } from '@/lib/finance/vat';

const QUARTER_LABELS: Record<string, string> = {
  Q1: 'Q1 (jan–mrt)',
  Q2: 'Q2 (apr–jun)',
  Q3: 'Q3 (jul–sep)',
  Q4: 'Q4 (okt–dec)',
};

function formatEur(amount: number) {
  return new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(amount);
}

export function BtwDashboard() {
  const trpc = useTRPC();

  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(String(currentYear));

  const { data: revenueData, isLoading: revenueLoading } = useQuery(
    trpc.revenue.entries.btwByQuarter.queryOptions()
  );
  const { data: costsData, isLoading: costsLoading } = useQuery(
    trpc.costs.entries.btwByQuarter.queryOptions()
  );

  const isLoading = revenueLoading || costsLoading;

  const availableYears = useMemo(() => {
    const years = new Set<number>();
    revenueData?.data.forEach((d) => years.add(d.year));
    costsData?.forEach((d) => years.add(d.year));
    if (years.size === 0) years.add(currentYear);
    return [...years].sort((a, b) => b - a);
  }, [revenueData, costsData, currentYear]);

  const year = parseInt(selectedYear);

  const quarterData = useMemo(() => {
    const revenueByQ = new Map<string, { revenue: number; vat: number }>();
    revenueData?.data
      .filter((d) => d.year === year)
      .forEach((d) => revenueByQ.set(d.quarter, { revenue: d.revenue, vat: d.vat }));

    const costsByQ = new Map<
      string,
      { regularVat: number; section4aAmount: number; section4aVat: number }
    >();
    costsData
      ?.filter((d) => d.year === year)
      .forEach((d) =>
        costsByQ.set(d.quarter, {
          regularVat: d.regularVat,
          section4aAmount: d.section4aAmount,
          section4aVat: d.section4aVat,
        })
      );

    return QUARTERS.map((q) => {
      const revenueExclVat = revenueByQ.get(q)?.revenue ?? 0;
      const c = costsByQ.get(q);
      const section4aVat = c?.section4aVat ?? 0;
      const { btw1a, revenueInclVat, voorbelasting5b, teBetalen } = btwQuarterSummary({
        revenueExclVat,
        outputVat: revenueByQ.get(q)?.vat ?? 0,
        regularVat: c?.regularVat ?? 0,
        section4aVat,
      });

      return {
        q,
        label: QUARTER_LABELS[q],
        revenueExclVat,
        btw1a,
        revenueInclVat,
        section4aVat,
        voorbelasting5b,
        teBetalen,
      };
    });
  }, [revenueData, costsData, year]);

  const totals = useMemo(
    () =>
      quarterData.reduce(
        (acc, q) => ({
          revenueExclVat: acc.revenueExclVat + q.revenueExclVat,
          btw1a: acc.btw1a + q.btw1a,
          revenueInclVat: acc.revenueInclVat + q.revenueInclVat,
          section4aVat: acc.section4aVat + q.section4aVat,
          voorbelasting5b: acc.voorbelasting5b + q.voorbelasting5b,
          teBetalen: acc.teBetalen + q.teBetalen,
        }),
        {
          revenueExclVat: 0,
          btw1a: 0,
          revenueInclVat: 0,
          section4aVat: 0,
          voorbelasting5b: 0,
          teBetalen: 0,
        }
      ),
    [quarterData]
  );

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="text-muted-foreground h-6 w-6 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">BTW Aangifte</h2>
          <p className="text-muted-foreground text-sm">
            Overzicht per kwartaal op basis van factuurdatum
          </p>
        </div>
        <Select value={selectedYear} onValueChange={setSelectedYear}>
          <SelectTrigger className="w-28">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {availableYears.map((y) => (
              <SelectItem key={y} value={String(y)}>
                {y}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
        <Card className="gap-2">
          <CardHeader>
            <CardTitle className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              Omzet incl. BTW
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-lg font-semibold sm:text-2xl">{formatEur(totals.revenueInclVat)}</p>
            <p className="text-muted-foreground mt-1 text-xs">
              excl. BTW: {formatEur(totals.revenueExclVat)}
            </p>
          </CardContent>
        </Card>
        <Card className="gap-2">
          <CardHeader>
            <CardTitle className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              BTW omzet (1a)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-lg font-semibold sm:text-2xl">{formatEur(totals.btw1a)}</p>
            <p className="text-muted-foreground mt-1 text-xs">
              {totals.section4aVat > 0 && `+ 4a: ${formatEur(totals.section4aVat)}`}
              {totals.section4aVat === 0 && 'Af te dragen aan Belastingdienst'}
            </p>
          </CardContent>
        </Card>
        <Card className="gap-2">
          <CardHeader>
            <CardTitle className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              Voorbelasting (5b)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-lg font-semibold sm:text-2xl">{formatEur(totals.voorbelasting5b)}</p>
            <p className="text-muted-foreground mt-1 text-xs">
              {totals.section4aVat > 0
                ? `incl. 4a: ${formatEur(totals.section4aVat)}`
                : 'BTW op kosten (terug te vorderen)'}
            </p>
          </CardContent>
        </Card>
        <Card className="gap-2">
          <CardHeader>
            <CardTitle className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              Netto te betalen
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-lg font-semibold sm:text-2xl">{formatEur(totals.teBetalen)}</p>
            <p className="text-muted-foreground mt-1 text-xs">
              {totals.teBetalen < 0 ? 'BTW teruggaaf' : 'BTW afdragen'}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Kwartaaloverzicht {year}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <ul className="divide-y border-t sm:hidden">
            {[...quarterData, { ...totals, q: 'total', label: `Totaal ${year}` }].map((row) => (
              <li
                key={row.q}
                className={`space-y-1 px-4 py-3 text-sm ${row.q === 'total' ? 'bg-muted/50' : ''}`}
              >
                <p className="font-medium">{row.label}</p>
                <dl className="space-y-0.5">
                  {(
                    [
                      ['Omzet excl. BTW', row.revenueExclVat],
                      ['BTW 1a', row.btw1a],
                      ['Omzet incl. BTW', row.revenueInclVat],
                      ['BTW 4a', row.section4aVat],
                      ['Voorbelasting (5b)', row.voorbelasting5b],
                    ] as const
                  ).map(([term, amount]) => (
                    <div key={term} className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">{term}</dt>
                      <dd>{formatEur(amount)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-4 font-semibold">
                    <dt>Te betalen</dt>
                    <dd>{formatEur(row.teBetalen)}</dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
          <div className="hidden sm:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Kwartaal</TableHead>
                  <TableHead className="text-right">Omzet excl. BTW</TableHead>
                  <TableHead className="text-right">BTW 1a</TableHead>
                  <TableHead className="text-right">Omzet incl. BTW</TableHead>
                  <TableHead className="text-right">BTW 4a</TableHead>
                  <TableHead className="text-right">Voorbelasting (5b)</TableHead>
                  <TableHead className="text-right">Te betalen</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {quarterData.map(
                  ({
                    q,
                    label,
                    revenueExclVat,
                    btw1a,
                    revenueInclVat,
                    section4aVat,
                    voorbelasting5b,
                    teBetalen,
                  }) => (
                    <TableRow key={q}>
                      <TableCell className="font-medium">{label}</TableCell>
                      <TableCell className="text-right">{formatEur(revenueExclVat)}</TableCell>
                      <TableCell className="text-right">{formatEur(btw1a)}</TableCell>
                      <TableCell className="text-right font-medium">
                        {formatEur(revenueInclVat)}
                      </TableCell>
                      <TableCell className="text-right">{formatEur(section4aVat)}</TableCell>
                      <TableCell className="text-right">{formatEur(voorbelasting5b)}</TableCell>
                      <TableCell className="text-right font-medium">
                        {formatEur(teBetalen)}
                      </TableCell>
                    </TableRow>
                  )
                )}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell>Totaal {year}</TableCell>
                  <TableCell className="text-right">{formatEur(totals.revenueExclVat)}</TableCell>
                  <TableCell className="text-right">{formatEur(totals.btw1a)}</TableCell>
                  <TableCell className="text-right">{formatEur(totals.revenueInclVat)}</TableCell>
                  <TableCell className="text-right">{formatEur(totals.section4aVat)}</TableCell>
                  <TableCell className="text-right">{formatEur(totals.voorbelasting5b)}</TableCell>
                  <TableCell className="text-right">{formatEur(totals.teBetalen)}</TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
