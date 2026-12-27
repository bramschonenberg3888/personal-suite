import { createTRPCRouter } from '../init';
import { drawingRouter } from './drawing';
import { revenueRouter } from './revenue';
import { costsRouter } from './costs';
import { simplicateRouter } from './simplicate';
import { invoiceUploadRouter } from './invoice-upload';

export const appRouter = createTRPCRouter({
  drawing: drawingRouter,
  revenue: revenueRouter,
  costs: costsRouter,
  simplicate: simplicateRouter,
  invoiceUpload: invoiceUploadRouter,
});

export type AppRouter = typeof appRouter;
