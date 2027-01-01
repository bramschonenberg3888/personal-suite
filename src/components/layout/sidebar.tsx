'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Plus, Search, Settings } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useCapture } from '@/components/capture/capture-host';
import { useCommandPalette } from '@/components/command/command-host';
import { CAPTURE_SHORTCUT_LABEL, PALETTE_SHORTCUT_LABEL } from '@/lib/shortcuts';
import { ThemeToggle } from '@/components/theme/theme-toggle';
import { SignOutButton } from './sign-out-button';
import { isNavActive } from './nav-items';
import { useNavItems } from './use-nav-items';

export function Sidebar() {
  const pathname = usePathname();
  const navItems = useNavItems();
  const palette = useCommandPalette();
  const { openCapture } = useCapture();

  return (
    <aside className="bg-sidebar text-sidebar-foreground border-sidebar-border hidden h-full w-64 shrink-0 flex-col border-r md:flex">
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

      <div className="space-y-1 p-3 pb-0">
        <button
          type="button"
          onClick={palette.open}
          className="text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground border-sidebar-border flex h-9 w-full items-center gap-2 rounded-md border px-3 text-sm transition-colors"
        >
          <Search aria-hidden="true" className="size-4" />
          <span className="flex-1 text-left">Search</span>
          <kbd className="text-xs">{PALETTE_SHORTCUT_LABEL}</kbd>
        </button>
        <button
          type="button"
          onClick={() => openCapture()}
          className="text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground flex h-9 w-full items-center gap-2 rounded-md px-3 text-sm transition-colors"
        >
          <Plus aria-hidden="true" className="size-4" />
          <span className="flex-1 text-left">Quick capture</span>
          <kbd className="text-xs">{CAPTURE_SHORTCUT_LABEL}</kbd>
        </button>
      </div>

      <nav aria-label="Main" className="flex-1 space-y-1 p-3">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = isNavActive(item.href, pathname);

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
        <Link
          href="/settings"
          aria-current={isNavActive('/settings', pathname) ? 'page' : undefined}
          className={cn(
            'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground flex h-9 w-full items-center gap-3 rounded-md px-4 text-sm font-medium transition-colors',
            isNavActive('/settings', pathname) && 'bg-sidebar-accent'
          )}
        >
          <Settings aria-hidden="true" className="h-4 w-4" />
          <span>Settings</span>
        </Link>
        <ThemeToggle />
        <SignOutButton />
      </div>
    </aside>
  );
}
