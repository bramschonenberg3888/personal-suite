'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { isNavActive } from './nav-items';
import { useNavItems } from './use-nav-items';

export function BottomNav() {
  const pathname = usePathname();
  const navItems = useNavItems();

  return (
    <nav
      aria-label="Main"
      className="bg-sidebar text-sidebar-foreground border-sidebar-border flex shrink-0 border-t pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {navItems.map((item) => {
        const Icon = item.icon;
        const isActive = isNavActive(item.href, pathname);

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? 'page' : undefined}
            className={cn(
              'flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium transition-colors',
              isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <Icon aria-hidden="true" className="size-5" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
