import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { createTRPCRouter, protectedProcedure } from '../init';
import { parseInvoice, parsedInvoiceSchema } from '@/lib/api/claude';
import { createCostEntryInNotion } from '@/lib/api/notion-costs';
import { toCents } from '@/lib/finance/money';
import { quarterOf } from '@/lib/finance/vat';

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

  confirm: protectedProcedure
    .input(
      z.object({
        name: parsedInvoiceSchema.shape.name,
        amountExclVat: parsedInvoiceSchema.shape.amountExclVat,
        vat: parsedInvoiceSchema.shape.vat,
        invoiceDate: parsedInvoiceSchema.shape.invoiceDate,
        description: parsedInvoiceSchema.shape.description,
        vatRemarks: parsedInvoiceSchema.shape.vatRemarks,
        vatSection: parsedInvoiceSchema.shape.vatSection,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const connection = await ctx.db.notionConnection.findUnique({
        where: { userId: ctx.userId },
      });

      if (!connection?.costsDatabaseId) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'No Notion costs database configured.',
        });
      }

      // Create in Notion
      const notionPageId = await createCostEntryInNotion(connection.costsDatabaseId, {
        name: input.name,
        amountExclVat: input.amountExclVat,
        vat: input.vat,
        invoiceDate: input.invoiceDate,
        description: input.description ?? undefined,
        vatRemarks: input.vatRemarks ?? undefined,
        vatSection: input.vatSection ?? undefined,
      });

      // Create local CostEntry for immediate display
      const date = new Date(input.invoiceDate);
      const quarter = quarterOf(date);

      await ctx.db.costEntry.create({
        data: {
          notionPageId,
          userId: ctx.userId,
          name: input.name,
          amountExclVat: toCents(input.amountExclVat),
          vat: toCents(input.vat),
          invoiceDate: date,
          year: date.getFullYear(),
          quarter,
          description: input.description,
          vatRemarks: input.vatRemarks,
          vatSection: input.vatSection,
        },
      });

      return { notionPageId };
    }),
});
