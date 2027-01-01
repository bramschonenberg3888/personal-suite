'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTRPC } from '@/trpc/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useSettings } from '@/components/settings/settings-provider';
import { TaskList } from '@/components/tasks/task-list';
import { byPriority, todayKey } from '@/components/tasks/task-format';

// Overdue and due today, with the checkboxes working right here
export function TodayWidget() {
  const trpc = useTRPC();
  const { home } = useSettings();
  const { data, isLoading } = useQuery({
    ...trpc.tasks.list.queryOptions({ view: 'today' }),
    enabled: home.showToday,
  });
  if (!home.showToday) return null;

  const today = todayKey();
  const tasks = data ?? [];
  const overdue = tasks.filter((t) => t.dueDate! < today).sort(byPriority);
  const dueToday = tasks.filter((t) => t.dueDate === today).sort(byPriority);
  const total = overdue.length + dueToday.length;
  const shownOverdue = overdue.slice(0, home.todayLimit);
  const shownToday = dueToday.slice(0, Math.max(0, home.todayLimit - shownOverdue.length));

  return (
    <Card role="region" aria-label="Today">
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">Today</CardTitle>
        <Link href="/tasks" className="text-primary text-sm hover:underline">
          {total > home.todayLimit ? `Show all (${total})` : 'All tasks'}
        </Link>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : (
          <>
            {shownOverdue.length > 0 && (
              <section className="space-y-1">
                <h2 className="text-destructive text-sm font-medium">Overdue ({overdue.length})</h2>
                <TaskList tasks={shownOverdue} />
              </section>
            )}
            {(shownToday.length > 0 || shownOverdue.length === 0) && (
              <section className="space-y-1">
                <h2 className="text-sm font-medium">Due today</h2>
                <TaskList tasks={shownToday} emptyText="Nothing due today" />
              </section>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
