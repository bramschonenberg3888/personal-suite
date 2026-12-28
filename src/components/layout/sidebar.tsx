'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Pencil, Home, Wallet } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ThemeToggle } from '@/components/theme/theme-toggle';
import { SignOutButton } from './sign-out-button';

const navItems = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/finance', label: 'Finance', icon: Wallet },
  { href: '/drawings', label: 'Drawings', icon: Pencil },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="bg-sidebar text-sidebar-foreground border-sidebar-border flex h-full w-64 shrink-0 flex-col border-r">
      <div className="border-sidebar-border flex h-14 items-center border-b px-4">
        <Link href="/" className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
          <span
            aria-hidden="true"
            className="bg-primary text-primary-foreground flex size-7 items-center justify-center rounded-md text-sm font-bold"
          >
            P
          </span>
          Personal Suite
        </Link>
      </div>

      <nav aria-label="Main" className="flex-1 space-y-1 p-3">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-sidebar-accent text-sidebar-accent-foreground before:bg-primary before:absolute before:top-1/2 before:left-0 before:h-5 before:w-[3px] before:-translate-y-1/2 before:rounded-full'
                  : 'text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
              )}
            >
              <Icon aria-hidden="true" className={cn('size-4', isActive && 'text-primary')} />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-sidebar-border space-y-1 border-t p-3">
        <ThemeToggle />
        <SignOutButton />
      </div>
    </aside>
  );
}
