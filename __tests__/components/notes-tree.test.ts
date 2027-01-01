import { describe, it, expect } from 'vitest';
import { buildNoteTree, type TreeNote } from '@/components/notes/notes-tree';

const note = (id: string, fields: Partial<TreeNote> = {}): TreeNote => ({
  id,
  title: id,
  icon: null,
  parentId: null,
  clientId: null,
  projectId: null,
  labels: [],
  ...fields,
});

const clients = [
  { id: 'c1', name: 'Acme' },
  { id: 'c2', name: 'Empty' },
];
const projects = [
  { id: 'p1', name: 'Website', clientId: 'c1', archived: false },
  { id: 'p2', name: 'Garden', clientId: null, archived: false },
  { id: 'p3', name: 'Old', clientId: 'c1', archived: true },
];

describe('buildNoteTree', () => {
  it('groups notes under client → project, with loose notes in the inbox', () => {
    const tree = buildNoteTree(
      [
        note('a', { clientId: 'c1', projectId: 'p1' }),
        note('b', { clientId: 'c1' }),
        note('c', { projectId: 'p2' }),
        note('d'),
      ],
      projects,
      clients
    );
    expect(tree.inbox.map((n) => n.note.id)).toEqual(['d']);
    expect(tree.clients.map((g) => g.client?.name ?? 'Personal')).toEqual(['Acme', 'Personal']);
    const acme = tree.clients[0];
    expect(acme.notes.map((n) => n.note.id)).toEqual(['b']);
    expect(acme.projects.map((p) => [p.project.id, p.notes.map((n) => n.note.id)])).toEqual([
      ['p1', ['a']],
    ]);
    expect(tree.clients[1].projects[0].notes[0].note.id).toBe('c');
  });

  it('nests sub-pages under their parent, whatever their own project', () => {
    const tree = buildNoteTree(
      [note('parent', { projectId: 'p2' }), note('child', { parentId: 'parent', clientId: 'c1' })],
      projects,
      clients
    );
    expect(tree.clients).toHaveLength(1);
    const parent = tree.clients[0].projects[0].notes[0];
    expect(parent.children.map((c) => c.note.id)).toEqual(['child']);
  });

  it('treats a sub-page whose parent is filtered out as a root', () => {
    const tree = buildNoteTree([note('child', { parentId: 'gone' })], projects, clients);
    expect(tree.inbox.map((n) => n.note.id)).toEqual(['child']);
  });

  it('can list empty active projects so notes can be added to them', () => {
    const tree = buildNoteTree([], projects, clients, { includeEmptyProjects: true });
    expect(tree.clients.map((g) => g.projects.map((p) => p.project.id))).toEqual([['p1'], ['p2']]);
  });
});
