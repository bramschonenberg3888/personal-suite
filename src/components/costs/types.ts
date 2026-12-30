import type { inferRouterInputs, inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@/trpc/routers/_app';

type Outputs = inferRouterOutputs<AppRouter>['costs'];

export type CostInput = inferRouterInputs<AppRouter>['costs']['entries']['create'];
export type CostRow = Outputs['entries']['list'][number];
export type SupplierRow = Outputs['suppliers']['list'][number];

export interface CostFilters {
  startDate?: Date;
  endDate?: Date;
  vatSections?: string[];
  needsAttention?: boolean;
}
