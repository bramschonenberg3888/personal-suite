import { createTRPCRouter } from '../init';
import { drawingRouter } from './drawing';
import { revenueRouter } from './revenue';
import { costsRouter } from './costs';
import { simplicateRouter } from './simplicate';
import { invoiceUploadRouter } from './invoice-upload';
import { hoursRouter } from './hours';
import { invoicesRouter } from './invoices';

export const appRouter = createTRPCRouter({
  drawing: drawingRouter,
  revenue: revenueRouter,
  costs: costsRouter,
  simplicate: simplicateRouter,
  invoiceUpload: invoiceUploadRouter,
  hours: hoursRouter,
  invoices: invoicesRouter,
});

export type AppRouter = typeof appRouter;
