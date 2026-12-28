import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Pencil, Wallet } from 'lucide-react';
import Link from 'next/link';
import { PageHeader } from '@/components/layout/page-header';

const features = [
  {
    title: 'Finance',
    description: 'Revenue, costs, invoices and VAT synced from Notion',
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
      />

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
