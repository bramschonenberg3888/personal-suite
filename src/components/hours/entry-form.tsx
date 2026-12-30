'use client';

import { useId, useState } from 'react';
import { ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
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
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { formatDuration, minutesBetween, parseDuration } from '@/lib/finance/duration';
import { localDateKey } from './hours-utils';
import type { ClientOption, EntryInput } from './types';

export interface EntryFormInitial {
  clientId: string;
  serviceId: string;
  date: string;
  minutes: number | null;
  startTime: string;
  endTime: string;
  breakMinutes: number | null;
  kilometers: number | null;
  description: string;
  billable: boolean;
  rate: number | null;
}

interface EntryFormProps {
  clients: ClientOption[];
  lastServiceByClient: Record<string, string>;
  // Client and date preselected for a new entry (the ones used last)
  defaultClientId?: string;
  defaultDate?: string;
  initial?: EntryFormInitial;
  submitLabel: string;
  pending: boolean;
  error?: string | null;
  onSubmit: (_input: EntryInput) => void;
}

const QUICK_MINUTES = [15, 30, 60];
const touchField = 'h-11 md:h-9';

export function EntryForm({
  clients,
  lastServiceByClient,
  defaultClientId,
  defaultDate,
  initial,
  submitLabel,
  pending,
  error,
  onSubmit,
}: EntryFormProps) {
  const id = useId();
  const selectableClients = clients.filter((c) => c.active || c.id === initial?.clientId);

  const preferredClientId = selectableClients.some((c) => c.id === defaultClientId)
    ? defaultClientId
    : undefined;
  const startClientId = initial?.clientId || preferredClientId || selectableClients[0]?.id || '';

  const pickService = (clientId: string) => {
    const client = selectableClients.find((c) => c.id === clientId);
    const usable = client?.services.filter((s) => s.active) ?? [];
    return usable.find((s) => s.id === lastServiceByClient[clientId]) ?? usable[0];
  };

  const [clientId, setClientId] = useState(startClientId);
  const [serviceId, setServiceId] = useState(
    initial?.serviceId || pickService(startClientId)?.id || ''
  );
  const [date, setDate] = useState(initial?.date ?? defaultDate ?? localDateKey());
  const [duration, setDuration] = useState(initial?.minutes ? formatDuration(initial.minutes) : '');
  const [startTime, setStartTime] = useState(initial?.startTime ?? '');
  const [endTime, setEndTime] = useState(initial?.endTime ?? '');
  const [breakText, setBreakText] = useState(
    initial?.breakMinutes ? String(initial.breakMinutes) : ''
  );
  const [kilometers, setKilometers] = useState(
    initial?.kilometers ? String(initial.kilometers) : ''
  );
  const [kmRate, setKmRate] = useState(
    initial && !initial.minutes && initial.rate != null ? String(initial.rate) : ''
  );
  const [description, setDescription] = useState(initial?.description ?? '');
  const [billable, setBillable] = useState(
    initial?.billable ?? pickService(startClientId)?.billableDefault ?? true
  );
  const [showMore, setShowMore] = useState(
    !!(initial?.startTime || initial?.kilometers || initial?.breakMinutes)
  );
  const [formError, setFormError] = useState<string | null>(null);

  const client = selectableClients.find((c) => c.id === clientId);
  const services = (client?.services ?? []).filter((s) => s.active || s.id === initial?.serviceId);

  const minutes = duration.trim() ? parseDuration(duration) : null;
  const durationInvalid = duration.trim() !== '' && minutes === null;
  const km = Number(kilometers.replace(',', '.')) || 0;
  const kmOnly = !minutes && km > 0;

  const changeClient = (nextClientId: string) => {
    setClientId(nextClientId);
    const next = pickService(nextClientId);
    setServiceId(next?.id ?? '');
    if (next) setBillable(next.billableDefault);
  };

  const changeService = (nextServiceId: string) => {
    setServiceId(nextServiceId);
    const next = services.find((s) => s.id === nextServiceId);
    if (next) setBillable(next.billableDefault);
  };

  const updateTimes = (start: string, end: string, breakValue: string) => {
    setStartTime(start);
    setEndTime(end);
    setBreakText(breakValue);
    if (start && end) {
      const computed = minutesBetween(start, end, Number(breakValue) || 0);
      if (computed) setDuration(formatDuration(computed));
    }
  };

  const addMinutes = (extra: number) => {
    setDuration(formatDuration(Math.min(1440, (minutes ?? 0) + extra)));
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    if (!clientId || !serviceId) return setFormError('Choose a client and a service');
    if (!date) return setFormError('Choose a date');
    if (durationInvalid)
      return setFormError('Enter the duration as 1:30, 1.5 or 90m (max 24 hours)');
    if (!minutes && km <= 0) return setFormError('Enter a duration or kilometres');
    if (kmOnly && billable && !kmRate.trim()) {
      return setFormError('Enter a rate per kilometre, or turn off billable');
    }

    const sameService = initial?.serviceId === serviceId;
    let rate: number | undefined;
    if (kmOnly) rate = Number(kmRate.replace(',', '.')) || undefined;
    else if (sameService && initial?.rate != null && !!minutes) rate = initial.rate;

    onSubmit({
      clientId,
      serviceId,
      date,
      ...(minutes ? { minutes } : {}),
      ...(startTime && endTime ? { startTime, endTime } : startTime ? { startTime } : {}),
      ...(breakText && Number(breakText) > 0 ? { breakMinutes: Number(breakText) } : {}),
      ...(km > 0 ? { kilometers: km } : {}),
      description: description.trim() || undefined,
      billable,
      ...(rate !== undefined && billable ? { rate } : {}),
    });
  };

  if (selectableClients.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        Add a client under Finance → Settings → Clients and services to start registering hours.
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${id}-client`}>Client</Label>
          <Select value={clientId} onValueChange={changeClient}>
            <SelectTrigger id={`${id}-client`} className={cn('w-full', touchField)}>
              <SelectValue placeholder="Choose a client" />
            </SelectTrigger>
            <SelectContent>
              {selectableClients.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor={`${id}-date`}>Date</Label>
          <Input
            id={`${id}-date`}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={touchField}
          />
        </div>
      </div>

      <div className="space-y-2">
        <span id={`${id}-service`} className="text-sm leading-none font-medium">
          Service
        </span>
        <div role="radiogroup" aria-labelledby={`${id}-service`} className="flex flex-wrap gap-2">
          {services.map((s) => {
            const selected = s.id === serviceId;
            return (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => changeService(s.id)}
                className={cn(
                  'focus-visible:ring-ring/50 h-11 rounded-full border px-4 text-sm font-medium transition-colors outline-none focus-visible:ring-[3px] md:h-9',
                  selected
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background hover:bg-accent text-foreground'
                )}
              >
                {s.name}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${id}-duration`}>
          Duration <span className="text-muted-foreground font-normal">(1:30 or 1.5)</span>
        </Label>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            id={`${id}-duration`}
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            placeholder="1:30"
            autoComplete="off"
            aria-invalid={durationInvalid}
            className={cn('w-24', touchField)}
          />
          {QUICK_MINUTES.map((extra) => (
            <Button
              key={extra}
              type="button"
              variant="outline"
              onClick={() => addMinutes(extra)}
              className="h-11 min-w-12 px-3 md:h-9"
            >
              +{extra}
            </Button>
          ))}
        </div>
        {durationInvalid && (
          <p className="text-destructive text-sm">Use 1:30, 1.5 or 90m (up to 24 hours).</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${id}-description`}>Description</Label>
        <Input
          id={`${id}-description`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={500}
          placeholder="What did you do?"
          className={touchField}
        />
      </div>

      <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
        <Switch checked={billable} onCheckedChange={setBillable} aria-label="Billable" />
        Billable
      </label>

      <div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded={showMore}
          onClick={() => setShowMore((v) => !v)}
          className="-ml-2 h-11 md:h-8"
        >
          {showMore ? <ChevronUp /> : <ChevronDown />}
          Times and kilometres
        </Button>

        {showMore && (
          <div className="mt-2 grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor={`${id}-start`}>Start</Label>
              <Input
                id={`${id}-start`}
                type="time"
                value={startTime}
                onChange={(e) => updateTimes(e.target.value, endTime, breakText)}
                className={touchField}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-end`}>End</Label>
              <Input
                id={`${id}-end`}
                type="time"
                value={endTime}
                onChange={(e) => updateTimes(startTime, e.target.value, breakText)}
                className={touchField}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-break`}>Break (min)</Label>
              <Input
                id={`${id}-break`}
                type="number"
                inputMode="numeric"
                min={0}
                max={1440}
                value={breakText}
                onChange={(e) => updateTimes(startTime, endTime, e.target.value)}
                className={touchField}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-km`}>Kilometres</Label>
              <Input
                id={`${id}-km`}
                type="number"
                inputMode="decimal"
                min={0}
                max={2000}
                step="any"
                value={kilometers}
                onChange={(e) => setKilometers(e.target.value)}
                className={touchField}
              />
            </div>
            {kmOnly && billable && (
              <div className="space-y-2">
                <Label htmlFor={`${id}-kmrate`}>Rate per km (€)</Label>
                <Input
                  id={`${id}-kmrate`}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  value={kmRate}
                  onChange={(e) => setKmRate(e.target.value)}
                  className={touchField}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {(formError || error) && (
        <p role="alert" className="text-destructive text-sm">
          {formError ?? error}
        </p>
      )}

      <Button type="submit" disabled={pending} className="h-11 w-full md:h-9 md:w-auto">
        {pending && <Loader2 className="animate-spin" />}
        {submitLabel}
      </Button>
    </form>
  );
}
