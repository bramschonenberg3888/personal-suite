import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { Prisma, type PrismaClient } from '@/generated/prisma/client';
import { DEFAULT_LABEL_GROUPS } from '@/lib/tasks/task-shared';

export type Db = PrismaClient | Prisma.TransactionClient;

export const idInput = z.string().min(1).max(64);
export const optionalRef = idInput.nullish();

export function rethrowUnique(error: unknown, message: string): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    throw new TRPCError({ code: 'CONFLICT', message });
  }
  throw error;
}

export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

// A project with a client decides the clientId of everything in it; a personal project (no client)
// keeps whatever client was given. `undefined` in the input means "unchanged" (from `current`).
export async function resolveClientProject(
  db: Db,
  userId: string,
  input: { clientId?: string | null; projectId?: string | null },
  current: { clientId: string | null; projectId: string | null } = {
    clientId: null,
    projectId: null,
  }
): Promise<{ clientId: string | null; projectId: string | null }> {
  const projectId = input.projectId !== undefined ? input.projectId : current.projectId;
  const requestedClientId = input.clientId !== undefined ? input.clientId : current.clientId;

  if (projectId) {
    const project = await db.project.findFirst({
      where: { id: projectId, userId },
      select: { clientId: true },
    });
    if (!project) throw new TRPCError({ code: 'NOT_FOUND', message: 'Project not found' });
    if (project.clientId) {
      if (input.clientId !== undefined && input.clientId !== project.clientId) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: "The client must match the project's client",
        });
      }
      return { clientId: project.clientId, projectId };
    }
  }

  if (requestedClientId) {
    const client = await db.client.findFirst({
      where: { id: requestedClientId, userId },
      select: { id: true },
    });
    if (!client) throw new TRPCError({ code: 'NOT_FOUND', message: 'Client not found' });
  }
  return { clientId: requestedClientId ?? null, projectId: projectId ?? null };
}

export async function verifyLabels(db: Db, userId: string, labelIds: string[]): Promise<string[]> {
  const unique = [...new Set(labelIds)];
  if (unique.length === 0) return unique;
  const count = await db.label.count({ where: { id: { in: unique }, userId } });
  if (count !== unique.length)
    throw new TRPCError({ code: 'NOT_FOUND', message: 'Label not found' });
  return unique;
}

export const LABEL_SELECT = { select: { id: true, name: true, kind: true, color: true } } as const;
export const REF_SELECT = { select: { id: true, name: true } } as const;

// The three default groups are created the first time a user has none (lazy, so no data migration).
// createMany skips duplicates, so two requests racing on the first load both end up with one set.
export async function ensureLabelGroups(db: Db, userId: string) {
  const find = () =>
    db.labelGroup.findMany({ where: { userId }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
  const groups = await find();
  if (groups.length > 0) return groups;
  await db.labelGroup.createMany({
    data: DEFAULT_LABEL_GROUPS.map((g, index) => ({
      userId,
      key: g.key,
      name: g.name,
      sortOrder: index,
    })),
    skipDuplicates: true,
  });
  return find();
}

export async function assertLabelGroup(db: Db, userId: string, key: string) {
  const groups = await ensureLabelGroups(db, userId);
  if (!groups.some((g) => g.key === key)) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'Unknown label group' });
  }
}
