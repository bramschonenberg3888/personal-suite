'use client';

import { Suspense, useEffect, useId, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useTRPC } from '@/trpc/client';
import { usePersistedState } from '@/hooks/use-persisted-state';
import { PageHeader } from '@/components/layout/page-header';
import { FilterCard } from '@/components/layout/filter-card';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ClientSelect, ProjectSelect } from '@/components/workspace/pickers';
import type { TaskRow } from '@/components/workspace/types';
import { useLabelGroups } from '@/components/workspace/use-label-groups';
import { useSettings } from '@/components/settings/settings-provider';
import { TaskDetailDialog } from './task-detail-dialog';
import { TaskList } from './task-list';
import { TaskQuickAdd } from './task-quick-add';
import { byPriority, formatDayHeading, todayKey } from './task-format';

const VIEWS = ['today', 'upcoming', 'inbox', 'all'] as const;
type View = (typeof VIEWS)[number];

function Loading() {
  return (
    <div className="text-muted-foreground flex items-center gap-2 py-6 text-sm">
      <Loader2 className="size-4 animate-spin" /> Loading tasks
    </div>
  );
}

export function TasksPage() {
  const trpc = useTRPC();
  const { tasks: taskSettings } = useSettings();
  const [lastView, setLastView] = usePersistedState<View>('tasks.view', 'today');
  const [chosen, setChosen] = useState<View | null>(null);
  const saved = VIEWS.includes(lastView) ? lastView : 'today';
  const view = chosen ?? (taskSettings.defaultView === 'last' ? saved : taskSettings.defaultView);
  const today = todayKey();
  // Shares its cache with the Inbox tab; the count in the tab label comes from here
  const inbox = useQuery(trpc.tasks.list.queryOptions({ view: 'inbox' }));
  const inboxCount = inbox.data?.length ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader title="Tasks" description="What's due today and coming up" />
      <Suspense>
        <TaskDeepLink />
      </Suspense>
      <Card>
        <CardContent>
          <TaskQuickAdd defaultDueDate={view === 'all' || view === 'inbox' ? undefined : today} />
        </CardContent>
      </Card>
      <Tabs
        value={view}
        onValueChange={(v) => {
          setChosen(v as View);
          setLastView(v as View);
        }}
      >
        <TabsList variant="line">
          <TabsTrigger value="today">Today</TabsTrigger>
          <TabsTrigger value="upcoming">Upcoming</TabsTrigger>
          <TabsTrigger value="inbox">Inbox{inboxCount > 0 ? ` (${inboxCount})` : ''}</TabsTrigger>
          <TabsTrigger value="all">All</TabsTrigger>
        </TabsList>
        <TabsContent value="today" className="mt-4">
          <TodayView />
        </TabsContent>
        <TabsContent value="upcoming" className="mt-4">
          <UpcomingView />
        </TabsContent>
        <TabsContent value="inbox" className="mt-4">
          <InboxView />
        </TabsContent>
        <TabsContent value="all" className="mt-4">
          <AllView />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// /tasks?task=<id> (from the command palette) opens that task's detail dialog
function TaskDeepLink() {
  const trpc = useTRPC();
  const router = useRouter();
  const id = useSearchParams().get('task');
  const { data, isSuccess } = useQuery(
    trpc.tasks.byIds.queryOptions({ ids: id ? [id] : [] }, { enabled: !!id })
  );
  const task = data?.[0];
  const missing = !!id && isSuccess && !task;

  useEffect(() => {
    if (missing) router.replace('/tasks');
  }, [missing, router]);

  if (!task) return null;
  return <TaskDetailDialog key={task.id} task={task} onClose={() => router.replace('/tasks')} />;
}

function InboxView() {
  const trpc = useTRPC();
  const { data, isLoading } = useQuery(trpc.tasks.list.queryOptions({ view: 'inbox' }));
  if (isLoading) return <Loading />;
  return (
    <TaskList
      tasks={data ?? []}
      emptyText="Inbox is empty. Tasks without a date, client or project land here."
    />
  );
}

function TodayView() {
  const trpc = useTRPC();
  const { data, isLoading } = useQuery(trpc.tasks.list.queryOptions({ view: 'today' }));
  const today = todayKey();
  if (isLoading) return <Loading />;
  const tasks = data ?? [];
  const overdue = tasks.filter((t) => t.dueDate! < today).sort(byPriority);
  const dueToday = tasks.filter((t) => t.dueDate === today).sort(byPriority);
  return (
    <div className="space-y-6">
      {overdue.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-destructive text-sm font-medium">Overdue ({overdue.length})</h2>
          <TaskList tasks={overdue} />
        </section>
      )}
      <section className="space-y-2">
        <h2 className="text-sm font-medium">Today</h2>
        <TaskList tasks={dueToday} emptyText="Nothing due today" />
      </section>
    </div>
  );
}

