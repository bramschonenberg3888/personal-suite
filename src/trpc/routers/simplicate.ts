import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { createTRPCRouter, protectedProcedure } from '../init';
import { createSimplicateClient, transformToSimplicateHours } from '@/lib/api/simplicate';
import { SIMPLICATE_STATUS } from '@/lib/finance/simplicate-status';
import {
  resolveSimplicateTarget,
  type LegacyProjectMapping,
} from '@/lib/finance/simplicate-target';

export const simplicateRouter = createTRPCRouter({
  // Connection management
  connection: createTRPCRouter({
    get: protectedProcedure.query(async ({ ctx }) => {
      const connection = await ctx.db.simplicateConnection.findUnique({
        where: { userId: ctx.userId },
      });
      if (!connection) return null;
      const { apiKey, apiSecret, ...safe } = connection;
      return { ...safe, isConfigured: !!apiKey && !!apiSecret };
    }),

    save: protectedProcedure
      .input(
        z.object({
          subdomain: z.string().min(1),
          apiKey: z.string().optional(),
          apiSecret: z.string().optional(),
          hoursTypeId: z.string().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // Auto-resolve employee ID from Simplicate
        let employeeId: string | undefined;
        if (input.apiKey && input.apiSecret) {
          try {
            const client = createSimplicateClient({
              subdomain: input.subdomain,
              apiKey: input.apiKey,
              apiSecret: input.apiSecret,
            });
            const employees = await client.getEmployees();
            const match = employees.find((e) => e.name === 'Bram Schonenberg');
            employeeId = match?.id;
          } catch {
            // If fetching fails, keep existing employeeId
            const existing = await ctx.db.simplicateConnection.findUnique({
              where: { userId: ctx.userId },
              select: { employeeId: true },
            });
            employeeId = existing?.employeeId ?? undefined;
          }
        }

        return ctx.db.simplicateConnection.upsert({
          where: { userId: ctx.userId },
          create: {
            userId: ctx.userId,
            subdomain: input.subdomain,
            apiKey: input.apiKey,
            apiSecret: input.apiSecret,
            employeeId,
            hoursTypeId: input.hoursTypeId,
          },
          update: {
            subdomain: input.subdomain,
            apiKey: input.apiKey,
            apiSecret: input.apiSecret,
            employeeId,
            hoursTypeId: input.hoursTypeId,
          },
        });
      }),

    test: protectedProcedure.query(async ({ ctx }) => {
      const connection = await ctx.db.simplicateConnection.findUnique({
        where: { userId: ctx.userId },
      });

      if (!connection?.apiKey || !connection?.apiSecret) {
        return { success: false, error: 'API credentials not configured' };
      }

      const client = createSimplicateClient({
        subdomain: connection.subdomain,
        apiKey: connection.apiKey,
        apiSecret: connection.apiSecret,
      });

      return client.testConnection();
    }),
  }),

  // Simplicate data fetching
  projects: createTRPCRouter({
    list: protectedProcedure.query(async ({ ctx }) => {
      const connection = await ctx.db.simplicateConnection.findUnique({
        where: { userId: ctx.userId },
      });

      if (!connection?.apiKey || !connection?.apiSecret) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'Simplicate connection not configured',
        });
      }

      const client = createSimplicateClient({
        subdomain: connection.subdomain,
        apiKey: connection.apiKey,
        apiSecret: connection.apiSecret,
      });

      const projects = await client.getProjects();

      // Return simplified project list for mapping UI
      return projects.map((p) => ({
        id: p.id,
        name: p.name,
        projectNumber: p.project_number,
        organization: p.organization?.name,
        status: p.project_status?.label,
      }));
    }),
  }),

  services: createTRPCRouter({
    list: protectedProcedure
      .input(
        z.object({
          projectId: z.string().min(1),
        })
      )
      .query(async ({ ctx, input }) => {
        const connection = await ctx.db.simplicateConnection.findUnique({
          where: { userId: ctx.userId },
        });

        if (!connection?.apiKey || !connection?.apiSecret) {
          throw new TRPCError({
            code: 'PRECONDITION_FAILED',
            message: 'Simplicate connection not configured',
          });
        }

        const client = createSimplicateClient({
          subdomain: connection.subdomain,
          apiKey: connection.apiKey,
          apiSecret: connection.apiSecret,
        });

        const services = await client.getProjectServices(input.projectId);

        return services.map((s) => ({
          id: s.id,
          name: s.name,
        }));
      }),
  }),

  hourTypes: createTRPCRouter({
    list: protectedProcedure.query(async ({ ctx }) => {
      const connection = await ctx.db.simplicateConnection.findUnique({
        where: { userId: ctx.userId },
      });

      if (!connection?.apiKey || !connection?.apiSecret) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'Simplicate connection not configured',
        });
      }

      const client = createSimplicateClient({
        subdomain: connection.subdomain,
        apiKey: connection.apiKey,
        apiSecret: connection.apiSecret,
      });

      const hourTypes = await client.getHourTypes();

      // Return only active (not blocked) hour types
      return hourTypes
        .filter((h) => !h.blocked)
        .map((h) => ({
          id: h.id,
          label: h.label,
          tariff: h.tariff,
        }));
    }),
  }),

  employees: createTRPCRouter({
    list: protectedProcedure.query(async ({ ctx }) => {
      const connection = await ctx.db.simplicateConnection.findUnique({
        where: { userId: ctx.userId },
      });

      if (!connection?.apiKey || !connection?.apiSecret) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'Simplicate connection not configured',
        });
      }

      const client = createSimplicateClient({
        subdomain: connection.subdomain,
        apiKey: connection.apiKey,
        apiSecret: connection.apiSecret,
      });

      const employees = await client.getEmployees();

      return employees.map((e) => ({
        id: e.id,
        name: e.name,
        function: e.function,
      }));
    }),
  }),

  // Mapping management
  mappings: createTRPCRouter({
    list: protectedProcedure
      .input(
        z
          .object({
            mappingType: z.enum(['project', 'hourtype']).optional(),
          })
          .optional()
      )
      .query(async ({ ctx, input }) => {
        const where: { userId: string; mappingType?: string } = {
          userId: ctx.userId,
        };

        if (input?.mappingType) {
          where.mappingType = input.mappingType;
        }

        return ctx.db.simplicateMapping.findMany({
          where,
          orderBy: { notionValue: 'asc' },
        });
      }),

    upsert: protectedProcedure
      .input(
        z.object({
          notionValue: z.string().min(1),
          simplicateId: z.string().min(1),
          simplicateServiceId: z.string().optional(),
          mappingType: z.enum(['project', 'hourtype']),
        })
      )
      .mutation(async ({ ctx, input }) => {
        return ctx.db.simplicateMapping.upsert({
          where: {
            userId_notionValue_mappingType: {
              userId: ctx.userId,
              notionValue: input.notionValue,
              mappingType: input.mappingType,
            },
          },
          create: {
            userId: ctx.userId,
            notionValue: input.notionValue,
            simplicateId: input.simplicateId,
            simplicateServiceId: input.simplicateServiceId,
            mappingType: input.mappingType,
          },
          update: {
            simplicateId: input.simplicateId,
            simplicateServiceId: input.simplicateServiceId,
          },
        });
      }),

    delete: protectedProcedure
      .input(
        z.object({
          notionValue: z.string().min(1),
          mappingType: z.enum(['project', 'hourtype']),
        })
      )
      .mutation(async ({ ctx, input }) => {
        return ctx.db.simplicateMapping.delete({
          where: {
            userId_notionValue_mappingType: {
              userId: ctx.userId,
              notionValue: input.notionValue,
              mappingType: input.mappingType,
            },
          },
        });
      }),
  }),

  // Push entries to Simplicate
  push: protectedProcedure
    .input(
      z.object({
        entryIds: z.array(z.string()).min(1),
      })
    )
    .mutation(async ({ ctx, input }) => {
      // Get connection
      const connection = await ctx.db.simplicateConnection.findUnique({
        where: { userId: ctx.userId },
      });

      if (!connection?.apiKey || !connection?.apiSecret) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'Simplicate connection not configured',
        });
      }

      if (!connection.employeeId) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'Employee ID not configured in Simplicate settings',
        });
      }

      // Get project mappings
      const mappings = await ctx.db.simplicateMapping.findMany({
        where: { userId: ctx.userId, mappingType: 'project' },
      });

      const projectMappings = new Map<string, LegacyProjectMapping>();

      for (const mapping of mappings) {
        projectMappings.set(mapping.notionValue, {
          projectId: mapping.simplicateId,
          serviceId: mapping.simplicateServiceId,
        });
      }

      // Get entries to push
      const entries = await ctx.db.revenueEntry.findMany({
        where: {
          id: { in: input.entryIds },
          userId: ctx.userId,
        },
        include: { service: true },
      });

      if (entries.length === 0) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'No entries found' });
      }

      // Create Simplicate client
      const client = createSimplicateClient({
        subdomain: connection.subdomain,
        apiKey: connection.apiKey,
        apiSecret: connection.apiSecret,
      });

      const results: {
        entryId: string;
        success: boolean;
        simplicateId?: string;
        error?: string;
      }[] = [];

      for (const entry of entries) {
        const retryMileageOnly =
          !!entry.simplicateHoursId && entry.simplicateStatus === SIMPLICATE_STATUS.mileageFailed;

        // Skip already synced entries
        if (entry.simplicateHoursId && !retryMileageOnly) {
          results.push({
            entryId: entry.id,
            success: true,
            simplicateId: entry.simplicateHoursId,
            error: 'Already synced',
          });
          continue;
        }

        // Derive hours from minutes if not set
        const entryHours = entry.hours ?? (entry.minutes ? entry.minutes / 60 : null);
        // Kilometres-only: no hours but kilometres (covers the legacy type 'Kilometers' too)
        const isKilometersOnly = !entryHours && !!entry.kilometers && entry.kilometers > 0;

        // Validate entry has required fields (unless it's a kilometers-only entry)
        if (!isKilometersOnly && (!entryHours || !entry.startTime)) {
          results.push({
            entryId: entry.id,
            success: false,
            error: `Entry missing ${!entryHours ? 'hours' : 'start time'}`,
          });
          continue;
        }

        const entryDate = entry.startTime;
        if (!entryDate) {
          results.push({
            entryId: entry.id,
            success: false,
            error: 'Entry missing date (start time)',
          });
          continue;
        }

        const resolved = resolveSimplicateTarget(entry, projectMappings, connection.hoursTypeId);
        if (!resolved.ok) {
          results.push({ entryId: entry.id, success: false, error: resolved.error });
          continue;
        }
        const projectMapping = resolved.target;

        if (!isKilometersOnly && !retryMileageOnly && !projectMapping.hourTypeId) {
          results.push({
            entryId: entry.id,
            success: false,
            error: 'Hours type not configured in Simplicate settings or on the service',
          });
          continue;
        }

        try {
          // Resolve project service: use the mapped service, or auto-find one for the entry date
          let serviceId = projectMapping.serviceId ?? undefined;
          if (!serviceId) {
            const dateStr = entryDate.toISOString().split('T')[0];
            const service = await client.findServiceForDate(projectMapping.projectId, dateStr);
            serviceId = service?.id;
          }

          const dateStr = entryDate.toISOString().split('T')[0];
          let simplicateId: string;
          let mileageError: string | null = null;

          if (isKilometersOnly) {
            // Push mileage only (no hours entry)
            simplicateId = await client.postMileage({
              employee_id: connection.employeeId,
              project_id: projectMapping.projectId,
              projectservice_id: serviceId,
              mileage: entry.kilometers!,
              start_date: dateStr,
              note: entry.description ?? undefined,
            });
          } else {
            if (retryMileageOnly) {
              simplicateId = entry.simplicateHoursId!;
            } else {
              const simplicateEntry = transformToSimplicateHours(
                {
                  hours: entryHours!,
                  startTime: entryDate,
                  description: entry.description,
                  billable: entry.billable,
                },
                {
                  employeeId: connection.employeeId,
                  projectId: projectMapping.projectId,
                  projectServiceId: serviceId,
                  hourTypeId: projectMapping.hourTypeId!,
                }
              );

              simplicateId = await client.postHours(simplicateEntry);

              // Save the hours ID before anything else can fail, so a retry never posts the hours twice
              await ctx.db.revenueEntry.update({
                where: { id: entry.id },
                data: {
                  simplicateHoursId: simplicateId,
                  simplicateSyncedAt: new Date(),
                  simplicateStatus:
                    entry.kilometers && entry.kilometers > 0
                      ? SIMPLICATE_STATUS.mileageFailed
                      : SIMPLICATE_STATUS.synced,
                },
              });
            }

            // Push mileage if the entry also has kilometers
            if (entry.kilometers && entry.kilometers > 0) {
              if (!retryMileageOnly) {
                await new Promise((resolve) => setTimeout(resolve, 1000));
              }
              try {
                await client.postMileage({
                  employee_id: connection.employeeId,
                  project_id: projectMapping.projectId,
                  projectservice_id: serviceId,
                  mileage: entry.kilometers,
                  start_date: dateStr,
                  note: entry.description ?? undefined,
                  related_hours_id: simplicateId,
                });
              } catch (error) {
                mileageError = error instanceof Error ? error.message : 'Unknown error';
              }
            }
          }

          if (mileageError) {
            await ctx.db.revenueEntry.update({
              where: { id: entry.id },
              data: { simplicateStatus: SIMPLICATE_STATUS.mileageFailed },
            });
            results.push({
              entryId: entry.id,
              success: false,
              simplicateId,
              error: `Hours pushed, but mileage failed: ${mileageError}`,
            });
          } else {
            await ctx.db.revenueEntry.update({
              where: { id: entry.id },
              data: {
                simplicateHoursId: simplicateId,
                simplicateSyncedAt: new Date(),
                simplicateStatus: SIMPLICATE_STATUS.synced,
              },
            });
            results.push({
              entryId: entry.id,
              success: true,
              simplicateId,
            });
          }
        } catch (error) {
          // Nothing reached Simplicate, or the hours ID is already saved above
          await ctx.db.revenueEntry.update({
            where: { id: entry.id },
            data: {
              simplicateStatus: retryMileageOnly
                ? SIMPLICATE_STATUS.mileageFailed
                : SIMPLICATE_STATUS.failed,
            },
          });

          results.push({
            entryId: entry.id,
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
        }

        // Rate limiting: wait 1 second between requests
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }

      const successCount = results.filter((r) => r.success).length;
      const failCount = results.filter((r) => !r.success).length;

      return {
        results,
        summary: {
          total: entries.length,
          success: successCount,
          failed: failCount,
        },
      };
    }),

  // Get sync status for entries; `mappingError` says why a push would fail before it is tried
  syncStatus: protectedProcedure
    .input(
      z.object({
        entryIds: z.array(z.string()),
      })
    )
    .query(async ({ ctx, input }) => {
      const [entries, mappings, connection] = await Promise.all([
        ctx.db.revenueEntry.findMany({
          where: {
            id: { in: input.entryIds },
            userId: ctx.userId,
          },
          select: {
            id: true,
            client: true,
            serviceId: true,
            service: {
              select: {
                name: true,
                simplicateProjectId: true,
                simplicateServiceId: true,
                simplicateHourTypeId: true,
              },
            },
            simplicateHoursId: true,
            simplicateSyncedAt: true,
            simplicateStatus: true,
          },
        }),
        ctx.db.simplicateMapping.findMany({
          where: { userId: ctx.userId, mappingType: 'project' },
        }),
        ctx.db.simplicateConnection.findUnique({
          where: { userId: ctx.userId },
          select: { hoursTypeId: true },
        }),
      ]);

      const legacy = new Map<string, LegacyProjectMapping>(
        mappings.map((m) => [
          m.notionValue,
          { projectId: m.simplicateId, serviceId: m.simplicateServiceId },
        ])
      );

      return entries.map((e) => {
        const resolved = resolveSimplicateTarget(e, legacy, connection?.hoursTypeId ?? null);
        return {
          entryId: e.id,
          synced: !!e.simplicateHoursId,
          syncedAt: e.simplicateSyncedAt,
          status: e.simplicateStatus,
          mappingError: resolved.ok ? null : resolved.error,
        };
      });
    }),
});
