import { describe, it, expect } from 'vitest';
import type { PrismaClient } from '@/generated/prisma/client';
import { invoiceUploadRouter } from '@/trpc/routers/invoice-upload';
import { createCallerFactory, DEFAULT_USER_ID } from '@/trpc/init';

describe('invoiceUpload.parse input', () => {
  it('rejects unsupported file types with a readable message', async () => {
    const caller = createCallerFactory(invoiceUploadRouter)({
      userId: DEFAULT_USER_ID,
      db: {} as PrismaClient,
    });

    await expect(
      caller.parse({ base64: 'AA==', fileName: 'x.gif', mimeType: 'image/gif' as never })
    ).rejects.toThrow('Unsupported file type. Use PDF, JPG, PNG, or WebP.');
  });
});
