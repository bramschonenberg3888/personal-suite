import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { createTRPCRouter, protectedProcedure } from '../init';
import { parseInvoice } from '@/lib/api/claude';

const ALLOWED_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;
// Vercel rejects request bodies over 4.5MB; a 3MB file is ~4MB as base64.
export const MAX_FILE_SIZE_MB = 3;
const MAX_BASE64_SIZE = Math.ceil((MAX_FILE_SIZE_MB * 1024 * 1024 * 4) / 3);

export const invoiceUploadRouter = createTRPCRouter({
  parse: protectedProcedure
    .input(
      z.object({
        base64: z.string().max(MAX_BASE64_SIZE, `File too large (max ${MAX_FILE_SIZE_MB}MB)`),
        fileName: z.string(),
        mimeType: z.enum(ALLOWED_MIME_TYPES, {
          error: 'Unsupported file type. Use PDF, JPG, PNG, or WebP.',
        }),
      })
    )
    .mutation(async ({ input }) => {
      try {
        const parsed = await parseInvoice(input.base64, input.mimeType);
        return parsed;
      } catch (error) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message:
            error instanceof Error ? error.message : 'Failed to parse invoice. Please try again.',
        });
      }
    }),
});
