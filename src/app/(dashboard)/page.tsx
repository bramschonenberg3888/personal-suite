import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Pencil, Wallet } from 'lucide-react';
import Link from 'next/link';
import { PageHeader } from '@/components/layout/page-header';
import { TodayWidget } from '@/components/home/today-widget';

const features = [
  {
    title: 'Finance',
    description: 'Revenue, invoices, costs and VAT',
    href: '/finance',
    icon: Wallet,
  },
  {
    title: 'Drawings',
    description: 'Create and manage Excalidraw drawings',
    href: '/drawings',
    icon: Pencil,
  },
];

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Welcome to Personal Suite"
        description="Your personal dashboard for finance and drawings."
        actions={
          <Link
            href="/settings"
            className="text-muted-foreground hover:text-foreground inline-flex min-h-11 items-center text-sm md:hidden"
          >
            Settings
          </Link>
        }
      />

      <TodayWidget />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {features.map((feature) => {
          const Icon = feature.icon;
          return (
            <Link key={feature.href} href={feature.href}>
              <Card className="h-full transition-colors hover:bg-accent">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">{feature.title}</CardTitle>
                  <Icon className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <p className="text-xs text-muted-foreground">{feature.description}</p>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
