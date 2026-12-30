import { describe, it, expect } from 'vitest';
import type { PrismaClient } from '@/generated/prisma/client';
import { invoiceUploadRouter, MAX_FILE_SIZE_MB } from '@/trpc/routers/invoice-upload';
import { createCallerFactory, DEFAULT_USER_ID } from '@/trpc/init';
import { makeSession } from '../helpers/auth-session';

describe('invoiceUpload.parse input', () => {
  it('rejects unsupported file types with a readable message', async () => {
    const caller = createCallerFactory(invoiceUploadRouter)({
      userId: DEFAULT_USER_ID,
      db: {} as PrismaClient,
      session: makeSession(),
    });

    await expect(
      caller.parse({ base64: 'AA==', fileName: 'x.gif', mimeType: 'image/gif' as never })
    ).rejects.toThrow('Unsupported file type. Use PDF, JPG, PNG, or WebP.');
  });

  it('rejects files over the 3MB limit with a readable message', async () => {
    const caller = createCallerFactory(invoiceUploadRouter)({
      userId: DEFAULT_USER_ID,
      db: {} as PrismaClient,
      session: makeSession(),
    });
    // 3MB + 1 byte of file data, as base64
    const tooBig = 'A'.repeat(Math.ceil(((MAX_FILE_SIZE_MB * 1024 * 1024 + 1) * 4) / 3) + 4);

    await expect(
      caller.parse({ base64: tooBig, fileName: 'x.pdf', mimeType: 'application/pdf' })
    ).rejects.toThrow('File too large (max 3MB)');
  });

  it('only reads the invoice; saving goes through costs.entries.create', () => {
    expect(Object.keys(invoiceUploadRouter._def.procedures)).toEqual(['parse']);
  });
});
