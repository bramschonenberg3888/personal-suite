'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Tags } from 'lucide-react';
import { useTRPC } from '@/trpc/client';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useLabelGroups } from './use-label-groups';
import { LabelChip } from './label-chip';

const NONE = '__none__';
const triggerClass = 'w-full data-[size=default]:h-11 md:data-[size=default]:h-9';

interface RefSelectProps {
  id?: string;
  value: string | null;
  onChange: (_value: string | null) => void;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
}

export function ClientSelect({
  id,
  value,
  onChange,
  disabled,
  className,
  ...rest
}: RefSelectProps) {
  const trpc = useTRPC();
  const { data: clients = [] } = useQuery(trpc.workspace.clients.queryOptions());
  const visible = clients.filter((c) => c.active || c.id === value);
  return (
    <Select
      value={value ?? NONE}
      onValueChange={(next) => onChange(next === NONE ? null : next)}
      disabled={disabled}
    >
      <SelectTrigger
        id={id}
        className={cn(triggerClass, className)}
        aria-label={rest['aria-label']}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>No client</SelectItem>
        {visible.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            {c.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function ProjectSelect({
  id,
  value,
  onChange,
  disabled,
  className,
  ...rest
}: RefSelectProps) {
  const trpc = useTRPC();
  const { data: projects = [] } = useQuery(
    trpc.projects.list.queryOptions({ includeArchived: true })
  );
  const visible = projects.filter((p) => !p.archived || p.id === value);
  return (
    <Select
      value={value ?? NONE}
      onValueChange={(next) => onChange(next === NONE ? null : next)}
      disabled={disabled}
    >
      <SelectTrigger
        id={id}
        className={cn(triggerClass, className)}
        aria-label={rest['aria-label']}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>No project</SelectItem>
        {visible.map((p) => (
          <SelectItem key={p.id} value={p.id}>
            {p.name}
            {p.client && <span className="text-muted-foreground"> · {p.client.name}</span>}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

interface LabelPickerProps {
  value: string[];
  onChange: (_value: string[]) => void;
  className?: string;
}

export function LabelPicker({ value, onChange, className }: LabelPickerProps) {
  const trpc = useTRPC();
  const [open, setOpen] = useState(false);
  const { data: labels = [] } = useQuery(trpc.labels.list.queryOptions());
  const { groups } = useLabelGroups();
  const selected = labels.filter((l) => value.includes(l.id));
  const toggle = (labelId: string) =>
    onChange(value.includes(labelId) ? value.filter((v) => v !== labelId) : [...value, labelId]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          className={cn('h-auto min-h-11 w-full justify-start gap-1.5 md:min-h-9', className)}
          aria-label="Labels"
        >
          <Tags className="text-muted-foreground" />
          {selected.length === 0 && <span className="text-muted-foreground">No labels</span>}
          <span className="flex flex-wrap gap-1">
            {selected.map((l) => (
              <LabelChip key={l.id} label={l} />
            ))}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-0" align="start">
        <Command>
          <CommandInput placeholder="Find a label" />
          <CommandList>
            <CommandEmpty>No labels. Add them under Settings → Labels.</CommandEmpty>
            {groups.map((group) => {
              const ofKind = labels.filter((l) => l.kind === group.key);
              if (ofKind.length === 0) return null;
              return (
                <CommandGroup key={group.key} heading={group.name}>
                  {ofKind.map((l) => (
                    <CommandItem
                      key={l.id}
                      value={`${l.name} ${l.id}`}
                      onSelect={() => toggle(l.id)}
                    >
                      <Check className={cn(value.includes(l.id) ? 'opacity-100' : 'opacity-0')} />
                      <LabelChip label={l} />
                    </CommandItem>
                  ))}
                </CommandGroup>
              );
            })}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
