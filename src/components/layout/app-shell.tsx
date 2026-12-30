import { Sidebar } from './sidebar';
import { BottomNav } from './bottom-nav';

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  return (
    <div className="flex h-dvh">
      <a
        href="#main-content"
        className="bg-background focus:ring-ring sr-only rounded-md px-4 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:ring-2 focus:outline-none"
      >
        Skip to main content
      </a>
      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <main id="main-content" className="flex-1 overflow-auto p-4 md:p-6">
          {children}
        </main>
        <BottomNav />
      </div>
    </div>
  );
}
