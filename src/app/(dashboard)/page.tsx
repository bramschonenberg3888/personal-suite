import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { LineChart, Pencil, ShoppingCart } from 'lucide-react';
import Link from 'next/link';

const features = [
  {
    title: 'Portfolio [TEST]',
    description: 'Track your stocks and ETFs with real-time prices',
    href: '/portfolio',
    icon: LineChart,
  },
  {
    title: 'Drawings',
    description: 'Create and manage Excalidraw drawings',
    href: '/drawings',
    icon: Pencil,
  },
  {
    title: 'Personal Shopper [TEST]',
    description: 'Track prices at Albert Heijn and Jumbo',
    href: '/shopper',
    icon: ShoppingCart,
  },
];

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Welcome to Personal Suite</h1>
        <p className="text-muted-foreground">
          Your personal dashboard for finance, drawings, stocks, and shopping.
        </p>
      </div>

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