function UpcomingView() {
  const trpc = useTRPC();
  const { tasks: taskSettings } = useSettings();
  const days = taskSettings.upcomingDays;
  const { data, isLoading } = useQuery(
    trpc.tasks.list.queryOptions({ view: 'upcoming', upcomingDays: days })
  );
  const groups = useMemo(() => {
    const map = new Map<string, TaskRow[]>();
    for (const task of data ?? []) {
      const list = map.get(task.dueDate!) ?? [];
      list.push(task);
      map.set(task.dueDate!, list);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [data]);
  if (isLoading) return <Loading />;
  if (groups.length === 0) {
    return (
      <p className="text-muted-foreground py-4 text-sm">Nothing planned for the next {days} days</p>
    );
  }
  return (
    <div className="space-y-6">
      {groups.map(([day, tasks]) => (
        <section key={day} className="space-y-2">
          <h2 className="text-sm font-medium">{formatDayHeading(day)}</h2>
          <TaskList tasks={[...tasks].sort(byPriority)} />
        </section>
      ))}
    </div>
  );
}

const ANY = '__any__';

function AllView() {
  const id = useId();
  const trpc = useTRPC();
  const [clientId, setClientId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [labelId, setLabelId] = useState<string | null>(null);
  const [includeDone, setIncludeDone] = useState(false);
  const { data: labels = [] } = useQuery(trpc.labels.list.queryOptions());
  const { groupName } = useLabelGroups();
  const { data, isLoading } = useQuery(
    trpc.tasks.list.queryOptions({
      view: 'all',
      includeDone,
      clientId: clientId ?? undefined,
      projectId: projectId ?? undefined,
      labelId: labelId ?? undefined,
    })
  );
  const active = !!(clientId || projectId || labelId || includeDone);

  return (
    <div className="space-y-4">
      <FilterCard active={active}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2">
            <Label htmlFor={`${id}-client`}>Client</Label>
            <ClientSelect id={`${id}-client`} value={clientId} onChange={setClientId} />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-project`}>Project</Label>
            <ProjectSelect id={`${id}-project`} value={projectId} onChange={setProjectId} />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-label`}>Label</Label>
            <Select value={labelId ?? ANY} onValueChange={(v) => setLabelId(v === ANY ? null : v)}>
              <SelectTrigger
                id={`${id}-label`}
                className="w-full data-[size=default]:h-11 md:data-[size=default]:h-9"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>Any label</SelectItem>
                {labels.map((l) => (
                  <SelectItem key={l.id} value={l.id}>
                    {l.name}
                    <span className="text-muted-foreground"> · {groupName(l.kind)}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2 sm:pt-7">
            <Switch id={`${id}-done`} checked={includeDone} onCheckedChange={setIncludeDone} />
            <Label htmlFor={`${id}-done`}>Show done</Label>
          </div>
        </div>
      </FilterCard>
      {isLoading ? <Loading /> : <TaskList tasks={data ?? []} emptyText="No tasks match" />}
    </div>
  );
}
