import { COOKIE_NAME } from "@shared/const";
import { z } from "zod";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { adminProcedure, publicProcedure, router, workspaceMemberProcedure } from "./_core/trpc";
import * as crmDb from "./crmDb";
import { searchPrices } from "./priceSearch";

const entityTypeSchema = z.enum(["contact", "company", "deal"]);
const stageColorSchema = z.enum(["slate", "blue", "indigo", "amber", "emerald", "rose"]);
const stageStatusSchema = z.enum(["open", "won", "lost"]);
const fieldTypeSchema = z.enum([
  "text",
  "number",
  "currency",
  "select",
  "multiselect",
  "date",
  "url",
  "checkbox",
]);
const contactStatusSchema = z.enum(["lead", "active", "customer", "archived"]);
const activityTypeSchema = z.enum(["note", "call", "meeting", "email", "stage_change", "system"]);
const taskPrioritySchema = z.enum(["low", "medium", "high"]);
const presetKeySchema = z.enum(["b2b_sales", "agency", "fundraising", "recruiting"]);

export const appRouter = router({
  priceSearch: workspaceMemberProcedure
    .input(z.object({ query: z.string().trim().min(2).max(100), iraqOnly:z.boolean().optional() }))
    .mutation(({ input }) => searchPrices(input.query,input.iraqOnly)),
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  workspace: router({
    get: workspaceMemberProcedure.query(() => crmDb.getWorkspaceConfig()),
    update: adminProcedure
      .input(
        z.object({
          name: z.string().min(1).max(120).optional(),
          currency: z.string().min(3).max(8).optional(),
          staleDealDays: z.number().int().min(1).max(365).optional(),
          dealLabelSingular: z.string().min(1).max(48).optional(),
          dealLabelPlural: z.string().min(1).max(48).optional(),
          companyLabelSingular: z.string().min(1).max(48).optional(),
          companyLabelPlural: z.string().min(1).max(48).optional(),
          contactLabelSingular: z.string().min(1).max(48).optional(),
          contactLabelPlural: z.string().min(1).max(48).optional(),
        })
      )
      .mutation(({ input }) => crmDb.updateWorkspaceConfig(input)),
    applyPreset: adminProcedure
      .input(z.object({ presetKey: presetKeySchema }))
      .mutation(({ input }) => crmDb.seedPresetData(input.presetKey, true)),
  }),

  pipelines: router({
    list: workspaceMemberProcedure.query(() => crmDb.listPipelinesWithStages()),
    create: adminProcedure
      .input(
        z.object({
          name: z.string().min(1).max(120),
          description: z.string().max(500).optional(),
        })
      )
      .mutation(({ input }) => crmDb.createPipeline(input)),
    update: adminProcedure
      .input(
        z.object({
          id: z.number().int(),
          name: z.string().min(1).max(120).optional(),
          description: z.string().max(500).nullable().optional(),
        })
      )
      .mutation(({ input }) => crmDb.updatePipeline(input)),
    delete: adminProcedure
      .input(z.object({ id: z.number().int() }))
      .mutation(({ input }) => crmDb.deletePipeline(input.id)),
    createStage: adminProcedure
      .input(
        z.object({
          pipelineId: z.number().int(),
          name: z.string().min(1).max(120),
          color: stageColorSchema.default("slate"),
          status: stageStatusSchema.default("open"),
          probability: z.number().int().min(0).max(100).default(50),
        })
      )
      .mutation(({ input }) => crmDb.createStage(input)),
    updateStage: adminProcedure
      .input(
        z.object({
          id: z.number().int(),
          name: z.string().min(1).max(120).optional(),
          color: stageColorSchema.optional(),
          status: stageStatusSchema.optional(),
          probability: z.number().int().min(0).max(100).optional(),
        })
      )
      .mutation(({ input }) => crmDb.updateStage(input)),
    reorderStages: adminProcedure
      .input(
        z.object({
          pipelineId: z.number().int(),
          orderedIds: z.array(z.number().int()).min(1),
        })
      )
      .mutation(({ input }) => crmDb.reorderStages(input.pipelineId, input.orderedIds)),
    deleteStage: adminProcedure
      .input(
        z.object({
          id: z.number().int(),
          fallbackStageId: z.number().int().optional(),
        })
      )
      .mutation(({ input }) => crmDb.deleteStage(input.id, input.fallbackStageId)),
  }),

  customFields: router({
    list: workspaceMemberProcedure
      .input(z.object({ entityType: entityTypeSchema.optional() }).optional())
      .query(({ input }) => crmDb.listCustomFields(input?.entityType)),
    create: adminProcedure
      .input(
        z.object({
          entityType: entityTypeSchema,
          label: z.string().min(1).max(120),
          fieldType: fieldTypeSchema,
          options: z.array(z.string()).default([]),
          required: z.boolean().default(false),
          showInTable: z.boolean().default(true),
        })
      )
      .mutation(({ input }) => crmDb.createCustomField(input)),
    update: adminProcedure
      .input(
        z.object({
          id: z.number().int(),
          label: z.string().min(1).max(120).optional(),
          options: z.array(z.string()).optional(),
          required: z.boolean().optional(),
          showInTable: z.boolean().optional(),
        })
      )
      .mutation(({ input }) => crmDb.updateCustomField(input)),
    delete: adminProcedure
      .input(z.object({ id: z.number().int() }))
      .mutation(({ input }) => crmDb.deleteCustomField(input.id)),
  }),

  companies: router({
    list: workspaceMemberProcedure.query(() => crmDb.listCompaniesWithRollups()),
    get: workspaceMemberProcedure
      .input(z.object({ id: z.number().int() }))
      .query(({ input }) => crmDb.getCompanyDetail(input.id)),
    create: adminProcedure
      .input(
        z.object({
          name: z.string().min(1).max(180),
          domain: z.string().max(180).optional(),
          industry: z.string().max(120).optional(),
          size: z.string().max(64).optional(),
          location: z.string().max(140).optional(),
          website: z.string().max(320).optional(),
          notes: z.string().max(4000).optional(),
          customFields: z.record(z.string(), z.unknown()).optional(),
        })
      )
      .mutation(({ input }) => crmDb.createCompany(input)),
    update: adminProcedure
      .input(
        z.object({
          id: z.number().int(),
          name: z.string().min(1).max(180).optional(),
          domain: z.string().max(180).nullable().optional(),
          industry: z.string().max(120).nullable().optional(),
          size: z.string().max(64).nullable().optional(),
          location: z.string().max(140).nullable().optional(),
          website: z.string().max(320).nullable().optional(),
          notes: z.string().max(4000).nullable().optional(),
          customFields: z.record(z.string(), z.unknown()).optional(),
        })
      )
      .mutation(({ input }) => crmDb.updateCompany(input)),
    delete: adminProcedure
      .input(z.object({ id: z.number().int() }))
      .mutation(({ input }) => crmDb.deleteCompany(input.id)),
  }),

  contacts: router({
    list: workspaceMemberProcedure.query(() => crmDb.listContactsEnriched()),
    get: workspaceMemberProcedure
      .input(z.object({ id: z.number().int() }))
      .query(({ input }) => crmDb.getContactDetail(input.id)),
    create: adminProcedure
      .input(
        z.object({
          firstName: z.string().min(1).max(120),
          lastName: z.string().max(120).optional(),
          email: z.string().max(240).optional(),
          phone: z.string().max(64).optional(),
          title: z.string().max(140).optional(),
          companyId: z.number().int().nullable().optional(),
          status: contactStatusSchema.optional(),
          customFields: z.record(z.string(), z.unknown()).optional(),
        })
      )
      .mutation(({ input }) => crmDb.createContact(input)),
    update: adminProcedure
      .input(
        z.object({
          id: z.number().int(),
          firstName: z.string().min(1).max(120).optional(),
          lastName: z.string().max(120).optional(),
          email: z.string().max(240).nullable().optional(),
          phone: z.string().max(64).nullable().optional(),
          title: z.string().max(140).nullable().optional(),
          companyId: z.number().int().nullable().optional(),
          status: contactStatusSchema.optional(),
          customFields: z.record(z.string(), z.unknown()).optional(),
        })
      )
      .mutation(({ input }) => crmDb.updateContact(input)),
    delete: adminProcedure
      .input(z.object({ id: z.number().int() }))
      .mutation(({ input }) => crmDb.deleteContact(input.id)),
  }),

  deals: router({
    list: workspaceMemberProcedure
      .input(z.object({ pipelineId: z.number().int().optional() }).optional())
      .query(({ input }) => crmDb.listDealsEnriched(input?.pipelineId)),
    get: workspaceMemberProcedure
      .input(z.object({ id: z.number().int() }))
      .query(({ input }) => crmDb.getDealDetail(input.id)),
    create: adminProcedure
      .input(
        z.object({
          title: z.string().min(1).max(200),
          pipelineId: z.number().int(),
          stageId: z.number().int(),
          companyId: z.number().int().nullable().optional(),
          primaryContactId: z.number().int().nullable().optional(),
          value: z.number().int().min(0).optional(),
          currency: z.string().max(8).optional(),
          expectedCloseDate: z.string().max(20).nullable().optional(),
          ownerName: z.string().max(120).optional(),
          nextStep: z.string().max(240).nullable().optional(),
          nextStepDueDate: z.string().max(20).nullable().optional(),
          customFields: z.record(z.string(), z.unknown()).optional(),
        })
      )
      .mutation(({ input }) => crmDb.createDeal(input)),
    update: adminProcedure
      .input(
        z.object({
          id: z.number().int(),
          title: z.string().min(1).max(200).optional(),
          pipelineId: z.number().int().optional(),
          stageId: z.number().int().optional(),
          companyId: z.number().int().nullable().optional(),
          primaryContactId: z.number().int().nullable().optional(),
          value: z.number().int().min(0).optional(),
          expectedCloseDate: z.string().max(20).nullable().optional(),
          ownerName: z.string().max(120).optional(),
          nextStep: z.string().max(240).nullable().optional(),
          nextStepDueDate: z.string().max(20).nullable().optional(),
          customFields: z.record(z.string(), z.unknown()).optional(),
        })
      )
      .mutation(({ input }) => crmDb.updateDeal(input)),
    moveStage: adminProcedure
      .input(z.object({ id: z.number().int(), stageId: z.number().int() }))
      .mutation(({ input }) => crmDb.moveDealStage(input.id, input.stageId)),
    delete: adminProcedure
      .input(z.object({ id: z.number().int() }))
      .mutation(({ input }) => crmDb.deleteDeal(input.id)),
    addRole: adminProcedure
      .input(
        z.object({
          dealId: z.number().int(),
          contactId: z.number().int(),
          role: z.string().min(1).max(80),
        })
      )
      .mutation(({ input }) => crmDb.addDealContactRole(input.dealId, input.contactId, input.role)),
    removeRole: adminProcedure
      .input(z.object({ id: z.number().int() }))
      .mutation(({ input }) => crmDb.removeDealContactRole(input.id)),
  }),

  activities: router({
    list: workspaceMemberProcedure
      .input(
        z
          .object({
            entityType: entityTypeSchema.optional(),
            entityId: z.number().int().optional(),
            limit: z.number().int().min(1).max(100).optional(),
          })
          .optional()
      )
      .query(({ input }) =>
        crmDb.listActivities(input?.entityType, input?.entityId, input?.limit ?? 40)
      ),
    create: adminProcedure
      .input(
        z.object({
          entityType: entityTypeSchema,
          entityId: z.number().int(),
          type: activityTypeSchema,
          title: z.string().min(1).max(200),
          body: z.string().max(6000).optional(),
          authorName: z.string().max(120).optional(),
        })
      )
      .mutation(({ input }) => crmDb.createActivity(input)),
    delete: adminProcedure
      .input(z.object({ id: z.number().int() }))
      .mutation(({ input }) => crmDb.deleteActivity(input.id)),
  }),

  tasks: router({
    list: workspaceMemberProcedure.query(() => crmDb.listTasksEnriched()),
    create: adminProcedure
      .input(
        z.object({
          title: z.string().min(1).max(240),
          description: z.string().max(2000).optional(),
          dueDate: z.string().max(20).nullable().optional(),
          priority: taskPrioritySchema.optional(),
          entityType: entityTypeSchema.nullable().optional(),
          entityId: z.number().int().nullable().optional(),
          assigneeName: z.string().max(120).optional(),
        })
      )
      .mutation(({ input }) => crmDb.createTask(input)),
    toggleComplete: adminProcedure
      .input(z.object({ id: z.number().int(), completed: z.boolean() }))
      .mutation(({ input }) => crmDb.toggleTaskComplete(input.id, input.completed)),
    delete: adminProcedure
      .input(z.object({ id: z.number().int() }))
      .mutation(({ input }) => crmDb.deleteTask(input.id)),
  }),

  savedViews: router({
    list: workspaceMemberProcedure
      .input(z.object({ entityType: entityTypeSchema.optional() }).optional())
      .query(({ input }) => crmDb.listSavedViews(input?.entityType)),
    create: adminProcedure
      .input(
        z.object({
          name: z.string().min(1).max(120),
          entityType: entityTypeSchema,
          layout: z.enum(["board", "table"]),
          pipelineId: z.number().int().nullable().optional(),
          filters: z.record(z.string(), z.unknown()).default({}),
          sortBy: z.string().default("updatedAt"),
          sortDir: z.enum(["asc", "desc"]).default("desc"),
          visibleColumns: z.array(z.string()).default([]),
          pinned: z.boolean().default(true),
        })
      )
      .mutation(({ input }) => crmDb.createSavedView(input)),
    delete: adminProcedure
      .input(z.object({ id: z.number().int() }))
      .mutation(({ input }) => crmDb.deleteSavedView(input.id)),
  }),

  overview: router({
    get: workspaceMemberProcedure.query(() => crmDb.getOverviewSummary()),
  }),

  search: router({
    global: workspaceMemberProcedure
      .input(z.object({ query: z.string().max(120) }))
      .query(({ input }) => crmDb.globalSearch(input.query)),
  }),

  data: router({
    importCsv: adminProcedure
      .input(
        z.object({
          entityType: entityTypeSchema,
          rows: z.array(z.record(z.string(), z.string())).max(500),
          mapping: z.record(z.string(), z.string()),
          pipelineId: z.number().int().optional(),
          stageId: z.number().int().optional(),
        })
      )
      .mutation(({ input }) => crmDb.importCsvRecords(input)),
    listEvents: workspaceMemberProcedure
      .input(z.object({ limit: z.number().int().min(1).max(100).optional() }).optional())
      .query(({ input }) => crmDb.listDomainEvents(input?.limit ?? 50)),
  }),
});

export type AppRouter = typeof appRouter;
