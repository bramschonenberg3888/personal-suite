'use client';

import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, Loader2, Plus } from 'lucide-react';
import { useTRPC } from '@/trpc/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ClientSelect } from '@/components/workspace/pickers';
import type { ProjectRow } from '@/components/workspace/types';

export function useInvalidateWorkspace() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries(trpc.projects.pathFilter());
    queryClient.invalidateQueries(trpc.labels.pathFilter());
    queryClient.invalidateQueries(trpc.labelGroups.pathFilter());
    queryClient.invalidateQueries(trpc.notes.pathFilter());
    queryClient.invalidateQueries(trpc.tasks.pathFilter());
    queryClient.invalidateQueries(trpc.workspace.pathFilter());
    queryClient.invalidateQueries(trpc.search.pathFilter());
  };
}

export function ProjectsSettings() {
  const id = useId();
  const trpc = useTRPC();
  const invalidate = useInvalidateWorkspace();
  const { data: projects = [] } = useQuery(
    trpc.projects.list.queryOptions({ includeArchived: true })
  );
  const [name, setName] = useState('');
  const [clientId, setClientId] = useState<string | null>(null);
  const create = useMutation(
    trpc.projects.create.mutationOptions({
      onSuccess: () => {
        setName('');
        invalidate();
      },
    })
  );

  return (
    <div className="space-y-4">
      <form
        className="grid gap-2 sm:grid-cols-[1fr_12rem_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) create.mutate({ name: name.trim(), clientId });
        }}
      >
        <Label htmlFor={`${id}-name`} className="sr-only">
          Project name
        </Label>
        <Input
          id={`${id}-name`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New project"
          maxLength={120}
          className="h-11 md:h-9"
        />
        <ClientSelect
          value={clientId}
          onChange={setClientId}
          aria-label="Client of the new project"
        />
        <Button type="submit" disabled={!name.trim() || create.isPending} className="h-11 md:h-9">
          {create.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
          Add
        </Button>
      </form>
      {create.error && (
        <p role="alert" className="text-destructive text-sm">
          {create.error.message}
        </p>
      )}
      <ul className="divide-y">
        {projects.length === 0 && (
          <li className="text-muted-foreground py-2 text-sm">No projects yet</li>
        )}
        {projects.map((p) => (
          <ProjectItem key={p.id} project={p} onChanged={invalidate} />
        ))}
      </ul>
    </div>
  );
}

function ProjectItem({ project, onChanged }: { project: ProjectRow; onChanged: () => void }) {
  const trpc = useTRPC();
  const [name, setName] = useState(project.name);
  const update = useMutation(trpc.projects.update.mutationOptions({ onSuccess: onChanged }));
  const archive = useMutation(trpc.projects.archive.mutationOptions({ onSuccess: onChanged }));
  const error = update.error ?? archive.error;

  return (
    <li className="space-y-1 py-2">
      <div className="grid items-center gap-2 sm:grid-cols-[1fr_12rem_auto]">
        <Input
          value={name}
          aria-label="Project name"
          onChange={(e) => setName(e.target.value)}
          onBlur={() => {
            if (name.trim() && name.trim() !== project.name) {
              update.mutate({ id: project.id, name: name.trim() });
            }
          }}
          maxLength={120}
          className="h-11 md:h-9"
          disabled={project.archived}
        />
        <ClientSelect
          value={project.clientId}
          onChange={(clientId) => update.mutate({ id: project.id, clientId })}
          aria-label={`Client of ${project.name}`}
          disabled={project.archived}
        />
        <Button
          variant="ghost"
          onClick={() => archive.mutate({ id: project.id, archived: !project.archived })}
          disabled={archive.isPending}
          className="h-11 md:h-9"
        >
          {project.archived ? <ArchiveRestore /> : <Archive />}
          {project.archived ? 'Restore' : 'Archive'}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error.message}
        </p>
      )}
    </li>
  );
}
