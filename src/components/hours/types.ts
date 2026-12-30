import type { inferRouterInputs, inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@/trpc/routers/_app';

type Outputs = inferRouterOutputs<AppRouter>;

export type EntryInput = inferRouterInputs<AppRouter>['hours']['entries']['create'];
export type ClientOption = Outputs['hours']['clients']['list'][number];
export type RecentEntry = Outputs['hours']['entries']['recent']['entries'][number];
