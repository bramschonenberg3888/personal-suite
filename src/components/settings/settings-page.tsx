'use client';

import { useId } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader } from '@/components/layout/page-header';
import { navItems } from '@/components/layout/nav-items';
import { LabelsSettings } from '@/components/workspace/labels-settings';
import { ProjectsSettings } from '@/components/workspace/projects-settings';
import {
  ACCENTS,
  ACCENT_LABELS,
  PINNED_NAV_HREF,
  UPCOMING_DAY_OPTIONS,
  resolveNav,
  type Settings,
} from '@/lib/settings/settings-shared';
import { useSettings, useUpdateSettings } from './settings-provider';

const selectTrigger = 'w-full data-[size=default]:h-11 md:data-[size=default]:h-9';

function Row({
  label,
  description,
  htmlFor,
  children,
}: {
  label: string;
  description?: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid items-center gap-2 sm:grid-cols-[1fr_14rem] sm:gap-6">
      <div className="space-y-0.5">
        <Label htmlFor={htmlFor}>{label}</Label>
        {description && <p className="text-muted-foreground text-xs">{description}</p>}
      </div>
      <div>{children}</div>
    </div>
  );
}

function Choice<T extends string>({
  id,
  value,
  onChange,
  options,
  label,
}: {
  id?: string;
  value: T;
  onChange: (_value: T) => void;
  options: { value: T; label: string }[];
  label?: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as T)}>
      <SelectTrigger id={id} aria-label={label} className={selectTrigger}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function SettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Make the app work the way you do." />
      <Tabs defaultValue="general">
        <TabsList variant="line">
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="tasks">Tasks and Home</TabsTrigger>
          <TabsTrigger value="labels">Labels</TabsTrigger>
          <TabsTrigger value="projects">Projects</TabsTrigger>
        </TabsList>
        <TabsContent value="general" className="mt-4 space-y-4">
          <GeneralSettings />
        </TabsContent>
        <TabsContent value="tasks" className="mt-4 space-y-4">
          <TasksHomeSettings />
        </TabsContent>
        <TabsContent value="labels" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Labels</CardTitle>
              <CardDescription>Groups and labels you can put on notes and tasks.</CardDescription>
            </CardHeader>
            <CardContent>
              <LabelsSettings />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="projects" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Projects</CardTitle>
              <CardDescription>
                Projects sit under a client, or are personal. Archive one to hide it.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ProjectsSettings />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function GeneralSettings() {
  const id = useId();
  const settings = useSettings();
  const update = useUpdateSettings();

  // Every item in the saved order (hidden ones too), so the user can reorder what they hid
  const ordered = resolveNav({ nav: { hidden: [], order: settings.nav.order } }, navItems);
  const hidden = new Set(settings.nav.hidden);

  const move = (index: number, by: -1 | 1) => {
    const hrefs = ordered.map((i) => i.href);
    const target = index + by;
    if (target < 0 || target >= hrefs.length) return;
    [hrefs[index], hrefs[target]] = [hrefs[target], hrefs[index]];
    update.mutate({ nav: { order: hrefs } });
  };
  const toggle = (href: string, show: boolean) => {
    const next = show
      ? settings.nav.hidden.filter((h) => h !== href)
      : [...settings.nav.hidden, href];
    update.mutate({ nav: { hidden: next } });
  };

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Start page</CardTitle>
          <CardDescription>Where the installed app opens.</CardDescription>
        </CardHeader>
        <CardContent>
          <Row label="Start page" htmlFor={`${id}-start`}>
            <Choice
              id={`${id}-start`}
              value={settings.startPage}
              onChange={(startPage) => update.mutate({ startPage })}
              options={navItems.map((i) => ({ value: i.href, label: i.label }))}
            />
          </Row>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Navigation</CardTitle>
          <CardDescription>Show, hide and reorder the items. Home always stays.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {ordered.map((item, index) => {
              const Icon = item.icon;
              const pinned = item.href === PINNED_NAV_HREF;
              const shown = pinned || !hidden.has(item.href);
              return (
                <li key={item.href} className="flex items-center gap-3 py-2">
                  <Icon aria-hidden="true" className="text-muted-foreground size-4" />
                  <span className={cn('flex-1 text-sm', !shown && 'text-muted-foreground')}>
                    {item.label}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Move ${item.label} up`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                    className="size-11 md:size-9"
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Move ${item.label} down`}
                    disabled={index === ordered.length - 1}
                    onClick={() => move(index, 1)}
                    className="size-11 md:size-9"
                  >
                    <ArrowDown />
                  </Button>
                  <Switch
                    checked={shown}
                    disabled={pinned}
                    onCheckedChange={(show) => toggle(item.href, show)}
                    aria-label={`Show ${item.label}`}
                  />
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Accent colour</CardTitle>
          <CardDescription>Used for buttons, links and the active item.</CardDescription>
        </CardHeader>
        <CardContent>
          <div role="radiogroup" aria-label="Accent colour" className="flex flex-wrap gap-2">
            {ACCENTS.map((accent) => {
              const selected = settings.accent === accent;
              return (
                <button
                  key={accent}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => update.mutate({ accent })}
                  className={cn(
                    'flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm md:min-h-9',
                    selected ? 'border-primary ring-primary/30 ring-2' : 'hover:bg-accent'
                  )}
                >
                  {/* data-accent on the swatch previews that preset whatever the current one is */}
                  <span
                    aria-hidden="true"
                    data-accent={accent}
                    className="bg-primary size-4 rounded-full"
                  />
                  {ACCENT_LABELS[accent]}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>
      {update.error && (
        <p role="alert" className="text-destructive text-sm">
          {update.error.message}
        </p>
      )}
    </>
  );
}

const VIEW_OPTIONS: { value: Settings['tasks']['defaultView']; label: string }[] = [
  { value: 'last', label: 'The one I used last' },
  { value: 'today', label: 'Today' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'inbox', label: 'Inbox' },
  { value: 'all', label: 'All' },
];

function TasksHomeSettings() {
  const id = useId();
  const settings = useSettings();
  const update = useUpdateSettings();

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Home</CardTitle>
          <CardDescription>The Today card on the Home page.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Row label="Show Today card" htmlFor={`${id}-today`}>
            <Switch
              id={`${id}-today`}
              checked={settings.home.showToday}
              onCheckedChange={(showToday) => update.mutate({ home: { showToday } })}
            />
          </Row>
          <Row
            label="Tasks shown"
            htmlFor={`${id}-limit`}
            description="The rest is behind Show all."
          >
            <Choice
              id={`${id}-limit`}
              value={String(settings.home.todayLimit)}
              onChange={(v) => update.mutate({ home: { todayLimit: Number(v) } })}
              options={[5, 8, 10, 15, 25].map((n) => ({ value: String(n), label: String(n) }))}
            />
          </Row>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Tasks</CardTitle>
          <CardDescription>How the Tasks page opens and what Upcoming covers.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Row label="Upcoming covers" htmlFor={`${id}-days`}>
            <Choice
              id={`${id}-days`}
              value={String(settings.tasks.upcomingDays)}
              onChange={(v) => update.mutate({ tasks: { upcomingDays: Number(v) } })}
              options={UPCOMING_DAY_OPTIONS.map((n) => ({
                value: String(n),
                label: `The next ${n} days`,
              }))}
            />
          </Row>
          <Row label="Opens on" htmlFor={`${id}-view`}>
            <Choice
              id={`${id}-view`}
              value={settings.tasks.defaultView}
              onChange={(defaultView) => update.mutate({ tasks: { defaultView } })}
              options={VIEW_OPTIONS}
            />
          </Row>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Quick capture</CardTitle>
          <CardDescription>The Alt+N dialog and the phone button.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Row label="Starts as" htmlFor={`${id}-mode`}>
            <Choice
              id={`${id}-mode`}
              value={settings.capture.defaultMode}
              onChange={(defaultMode) => update.mutate({ capture: { defaultMode } })}
              options={[
                { value: 'task', label: 'Task' },
                { value: 'note', label: 'Note' },
              ]}
            />
          </Row>
          <Row
            label="Task without a date"
            htmlFor={`${id}-due`}
            description="Without a date a task lands in the Inbox."
          >
            <Choice
              id={`${id}-due`}
              value={settings.capture.defaultDue}
              onChange={(defaultDue) => update.mutate({ capture: { defaultDue } })}
              options={[
                { value: 'none', label: 'Goes to the Inbox' },
                { value: 'today', label: 'Is due today' },
              ]}
            />
          </Row>
        </CardContent>
      </Card>
      {update.error && (
        <p role="alert" className="text-destructive text-sm">
          {update.error.message}
        </p>
      )}
    </>
  );
}
