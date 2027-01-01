'use client';

import { useId, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2 } from 'lucide-react';
import { useTRPC } from '@/trpc/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { COLOR_NAMES, LabelChip } from '@/components/workspace/label-chip';
import { useInvalidateWorkspace } from '@/components/workspace/projects-settings';
import { useLabelGroups } from '@/components/workspace/use-label-groups';
import type { LabelGroupRow, LabelRow } from '@/components/workspace/types';
import { LABEL_COLORS, type LabelColor } from '@/lib/tasks/task-shared';

const selectTrigger = 'w-full data-[size=default]:h-11 md:data-[size=default]:h-9';

function ErrorText({ error }: { error: { message: string } | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-destructive text-sm">
      {error.message}
    </p>
  );
}

function ColorSelect({
  value,
  onChange,
  label,
}: {
  value: LabelColor;
  onChange: (_value: LabelColor) => void;
  label: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as LabelColor)}>
      <SelectTrigger aria-label={label} className={selectTrigger}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {LABEL_COLORS.map((c) => (
          <SelectItem key={c} value={c}>
            <LabelChip label={{ id: c, name: COLOR_NAMES[c], color: c }} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function GroupSelect({
  value,
  onChange,
  groups,
  label,
}: {
  value: string;
  onChange: (_key: string) => void;
  groups: LabelGroupRow[];
  label: string;
}) {
  // A label whose group was lost still shows its key, so the select is never blank
  const known = groups.some((g) => g.key === value);
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className={selectTrigger}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {!known && <SelectItem value={value}>{value}</SelectItem>}
        {groups.map((g) => (
          <SelectItem key={g.key} value={g.key}>
            {g.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function LabelsSettings() {
  const id = useId();
  const trpc = useTRPC();
  const invalidate = useInvalidateWorkspace();
  const { groups } = useLabelGroups();
  const { data: labels = [] } = useQuery(trpc.labels.list.queryOptions());
  const [name, setName] = useState('');
  const [groupKey, setGroupKey] = useState<string | null>(null);
  const [color, setColor] = useState<LabelColor>('muted');
  // Until a group is picked, new labels go into the first one
  const kind = groupKey && groups.some((g) => g.key === groupKey) ? groupKey : groups[0]?.key;
  const create = useMutation(
    trpc.labels.create.mutationOptions({
      onSuccess: () => {
        setName('');
        invalidate();
      },
    })
  );
  const knownKeys = new Set(groups.map((g) => g.key));
  // Labels whose group row is missing still show up, under their raw key
  const orphanGroups = [
    ...new Set(labels.filter((l) => !knownKeys.has(l.kind)).map((l) => l.kind)),
  ].map((key) => ({ key, name: key }));

  return (
    <div className="space-y-6">
      <GroupsSettings groups={groups} onChanged={invalidate} />

      <section className="space-y-3">
        <h3 className="text-sm font-medium">Labels</h3>
        <form
          className="grid gap-2 sm:grid-cols-[1fr_10rem_10rem_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim() && kind) create.mutate({ name: name.trim(), kind, color });
          }}
        >
          <Label htmlFor={`${id}-name`} className="sr-only">
            Label name
          </Label>
          <Input
            id={`${id}-name`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="New label"
            maxLength={80}
            className="h-11 md:h-9"
          />
          <GroupSelect
            value={kind ?? ''}
            onChange={setGroupKey}
            groups={groups}
            label="Group of the new label"
          />
          <ColorSelect value={color} onChange={setColor} label="Colour of the new label" />
          <Button
            type="submit"
            disabled={!name.trim() || !kind || create.isPending}
            className="h-11 md:h-9"
          >
            {create.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
            Add label
          </Button>
        </form>
        <ErrorText error={create.error} />
        {labels.length === 0 && <p className="text-muted-foreground text-sm">No labels yet</p>}
        {[...groups, ...orphanGroups].map((g) => {
          const inGroup = labels.filter((l) => l.kind === g.key);
          if (inGroup.length === 0) return null;
          return (
            <section key={g.key} className="space-y-1">
              <h4 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                {g.name}
              </h4>
              <ul className="divide-y">
                {inGroup.map((l) => (
                  <LabelItem key={l.id} label={l} groups={groups} onChanged={invalidate} />
                ))}
              </ul>
            </section>
          );
        })}
      </section>
    </div>
  );
}

function GroupsSettings({ groups, onChanged }: { groups: LabelGroupRow[]; onChanged: () => void }) {
  const id = useId();
  const trpc = useTRPC();
  const [name, setName] = useState('');
  const create = useMutation(
    trpc.labelGroups.create.mutationOptions({
      onSuccess: () => {
        setName('');
        onChanged();
      },
    })
  );
  const reorder = useMutation(trpc.labelGroups.reorder.mutationOptions({ onSuccess: onChanged }));

  const move = (index: number, by: -1 | 1) => {
    const ids = groups.map((g) => g.id);
    const target = index + by;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    reorder.mutate({ ids });
  };

  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-sm font-medium">Groups</h3>
        <p className="text-muted-foreground text-xs">
          Labels are sorted into groups, like Theme or Subject. Make your own, rename or reorder
          them.
        </p>
      </div>
      <form
        className="grid gap-2 sm:grid-cols-[1fr_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) create.mutate({ name: name.trim() });
        }}
      >
        <Label htmlFor={`${id}-group`} className="sr-only">
          Group name
        </Label>
        <Input
          id={`${id}-group`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New group"
          maxLength={40}
          className="h-11 md:h-9"
        />
        <Button type="submit" disabled={!name.trim() || create.isPending} className="h-11 md:h-9">
          {create.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
          Add group
        </Button>
      </form>
      <ErrorText error={create.error ?? reorder.error} />
      <ul className="divide-y">
        {groups.map((g, index) => (
          <GroupItem
            key={`${g.id}-${g.name}`}
            group={g}
            isFirst={index === 0}
            isLast={index === groups.length - 1}
            busy={reorder.isPending}
            onMove={(by) => move(index, by)}
            onChanged={onChanged}
          />
        ))}
      </ul>
    </section>
  );
}

function GroupItem({
  group,
  isFirst,
  isLast,
  busy,
  onMove,
  onChanged,
}: {
  group: LabelGroupRow;
  isFirst: boolean;
  isLast: boolean;
  busy: boolean;
  onMove: (_by: -1 | 1) => void;
  onChanged: () => void;
}) {
  const trpc = useTRPC();
  const [name, setName] = useState(group.name);
  const [confirm, setConfirm] = useState(false);
  const update = useMutation(trpc.labelGroups.update.mutationOptions({ onSuccess: onChanged }));
  const remove = useMutation(trpc.labelGroups.delete.mutationOptions({ onSuccess: onChanged }));
  const error = update.error ?? remove.error;

  return (
    <li className="space-y-1 py-2">
      <div className="grid items-center gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
        <Input
          value={name}
          aria-label={`Name of group ${group.name}`}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => {
            if (name.trim() && name.trim() !== group.name) {
              update.mutate({ id: group.id, name: name.trim() });
            } else {
              setName(group.name);
            }
          }}
          maxLength={40}
          className="h-11 md:h-9"
        />
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Move ${group.name} up`}
          disabled={isFirst || busy}
          onClick={() => onMove(-1)}
          className="size-11 md:size-9"
        >
          <ArrowUp />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Move ${group.name} down`}
          disabled={isLast || busy}
          onClick={() => onMove(1)}
          className="size-11 md:size-9"
        >
          <ArrowDown />
        </Button>
        <Button
          variant={confirm ? 'destructive' : 'ghost'}
          onClick={() => (confirm ? remove.mutate({ id: group.id }) : setConfirm(true))}
          onBlur={() => setConfirm(false)}
          disabled={remove.isPending}
          aria-label={`Delete group ${group.name}`}
          className="h-11 md:h-9"
        >
          <Trash2 />
          {confirm ? 'Really delete' : 'Delete'}
        </Button>
      </div>
      <ErrorText error={error} />
    </li>
  );
}

function LabelItem({
  label,
  groups,
  onChanged,
}: {
  label: LabelRow;
  groups: LabelGroupRow[];
  onChanged: () => void;
}) {
  const trpc = useTRPC();
  const [name, setName] = useState(label.name);
  const [confirm, setConfirm] = useState(false);
  const update = useMutation(trpc.labels.update.mutationOptions({ onSuccess: onChanged }));
  const remove = useMutation(trpc.labels.delete.mutationOptions({ onSuccess: onChanged }));
  const error = update.error ?? remove.error;

  return (
    <li className="space-y-1 py-2">
      <div className="grid items-center gap-2 sm:grid-cols-[1fr_10rem_10rem_auto]">
        <Input
          value={name}
          aria-label="Label name"
          onChange={(e) => setName(e.target.value)}
          onBlur={() => {
            if (name.trim() && name.trim() !== label.name) {
              update.mutate({ id: label.id, name: name.trim() });
            }
          }}
          maxLength={80}
          className="h-11 md:h-9"
        />
        <GroupSelect
          value={label.kind}
          onChange={(kind) => update.mutate({ id: label.id, kind })}
          groups={groups}
          label={`Group of ${label.name}`}
        />
        <ColorSelect
          value={(label.color as LabelColor) ?? 'muted'}
          onChange={(color) => update.mutate({ id: label.id, color })}
          label={`Colour of ${label.name}`}
        />
        <Button
          variant={confirm ? 'destructive' : 'ghost'}
          onClick={() => (confirm ? remove.mutate({ id: label.id }) : setConfirm(true))}
          disabled={remove.isPending}
          aria-label={`Delete label ${label.name}`}
          className="h-11 md:h-9"
        >
          <Trash2 />
          {confirm ? 'Really delete' : 'Delete'}
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">
        {label.noteCount} {label.noteCount === 1 ? 'note' : 'notes'} · {label.taskCount}{' '}
        {label.taskCount === 1 ? 'task' : 'tasks'}
        {confirm && ' · Notes and tasks keep existing; only the label is removed from them.'}
      </p>
      <ErrorText error={error} />
    </li>
  );
}
