import { createTRPCRouter } from '../init';
import { drawingRouter } from './drawing';
import { revenueRouter } from './revenue';
import { costsRouter } from './costs';
import { simplicateRouter } from './simplicate';
import { invoiceUploadRouter } from './invoice-upload';
import { hoursRouter } from './hours';
import { invoicesRouter } from './invoices';
import { projectsRouter } from './projects';
import { labelsRouter } from './labels';
import { notesRouter } from './notes';
import { tasksRouter } from './tasks';
import { workspaceRouter } from './workspace';
import { labelGroupsRouter } from './label-groups';
import { searchRouter } from './search';
import { settingsRouter } from './settings';

export const appRouter = createTRPCRouter({
  drawing: drawingRouter,
  revenue: revenueRouter,
  costs: costsRouter,
  simplicate: simplicateRouter,
  invoiceUpload: invoiceUploadRouter,
  hours: hoursRouter,
  invoices: invoicesRouter,
  projects: projectsRouter,
  labels: labelsRouter,
  notes: notesRouter,
  tasks: tasksRouter,
  workspace: workspaceRouter,
  labelGroups: labelGroupsRouter,
  search: searchRouter,
  settings: settingsRouter,
});

export type AppRouter = typeof appRouter;
