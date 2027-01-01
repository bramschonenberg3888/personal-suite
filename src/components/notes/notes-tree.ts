// Pure: groups the flat note list into Client → Project → notes, with sub-pages nested under their
// parent. A sub-page stays under its parent even when its own client/project differ.
export interface TreeNote {
  id: string;
  title: string;
  icon: string | null;
  parentId: string | null;
  clientId: string | null;
  projectId: string | null;
  labels: { id: string }[];
}

export interface TreeProject {
  id: string;
  name: string;
  clientId: string | null;
  archived: boolean;
}

export interface TreeClient {
  id: string;
  name: string;
}

export interface NoteNode<N extends TreeNote = TreeNote> {
  note: N;
  children: NoteNode<N>[];
}

export interface ProjectGroup<N extends TreeNote = TreeNote> {
  project: TreeProject;
  notes: NoteNode<N>[];
}

export interface ClientGroup<N extends TreeNote = TreeNote> {
  // null = projects without a client ("Personal")
  client: TreeClient | null;
  projects: ProjectGroup<N>[];
  notes: NoteNode<N>[];
}

export interface NoteTree<N extends TreeNote = TreeNote> {
  clients: ClientGroup<N>[];
  inbox: NoteNode<N>[];
}

export function buildNoteTree<N extends TreeNote>(
  notes: N[],
  projects: TreeProject[],
  clients: TreeClient[],
  opts: { includeEmptyProjects?: boolean } = {}
): NoteTree<N> {
  const ids = new Set(notes.map((n) => n.id));
  const nodes = new Map<string, NoteNode<N>>(notes.map((n) => [n.id, { note: n, children: [] }]));
  const roots: NoteNode<N>[] = [];
  for (const note of notes) {
    const node = nodes.get(note.id)!;
    if (note.parentId && ids.has(note.parentId) && note.parentId !== note.id) {
      nodes.get(note.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const projectById = new Map(projects.map((p) => [p.id, p]));
  const projectNotes = new Map<string, NoteNode<N>[]>();
  const clientNotes = new Map<string, NoteNode<N>[]>();
  const inbox: NoteNode<N>[] = [];
  for (const node of roots) {
    const { projectId, clientId } = node.note;
    if (projectId && projectById.has(projectId)) {
      projectNotes.set(projectId, [...(projectNotes.get(projectId) ?? []), node]);
    } else if (clientId) {
      clientNotes.set(clientId, [...(clientNotes.get(clientId) ?? []), node]);
    } else {
      inbox.push(node);
    }
  }

  const visibleProjects = projects.filter(
    (p) => projectNotes.has(p.id) || (opts.includeEmptyProjects && !p.archived)
  );
  const groupFor = (clientId: string | null): ClientGroup<N> | null => {
    const client = clientId ? clients.find((c) => c.id === clientId) : null;
    if (clientId && !client) return null;
    const groupProjects = visibleProjects
      .filter((p) => (p.clientId ?? null) === clientId)
      .map((project) => ({ project, notes: projectNotes.get(project.id) ?? [] }));
    const groupNotes = clientId ? (clientNotes.get(clientId) ?? []) : [];
    if (groupProjects.length === 0 && groupNotes.length === 0) return null;
    return { client: client ?? null, projects: groupProjects, notes: groupNotes };
  };

  const groups = clients.map((c) => groupFor(c.id)).filter((g): g is ClientGroup<N> => g !== null);
  const personal = groupFor(null);
  if (personal) groups.push(personal);

  // Notes of a client that no longer exists in the list fall back to the inbox
  const known = new Set(clients.map((c) => c.id));
  for (const [clientId, list] of clientNotes) if (!known.has(clientId)) inbox.push(...list);

  return { clients: groups, inbox };
}
