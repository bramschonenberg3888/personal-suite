import { Prisma } from '@/generated/prisma/client';
import { createTRPCRouter, protectedProcedure } from '../init';
import { mergeSettings, settingsPatchSchema } from '@/lib/settings/settings-shared';
import { loadSettings } from '@/lib/settings/settings';

export const settingsRouter = createTRPCRouter({
  // Stored values are read field by field, so a bad or outdated one falls back to its default
  get: protectedProcedure.query(({ ctx }) => loadSettings(ctx.db, ctx.userId)),

  update: protectedProcedure.input(settingsPatchSchema).mutation(async ({ ctx, input }) => {
    const merged = mergeSettings(await loadSettings(ctx.db, ctx.userId), input);
    const data = merged as unknown as Prisma.InputJsonObject;
    await ctx.db.userSettings.upsert({
      where: { userId: ctx.userId },
      create: { userId: ctx.userId, data },
      update: { data },
    });
    return merged;
  }),
});
