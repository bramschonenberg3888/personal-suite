import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@/trpc/routers/_app';

type Outputs = inferRouterOutputs<AppRouter>;

export type TaskRow = Outputs['tasks']['list'][number];
export type LabelRow = Outputs['labels']['list'][number];
export type ProjectRow = Outputs['projects']['list'][number];
export type ClientRef = Outputs['workspace']['clients'][number];
export type NoteTreeRow = Outputs['notes']['tree'][number];
export type NoteDetail = Outputs['notes']['byId'];
export type MentionOption = Outputs['workspace']['mentionSearch'][number];
export type LabelGroupRow = Outputs['labelGroups']['list'][number];
export type SearchResultRow = Outputs['search']['all'][number];
