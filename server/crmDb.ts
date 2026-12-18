import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import {
  activities,
  companies,
  contacts,
  customFieldDefinitions,
  dealContacts,
  deals,
  domainEvents,
  pipelines,
  pipelineStages,
  savedViews,
  tasks,
  workspaceSettings,
  type Activity,
  type Company,
  type Contact,
  type CustomFieldDefinition,
  type Deal,
  type DomainEvent,
  type Pipeline,
  type PipelineStage,
  type SavedView,
  type Task,
  type WorkspaceSettings,
} from "../drizzle/schema";
import {
  coerceCustomFieldValue,
  computeDaysSince,
  computeWeightedValue,
  getTodayIsoDate,
  isDealStale,
  slugifyFieldKey,
  type ActivityType,
  type ContactStatus,
  type CustomFieldType,
  type EntityType,
  type PresetKey,
  type StageColorKey,
  type StageStatus,
  type TaskPriority,
} from "../shared/crm";
import { getDb } from "./db";
import { PRESET_LIST, WORKSPACE_PRESETS } from "./presets";

async function requireDb() {
  const db = await getDb();
  if (!db) {
    throw new Error("Database is not available");
  }
  return db;
}

function addDaysIso(offsetDays: number, now = new Date()): string {
  const target = new Date(now.getTime() + offsetDays * 24 * 60 * 60 * 1000);
  return getTodayIsoDate(target);
}

function daysAgoDate(daysAgo: number, now = new Date()): Date {
  return new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);
}

export async function emitDomainEvent(
  eventType: string,
  entityType: string,
  entityId: number | null,
  summary: string,
  payload: Record<string, unknown>
): Promise<void> {
  const db = await requireDb();
  await db.insert(domainEvents).values({
    eventType,
    entityType,
    entityId,
    summary,
    payload,
  });
}

let seedPromise: Promise<void> | null = null;

export async function ensureWorkspaceSeeded(): Promise<void> {
  const db = await requireDb();
  const existing = await db.select().from(workspaceSettings).limit(1);
  if (existing.length > 0 && existing[0].seedVersion >= 1) {
    return;
  }
  if (!seedPromise) {
    seedPromise = seedPresetData("b2b_sales", false)
      .then(() => undefined)
      .finally(() => {
        seedPromise = null;
      });
  }
  await seedPromise;
}

export async function seedPresetData(
  presetKey: PresetKey,
  resetExisting: boolean
): Promise<WorkspaceSettings> {
  const db = await requireDb();
  const preset = WORKSPACE_PRESETS[presetKey];
  if (!preset) {
    throw new Error(`Unknown preset: ${presetKey}`);
  }

  if (resetExisting) {
    await db.delete(domainEvents);
    await db.delete(savedViews);
    await db.delete(tasks);
    await db.delete(activities);
    await db.delete(dealContacts);
    await db.delete(deals);
    await db.delete(contacts);
    await db.delete(companies);
    await db.delete(customFieldDefinitions);
    await db.delete(pipelineStages);
    await db.delete(pipelines);
    await db.delete(workspaceSettings);
  } else {
    const existing = await db.select().from(workspaceSettings).limit(1);
    if (existing.length > 0 && existing[0].seedVersion >= 1) {
      return existing[0];
    }
  }

  const now = new Date();

  const [wsInsert] = await db
    .insert(workspaceSettings)
    .values({
      name: preset.workspaceName,
      presetKey: preset.key,
      currency: preset.currency,
      staleDealDays: preset.staleDealDays,
      dealLabelSingular: preset.labels.dealSingular,
      dealLabelPlural: preset.labels.dealPlural,
      companyLabelSingular: preset.labels.companySingular,
      companyLabelPlural: preset.labels.companyPlural,
      contactLabelSingular: preset.labels.contactSingular,
      contactLabelPlural: preset.labels.contactPlural,
      seedVersion: 0,
    })
    .$returningId();

  const pipelineIdByKey = new Map<string, number>();
  const stageIdsByPipelineKey = new Map<string, number[]>();

  for (let pIdx = 0; pIdx < preset.pipelines.length; pIdx++) {
    const pDef = preset.pipelines[pIdx];
    const [pRow] = await db
      .insert(pipelines)
      .values({
        name: pDef.name,
        description: pDef.description,
        isDefault: pDef.isDefault,
        position: pIdx,
      })
      .$returningId();

    pipelineIdByKey.set(pDef.key, pRow.id);
    const stageIds: number[] = [];

    for (let sIdx = 0; sIdx < pDef.stages.length; sIdx++) {
      const sDef = pDef.stages[sIdx];
      const [sRow] = await db
        .insert(pipelineStages)
        .values({
          pipelineId: pRow.id,
          name: sDef.name,
          color: sDef.color,
          status: sDef.status,
          probability: sDef.probability,
          position: sIdx,
        })
        .$returningId();
      stageIds.push(sRow.id);
    }

    stageIdsByPipelineKey.set(pDef.key, stageIds);
  }

  for (let fIdx = 0; fIdx < preset.customFields.length; fIdx++) {
    const fDef = preset.customFields[fIdx];
    await db.insert(customFieldDefinitions).values({
      entityType: fDef.entityType,
      fieldKey: fDef.fieldKey,
      label: fDef.label,
      fieldType: fDef.fieldType,
      options: fDef.options,
      required: fDef.required,
      showInTable: fDef.showInTable,
      position: fIdx,
    });
  }

  const companyIdByKey = new Map<string, number>();
  for (const c of preset.companies) {
    const [row] = await db
      .insert(companies)
      .values({
        name: c.name,
        domain: c.domain,
        industry: c.industry,
        size: c.size,
        location: c.location,
        website: c.website,
        notes: c.notes,
        customFields: c.customFields,
      })
      .$returningId();
    companyIdByKey.set(c.key, row.id);
  }

  const contactIdByKey = new Map<string, number>();
  for (const ct of preset.contacts) {
    const [row] = await db
      .insert(contacts)
      .values({
        firstName: ct.firstName,
        lastName: ct.lastName,
        email: ct.email,
        phone: ct.phone,
        title: ct.title,
        companyId: companyIdByKey.get(ct.companyKey) ?? null,
        status: ct.status,
        lastContactedAt: daysAgoDate(ct.daysAgoContacted, now),
        customFields: ct.customFields,
      })
      .$returningId();
    contactIdByKey.set(ct.key, row.id);
  }

  const dealIdByKey = new Map<string, number>();
  for (let dIdx = 0; dIdx < preset.deals.length; dIdx++) {
    const d = preset.deals[dIdx];
    const pipelineId = pipelineIdByKey.get(d.pipelineKey)!;
    const stageIds = stageIdsByPipelineKey.get(d.pipelineKey)!;
    const stageId = stageIds[d.stageIndex] ?? stageIds[0];

    const [row] = await db
      .insert(deals)
      .values({
        title: d.title,
        pipelineId,
        stageId,
        companyId: companyIdByKey.get(d.companyKey) ?? null,
        primaryContactId: contactIdByKey.get(d.primaryContactKey) ?? null,
        value: d.value,
        currency: preset.currency,
        expectedCloseDate: addDaysIso(d.closeDaysOffset, now),
        ownerName: d.ownerName,
        nextStep: d.nextStep,
        nextStepDueDate: addDaysIso(d.nextStepDaysOffset, now),
        lastActivityAt: daysAgoDate(d.daysSinceActivity, now),
        position: dIdx,
        customFields: d.customFields,
      })
      .$returningId();

    dealIdByKey.set(d.key, row.id);

    for (const roleItem of d.roles) {
      const contactId = contactIdByKey.get(roleItem.contactKey);
      if (contactId) {
        await db.insert(dealContacts).values({
          dealId: row.id,
          contactId,
          role: roleItem.role,
        });
      }
    }
  }

  const resolveEntityId = (entityType: EntityType, entityKey: string): number | null => {
    if (entityType === "company") return companyIdByKey.get(entityKey) ?? null;
    if (entityType === "contact") return contactIdByKey.get(entityKey) ?? null;
    return dealIdByKey.get(entityKey) ?? null;
  };

  for (const act of preset.activities) {
    const entityId = resolveEntityId(act.entityType, act.entityKey);
    if (!entityId) continue;
    await db.insert(activities).values({
      entityType: act.entityType,
      entityId,
      type: act.type,
      title: act.title,
      body: act.body,
      authorName: act.authorName,
      occurredAt: daysAgoDate(act.daysAgo, now),
    });
  }

  for (const t of preset.tasks) {
    const entityId = resolveEntityId(t.entityType, t.entityKey);
    await db.insert(tasks).values({
      title: t.title,
      description: t.description,
      dueDate: addDaysIso(t.dueDaysOffset, now),
      priority: t.priority,
      completed: t.completed,
      completedAt: t.completed ? daysAgoDate(1, now) : null,
      entityType: entityId ? t.entityType : null,
      entityId,
      assigneeName: t.assigneeName,
    });
  }

  for (const sv of preset.savedViews) {
    await db.insert(savedViews).values({
      name: sv.name,
      entityType: sv.entityType,
      layout: sv.layout,
      pipelineId: sv.pipelineKey ? (pipelineIdByKey.get(sv.pipelineKey) ?? null) : null,
      filters: sv.filters,
      sortBy: sv.sortBy,
      sortDir: sv.sortDir,
      visibleColumns: sv.visibleColumns,
      pinned: sv.pinned,
    });
  }

  await db.insert(domainEvents).values({
    eventType: "workspace.preset_loaded",
    entityType: "workspace",
    entityId: wsInsert.id,
    summary: `Initialized workspace with ${preset.title} preset`,
    payload: {
      presetKey: preset.key,
      pipelines: preset.pipelines.length,
      customFields: preset.customFields.length,
      deals: preset.deals.length,
    },
  });

  // Mark seed complete only after all seed rows succeed.
  await db
    .update(workspaceSettings)
    .set({ seedVersion: 1 })
    .where(eq(workspaceSettings.id, wsInsert.id));

  const [finalWs] = await db
    .select()
    .from(workspaceSettings)
    .where(eq(workspaceSettings.id, wsInsert.id))
    .limit(1);

  return finalWs;
}

// ---------- Workspace ----------

export async function getWorkspaceConfig() {
  await ensureWorkspaceSeeded();
  const db = await requireDb();
  const [ws] = await db.select().from(workspaceSettings).limit(1);
  return {
    settings: ws,
    presets: PRESET_LIST,
  };
}

export async function updateWorkspaceConfig(input: {
  name?: string;
  currency?: string;
  staleDealDays?: number;
  dealLabelSingular?: string;
  dealLabelPlural?: string;
  companyLabelSingular?: string;
  companyLabelPlural?: string;
  contactLabelSingular?: string;
  contactLabelPlural?: string;
}) {
  await ensureWorkspaceSeeded();
  const db = await requireDb();
  const [existing] = await db.select().from(workspaceSettings).limit(1);
  await db
    .update(workspaceSettings)
    .set(input)
    .where(eq(workspaceSettings.id, existing.id));

  await emitDomainEvent(
    "workspace.updated",
    "workspace",
    existing.id,
    "Updated workspace settings and vocabulary",
    input as Record<string, unknown>
  );

  const [updated] = await db
    .select()
    .from(workspaceSettings)
    .where(eq(workspaceSettings.id, existing.id))
    .limit(1);
  return updated;
}

// ---------- Pipelines & Stages ----------

export async function listPipelinesWithStages(): Promise<
  (Pipeline & { stages: PipelineStage[] })[]
> {
  await ensureWorkspaceSeeded();
  const db = await requireDb();
  const [allPipelines, allStages] = await Promise.all([
    db.select().from(pipelines).orderBy(asc(pipelines.position), asc(pipelines.id)),
    db.select().from(pipelineStages).orderBy(asc(pipelineStages.position), asc(pipelineStages.id)),
  ]);

  const stagesByPipeline = new Map<number, PipelineStage[]>();
  for (const stage of allStages) {
    const arr = stagesByPipeline.get(stage.pipelineId) ?? [];
    arr.push(stage);
    stagesByPipeline.set(stage.pipelineId, arr);
  }

  return allPipelines.map(p => ({
    ...p,
    stages: stagesByPipeline.get(p.id) ?? [],
  }));
}

export async function createPipeline(input: {
  name: string;
  description?: string;
  stages?: { name: string; color: StageColorKey; status: StageStatus; probability: number }[];
}) {
  await ensureWorkspaceSeeded();
  const db = await requireDb();
  const existing = await db.select().from(pipelines);
  const [created] = await db
    .insert(pipelines)
    .values({
      name: input.name.trim(),
      description: input.description?.trim() || null,
      isDefault: existing.length === 0,
      position: existing.length,
    })
    .$returningId();

  const defaultStages =
    input.stages && input.stages.length > 0
      ? input.stages
      : [
          { name: "New", color: "slate" as StageColorKey, status: "open" as StageStatus, probability: 20 },
          { name: "In Progress", color: "blue" as StageColorKey, status: "open" as StageStatus, probability: 50 },
          { name: "Review", color: "amber" as StageColorKey, status: "open" as StageStatus, probability: 80 },
          { name: "Won", color: "emerald" as StageColorKey, status: "won" as StageStatus, probability: 100 },
          { name: "Lost", color: "rose" as StageColorKey, status: "lost" as StageStatus, probability: 0 },
        ];

  for (let i = 0; i < defaultStages.length; i++) {
    await db.insert(pipelineStages).values({
      pipelineId: created.id,
      name: defaultStages[i].name,
      color: defaultStages[i].color,
      status: defaultStages[i].status,
      probability: defaultStages[i].probability,
      position: i,
    });
  }

  await emitDomainEvent(
    "pipeline.created",
    "pipeline",
    created.id,
    `Created pipeline "${input.name.trim()}"`,
    { name: input.name.trim(), stageCount: defaultStages.length }
  );

  const list = await listPipelinesWithStages();
  return list.find(p => p.id === created.id)!;
}

export async function updatePipeline(input: {
  id: number;
  name?: string;
  description?: string | null;
}) {
  const db = await requireDb();
  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.description !== undefined) patch.description = input.description;
  await db.update(pipelines).set(patch).where(eq(pipelines.id, input.id));
  await emitDomainEvent("pipeline.updated", "pipeline", input.id, "Updated pipeline details", patch);
  const list = await listPipelinesWithStages();
  return list.find(p => p.id === input.id) ?? null;
}

export async function deletePipeline(id: number) {
  const db = await requireDb();
  const all = await db.select().from(pipelines);
  if (all.length <= 1) {
    throw new Error("At least one pipeline must remain in the workspace.");
  }
  const existingDeals = await db.select().from(deals).where(eq(deals.pipelineId, id)).limit(1);
  if (existingDeals.length > 0) {
    throw new Error("Move or delete records in this pipeline before deleting it.");
  }
  await db.delete(pipelineStages).where(eq(pipelineStages.pipelineId, id));
  await db.delete(pipelines).where(eq(pipelines.id, id));
  await emitDomainEvent("pipeline.deleted", "pipeline", id, "Deleted empty pipeline", { id });
  return { success: true };
}

export async function createStage(input: {
  pipelineId: number;
  name: string;
  color: StageColorKey;
  status: StageStatus;
  probability: number;
}) {
  const db = await requireDb();
  const existing = await db
    .select()
    .from(pipelineStages)
    .where(eq(pipelineStages.pipelineId, input.pipelineId));

  const [created] = await db
    .insert(pipelineStages)
    .values({
      pipelineId: input.pipelineId,
      name: input.name.trim(),
      color: input.color,
      status: input.status,
      probability: input.probability,
      position: existing.length,
    })
    .$returningId();

  await emitDomainEvent(
    "pipeline.stage_created",
    "stage",
    created.id,
    `Added stage "${input.name.trim()}"`,
    input as Record<string, unknown>
  );

  const [row] = await db
    .select()
    .from(pipelineStages)
    .where(eq(pipelineStages.id, created.id))
    .limit(1);
  return row;
}

export async function updateStage(input: {
  id: number;
  name?: string;
  color?: StageColorKey;
  status?: StageStatus;
  probability?: number;
}) {
  const db = await requireDb();
  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.color !== undefined) patch.color = input.color;
  if (input.status !== undefined) patch.status = input.status;
  if (input.probability !== undefined) patch.probability = input.probability;
  await db.update(pipelineStages).set(patch).where(eq(pipelineStages.id, input.id));
  await emitDomainEvent("pipeline.stage_updated", "stage", input.id, "Updated pipeline stage", patch);
  const [row] = await db
    .select()
    .from(pipelineStages)
    .where(eq(pipelineStages.id, input.id))
    .limit(1);
  return row ?? null;
}

export async function reorderStages(pipelineId: number, orderedIds: number[]) {
  const db = await requireDb();
  for (let i = 0; i < orderedIds.length; i++) {
    await db
      .update(pipelineStages)
      .set({ position: i })
      .where(and(eq(pipelineStages.id, orderedIds[i]), eq(pipelineStages.pipelineId, pipelineId)));
  }
  await emitDomainEvent(
    "pipeline.stages_reordered",
    "pipeline",
    pipelineId,
    "Reordered pipeline stages",
    { orderedIds }
  );
  return { success: true };
}

export async function deleteStage(id: number, fallbackStageId?: number) {
  const db = await requireDb();
  const [target] = await db
    .select()
    .from(pipelineStages)
    .where(eq(pipelineStages.id, id))
    .limit(1);
  if (!target) throw new Error("Stage not found");

  const siblings = await db
    .select()
    .from(pipelineStages)
    .where(eq(pipelineStages.pipelineId, target.pipelineId))
    .orderBy(asc(pipelineStages.position));

  if (siblings.length <= 1) {
    throw new Error("A pipeline must keep at least one stage.");
  }

  const destinationId =
    fallbackStageId ?? siblings.find(s => s.id !== id)?.id;

  if (destinationId) {
    await db.update(deals).set({ stageId: destinationId }).where(eq(deals.stageId, id));
  }

  await db.delete(pipelineStages).where(eq(pipelineStages.id, id));
  await emitDomainEvent(
    "pipeline.stage_deleted",
    "stage",
    id,
    `Deleted stage "${target.name}"`,
    { pipelineId: target.pipelineId, destinationId }
  );
  return { success: true };
}

// ---------- Custom Field Definitions ----------

export async function listCustomFields(entityType?: EntityType): Promise<CustomFieldDefinition[]> {
  await ensureWorkspaceSeeded();
  const db = await requireDb();
  if (entityType) {
    return db
      .select()
      .from(customFieldDefinitions)
      .where(eq(customFieldDefinitions.entityType, entityType))
      .orderBy(asc(customFieldDefinitions.position), asc(customFieldDefinitions.id));
  }
  return db
    .select()
    .from(customFieldDefinitions)
    .orderBy(asc(customFieldDefinitions.entityType), asc(customFieldDefinitions.position), asc(customFieldDefinitions.id));
}

export async function createCustomField(input: {
  entityType: EntityType;
  label: string;
  fieldType: CustomFieldType;
  options?: string[];
  required?: boolean;
  showInTable?: boolean;
}) {
  await ensureWorkspaceSeeded();
  const db = await requireDb();
  const existing = await listCustomFields(input.entityType);
  let baseKey = slugifyFieldKey(input.label);
  if (existing.some(f => f.fieldKey === baseKey)) {
    baseKey = `${baseKey}_${existing.length + 1}`;
  }

  const [created] = await db
    .insert(customFieldDefinitions)
    .values({
      entityType: input.entityType,
      fieldKey: baseKey,
      label: input.label.trim(),
      fieldType: input.fieldType,
      options: input.options ?? [],
      required: input.required ?? false,
      showInTable: input.showInTable ?? true,
      position: existing.length,
    })
    .$returningId();

  await emitDomainEvent(
    "schema.field_created",
    input.entityType,
    created.id,
    `Added ${input.fieldType} field "${input.label.trim()}" to ${input.entityType}`,
    { fieldKey: baseKey, fieldType: input.fieldType, entityType: input.entityType }
  );

  const [row] = await db
    .select()
    .from(customFieldDefinitions)
    .where(eq(customFieldDefinitions.id, created.id))
    .limit(1);
  return row;
}

export async function updateCustomField(input: {
  id: number;
  label?: string;
  options?: string[];
  required?: boolean;
  showInTable?: boolean;
}) {
  const db = await requireDb();
  const patch: Record<string, unknown> = {};
  if (input.label !== undefined) patch.label = input.label.trim();
  if (input.options !== undefined) patch.options = input.options;
  if (input.required !== undefined) patch.required = input.required;
  if (input.showInTable !== undefined) patch.showInTable = input.showInTable;
  await db
    .update(customFieldDefinitions)
    .set(patch)
    .where(eq(customFieldDefinitions.id, input.id));

  await emitDomainEvent("schema.field_updated", "schema", input.id, "Updated custom field", patch);

  const [row] = await db
    .select()
    .from(customFieldDefinitions)
    .where(eq(customFieldDefinitions.id, input.id))
    .limit(1);
  return row ?? null;
}

export async function deleteCustomField(id: number) {
  const db = await requireDb();
  const [existing] = await db
    .select()
    .from(customFieldDefinitions)
    .where(eq(customFieldDefinitions.id, id))
    .limit(1);
  if (!existing) return { success: true };

  await db.delete(customFieldDefinitions).where(eq(customFieldDefinitions.id, id));
  await emitDomainEvent(
    "schema.field_deleted",
    existing.entityType,
    id,
    `Removed custom field "${existing.label}"`,
    { fieldKey: existing.fieldKey, entityType: existing.entityType }
  );
  return { success: true };
}

// ---------- Companies ----------

export async function listCompaniesWithRollups() {
  await ensureWorkspaceSeeded();
  const db = await requireDb();
  const [allCompanies, allContacts, allDeals, allStages] = await Promise.all([
    db.select().from(companies).orderBy(desc(companies.updatedAt)),
    db.select().from(contacts),
    db.select().from(deals),
    db.select().from(pipelineStages),
  ]);

  const stageStatusById = new Map<number, StageStatus>(
    allStages.map(s => [s.id, s.status])
  );

  return allCompanies.map(company => {
    const companyContacts = allContacts.filter(c => c.companyId === company.id);
    const companyDeals = allDeals.filter(d => d.companyId === company.id);
    const openPipelineValue = companyDeals
      .filter(d => (stageStatusById.get(d.stageId) ?? "open") === "open")
      .reduce((sum, d) => sum + d.value, 0);
    const wonValue = companyDeals
      .filter(d => stageStatusById.get(d.stageId) === "won")
      .reduce((sum, d) => sum + d.value, 0);

    return {
      ...company,
      contactCount: companyContacts.length,
      dealCount: companyDeals.length,
      openPipelineValue,
      wonValue,
    };
  });
}

export async function getCompanyDetail(id: number) {
  await ensureWorkspaceSeeded();
  const db = await requireDb();
  const [company] = await db.select().from(companies).where(eq(companies.id, id)).limit(1);
  if (!company) return null;

  const [companyContacts, companyDeals, allStages, companyActivities, companyTasks] =
    await Promise.all([
      db.select().from(contacts).where(eq(contacts.companyId, id)).orderBy(asc(contacts.firstName)),
      db.select().from(deals).where(eq(deals.companyId, id)).orderBy(desc(deals.updatedAt)),
      db.select().from(pipelineStages),
      db
        .select()
        .from(activities)
        .where(and(eq(activities.entityType, "company"), eq(activities.entityId, id)))
        .orderBy(desc(activities.occurredAt)),
      db
        .select()
        .from(tasks)
        .where(and(eq(tasks.entityType, "company"), eq(tasks.entityId, id)))
        .orderBy(asc(tasks.completed), asc(tasks.dueDate)),
    ]);

  const stageById = new Map(allStages.map(s => [s.id, s]));
  const enrichedDeals = companyDeals.map(d => ({
    ...d,
    stage: stageById.get(d.stageId) ?? null,
  }));

  const openPipelineValue = enrichedDeals
    .filter(d => d.stage?.status === "open")
    .reduce((sum, d) => sum + d.value, 0);

  return {
    company,
    contacts: companyContacts,
    deals: enrichedDeals,
    openPipelineValue,
    activities: companyActivities,
    tasks: companyTasks,
  };
}

export async function createCompany(input: {
  name: string;
  domain?: string;
  industry?: string;
  size?: string;
  location?: string;
  website?: string;
  notes?: string;
  customFields?: Record<string, unknown>;
}) {
  await ensureWorkspaceSeeded();
  const db = await requireDb();
  const [created] = await db
    .insert(companies)
    .values({
      name: input.name.trim(),
      domain: input.domain?.trim() || null,
      industry: input.industry?.trim() || null,
      size: input.size?.trim() || null,
      location: input.location?.trim() || null,
      website: input.website?.trim() || null,
      notes: input.notes?.trim() || null,
      customFields: input.customFields ?? {},
    })
    .$returningId();

  await emitDomainEvent(
    "company.created",
    "company",
    created.id,
    `Created company "${input.name.trim()}"`,
    { name: input.name.trim(), industry: input.industry ?? null }
  );

  const [row] = await db.select().from(companies).where(eq(companies.id, created.id)).limit(1);
  return row;
}

export async function updateCompany(input: {
  id: number;
  name?: string;
  domain?: string | null;
  industry?: string | null;
  size?: string | null;
  location?: string | null;
  website?: string | null;
  notes?: string | null;
  customFields?: Record<string, unknown>;
}) {
  const db = await requireDb();
  const { id, ...rest } = input;
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rest)) {
    if (v !== undefined) patch[k] = v;
  }
  await db.update(companies).set(patch).where(eq(companies.id, id));
  await emitDomainEvent("company.updated", "company", id, "Updated company record", patch);
  const [row] = await db.select().from(companies).where(eq(companies.id, id)).limit(1);
  return row ?? null;
}

export async function deleteCompany(id: number) {
  const db = await requireDb();
  await db.update(contacts).set({ companyId: null }).where(eq(contacts.companyId, id));
  await db.update(deals).set({ companyId: null }).where(eq(deals.companyId, id));
  await db
    .delete(activities)
    .where(and(eq(activities.entityType, "company"), eq(activities.entityId, id)));
  await db
    .delete(tasks)
    .where(and(eq(tasks.entityType, "company"), eq(tasks.entityId, id)));
  await db.delete(companies).where(eq(companies.id, id));
  await emitDomainEvent("company.deleted", "company", id, "Deleted company record", { id });
  return { success: true };
}

// ---------- Contacts ----------

export async function listContactsEnriched() {
  await ensureWorkspaceSeeded();
  const db = await requireDb();
  const [allContacts, allCompanies, allDeals, allDealContacts] = await Promise.all([
    db.select().from(contacts).orderBy(desc(contacts.updatedAt)),
    db.select().from(companies),
    db.select().from(deals),
    db.select().from(dealContacts),
  ]);

  const companyById = new Map(allCompanies.map(c => [c.id, c]));
  const dealCountByContact = new Map<number, Set<number>>();

  for (const d of allDeals) {
    if (d.primaryContactId) {
      const set = dealCountByContact.get(d.primaryContactId) ?? new Set<number>();
      set.add(d.id);
      dealCountByContact.set(d.primaryContactId, set);
    }
  }
  for (const dc of allDealContacts) {
    const set = dealCountByContact.get(dc.contactId) ?? new Set<number>();
    set.add(dc.dealId);
    dealCountByContact.set(dc.contactId, set);
  }

  return allContacts.map(c => ({
    ...c,
    fullName: `${c.firstName} ${c.lastName}`.trim(),
    companyName: c.companyId ? (companyById.get(c.companyId)?.name ?? null) : null,
    dealCount: dealCountByContact.get(c.id)?.size ?? 0,
  }));
}

export async function getContactDetail(id: number) {
  await ensureWorkspaceSeeded();
  const db = await requireDb();
  const [contact] = await db.select().from(contacts).where(eq(contacts.id, id)).limit(1);
  if (!contact) return null;

  const [company, primaryDeals, roleLinks, allStages, contactActivities, contactTasks] =
    await Promise.all([
      contact.companyId
        ? db.select().from(companies).where(eq(companies.id, contact.companyId)).limit(1)
        : Promise.resolve([]),
      db.select().from(deals).where(eq(deals.primaryContactId, id)),
      db.select().from(dealContacts).where(eq(dealContacts.contactId, id)),
      db.select().from(pipelineStages),
      db
        .select()
        .from(activities)
        .where(and(eq(activities.entityType, "contact"), eq(activities.entityId, id)))
        .orderBy(desc(activities.occurredAt)),
      db
        .select()
        .from(tasks)
        .where(and(eq(tasks.entityType, "contact"), eq(tasks.entityId, id)))
        .orderBy(asc(tasks.completed), asc(tasks.dueDate)),
    ]);

  const linkedDealIds = Array.from(
    new Set([...primaryDeals.map(d => d.id), ...roleLinks.map(r => r.dealId)])
  );

  const linkedDeals =
    linkedDealIds.length > 0
      ? await db.select().from(deals).where(inArray(deals.id, linkedDealIds))
      : [];

  const stageById = new Map(allStages.map(s => [s.id, s]));
  const roleByDealId = new Map(roleLinks.map(r => [r.dealId, r.role]));

  return {
    contact: {
      ...contact,
      fullName: `${contact.firstName} ${contact.lastName}`.trim(),
    },
    company: company[0] ?? null,
    deals: linkedDeals.map(d => ({
      ...d,
      stage: stageById.get(d.stageId) ?? null,
      role: roleByDealId.get(d.id) ?? "Primary Contact",
    })),
    activities: contactActivities,
    tasks: contactTasks,
  };
}

export async function createContact(input: {
  firstName: string;
  lastName?: string;
  email?: string;
  phone?: string;
  title?: string;
  companyId?: number | null;
  status?: ContactStatus;
  customFields?: Record<string, unknown>;
}) {
  await ensureWorkspaceSeeded();
  const db = await requireDb();
  const [created] = await db
    .insert(contacts)
    .values({
      firstName: input.firstName.trim(),
      lastName: input.lastName?.trim() ?? "",
      email: input.email?.trim() || null,
      phone: input.phone?.trim() || null,
      title: input.title?.trim() || null,
      companyId: input.companyId ?? null,
      status: input.status ?? "active",
      lastContactedAt: new Date(),
      customFields: input.customFields ?? {},
    })
    .$returningId();

  const fullName = `${input.firstName.trim()} ${input.lastName?.trim() ?? ""}`.trim();
  await emitDomainEvent(
    "contact.created",
    "contact",
    created.id,
    `Created contact "${fullName}"`,
    { fullName, email: input.email ?? null }
  );

  const [row] = await db.select().from(contacts).where(eq(contacts.id, created.id)).limit(1);
  return row;
}

export async function updateContact(input: {
  id: number;
  firstName?: string;
  lastName?: string;
  email?: string | null;
  phone?: string | null;
  title?: string | null;
  companyId?: number | null;
  status?: ContactStatus;
  customFields?: Record<string, unknown>;
}) {
  const db = await requireDb();
  const { id, ...rest } = input;
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rest)) {
    if (v !== undefined) patch[k] = v;
  }
  await db.update(contacts).set(patch).where(eq(contacts.id, id));
  await emitDomainEvent("contact.updated", "contact", id, "Updated contact record", patch);
  const [row] = await db.select().from(contacts).where(eq(contacts.id, id)).limit(1);
  return row ?? null;
}

export async function deleteContact(id: number) {
  const db = await requireDb();
  await db.update(deals).set({ primaryContactId: null }).where(eq(deals.primaryContactId, id));
  await db.delete(dealContacts).where(eq(dealContacts.contactId, id));
  await db
    .delete(activities)
    .where(and(eq(activities.entityType, "contact"), eq(activities.entityId, id)));
  await db
    .delete(tasks)
    .where(and(eq(tasks.entityType, "contact"), eq(tasks.entityId, id)));
  await db.delete(contacts).where(eq(contacts.id, id));
  await emitDomainEvent("contact.deleted", "contact", id, "Deleted contact record", { id });
  return { success: true };
}

// ---------- Deals ----------

export async function listDealsEnriched(pipelineId?: number) {
  await ensureWorkspaceSeeded();
  const db = await requireDb();
  const [wsRows, allDeals, allStages, allCompanies, allContacts, allRoles] = await Promise.all([
    db.select().from(workspaceSettings).limit(1),
    pipelineId
      ? db
          .select()
          .from(deals)
          .where(eq(deals.pipelineId, pipelineId))
          .orderBy(asc(deals.position), desc(deals.updatedAt))
      : db.select().from(deals).orderBy(asc(deals.position), desc(deals.updatedAt)),
    db.select().from(pipelineStages),
    db.select().from(companies),
    db.select().from(contacts),
    db.select().from(dealContacts),
  ]);

  const staleThreshold = wsRows[0]?.staleDealDays ?? 14;
  const stageById = new Map(allStages.map(s => [s.id, s]));
  const companyById = new Map(allCompanies.map(c => [c.id, c]));
  const contactById = new Map(allContacts.map(c => [c.id, c]));

  const rolesByDeal = new Map<
    number,
    { id: number; contactId: number; name: string; role: string }[]
  >();
  for (const r of allRoles) {
    const ct = contactById.get(r.contactId);
    if (!ct) continue;
    const arr = rolesByDeal.get(r.dealId) ?? [];
    arr.push({
      id: r.id,
      contactId: r.contactId,
      name: `${ct.firstName} ${ct.lastName}`.trim(),
      role: r.role,
    });
    rolesByDeal.set(r.dealId, arr);
  }

  return allDeals.map(deal => {
    const stage = stageById.get(deal.stageId) ?? null;
    const company = deal.companyId ? (companyById.get(deal.companyId) ?? null) : null;
    const primaryContact = deal.primaryContactId
      ? (contactById.get(deal.primaryContactId) ?? null)
      : null;
    const stageStatus: StageStatus = stage?.status ?? "open";
    const probability = stage?.probability ?? 0;

    return {
      ...deal,
      stageName: stage?.name ?? "Unknown",
      stageColor: (stage?.color ?? "slate") as StageColorKey,
      stageStatus,
      probability,
      weightedValue: computeWeightedValue(deal.value, probability),
      companyName: company?.name ?? null,
      primaryContactName: primaryContact
        ? `${primaryContact.firstName} ${primaryContact.lastName}`.trim()
        : null,
      roles: rolesByDeal.get(deal.id) ?? [],
      daysSinceActivity: computeDaysSince(deal.lastActivityAt),
      isStale: isDealStale(deal.lastActivityAt, stageStatus, staleThreshold),
    };
  });
}

export async function getDealDetail(id: number) {
  await ensureWorkspaceSeeded();
  const db = await requireDb();
  const [deal] = await db.select().from(deals).where(eq(deals.id, id)).limit(1);
  if (!deal) return null;

  const [
    wsRows,
    stages,
    pipelineRow,
    companyRow,
    primaryContactRow,
    roleRows,
    allContacts,
    dealActivities,
    dealTasks,
  ] = await Promise.all([
    db.select().from(workspaceSettings).limit(1),
    db
      .select()
      .from(pipelineStages)
      .where(eq(pipelineStages.pipelineId, deal.pipelineId))
      .orderBy(asc(pipelineStages.position)),
    db.select().from(pipelines).where(eq(pipelines.id, deal.pipelineId)).limit(1),
    deal.companyId
      ? db.select().from(companies).where(eq(companies.id, deal.companyId)).limit(1)
      : Promise.resolve([]),
    deal.primaryContactId
      ? db.select().from(contacts).where(eq(contacts.id, deal.primaryContactId)).limit(1)
      : Promise.resolve([]),
    db.select().from(dealContacts).where(eq(dealContacts.dealId, id)),
    db.select().from(contacts),
    db
      .select()
      .from(activities)
      .where(and(eq(activities.entityType, "deal"), eq(activities.entityId, id)))
      .orderBy(desc(activities.occurredAt)),
    db
      .select()
      .from(tasks)
      .where(and(eq(tasks.entityType, "deal"), eq(tasks.entityId, id)))
      .orderBy(asc(tasks.completed), asc(tasks.dueDate)),
  ]);

  const contactById = new Map(allContacts.map(c => [c.id, c]));
  const currentStage = stages.find(s => s.id === deal.stageId) ?? null;
  const staleThreshold = wsRows[0]?.staleDealDays ?? 14;
  const stageStatus: StageStatus = currentStage?.status ?? "open";

  return {
    deal: {
      ...deal,
      weightedValue: computeWeightedValue(deal.value, currentStage?.probability ?? 0),
      daysSinceActivity: computeDaysSince(deal.lastActivityAt),
      isStale: isDealStale(deal.lastActivityAt, stageStatus, staleThreshold),
    },
    pipeline: pipelineRow[0] ?? null,
    stages,
    currentStage,
    company: companyRow[0] ?? null,
    primaryContact: primaryContactRow[0]
      ? {
          ...primaryContactRow[0],
          fullName: `${primaryContactRow[0].firstName} ${primaryContactRow[0].lastName}`.trim(),
        }
      : null,
    roles: roleRows
      .map(r => {
        const ct = contactById.get(r.contactId);
        if (!ct) return null;
        return {
          id: r.id,
          contactId: r.contactId,
          role: r.role,
          fullName: `${ct.firstName} ${ct.lastName}`.trim(),
          title: ct.title,
          email: ct.email,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null),
    activities: dealActivities,
    tasks: dealTasks,
  };
}

export async function createDeal(input: {
  title: string;
  pipelineId: number;
  stageId: number;
  companyId?: number | null;
  primaryContactId?: number | null;
  value?: number;
  currency?: string;
  expectedCloseDate?: string | null;
  ownerName?: string;
  nextStep?: string | null;
  nextStepDueDate?: string | null;
  customFields?: Record<string, unknown>;
}) {
  await ensureWorkspaceSeeded();
  const db = await requireDb();
  const [ws] = await db.select().from(workspaceSettings).limit(1);

  const [created] = await db
    .insert(deals)
    .values({
      title: input.title.trim(),
      pipelineId: input.pipelineId,
      stageId: input.stageId,
      companyId: input.companyId ?? null,
      primaryContactId: input.primaryContactId ?? null,
      value: input.value ?? 0,
      currency: input.currency ?? ws?.currency ?? "USD",
      expectedCloseDate: input.expectedCloseDate || null,
      ownerName: input.ownerName?.trim() || "Workspace Owner",
      nextStep: input.nextStep?.trim() || null,
      nextStepDueDate: input.nextStepDueDate || null,
      lastActivityAt: new Date(),
      customFields: input.customFields ?? {},
    })
    .$returningId();

  if (input.primaryContactId) {
    await db.insert(dealContacts).values({
      dealId: created.id,
      contactId: input.primaryContactId,
      role: "Primary Contact",
    });
  }

  await db.insert(activities).values({
    entityType: "deal",
    entityId: created.id,
    type: "system",
    title: "Record created",
    body: `Added "${input.title.trim()}" to the pipeline.`,
    authorName: input.ownerName?.trim() || "Workspace Owner",
  });

  await emitDomainEvent(
    "deal.created",
    "deal",
    created.id,
    `Created "${input.title.trim()}"`,
    { pipelineId: input.pipelineId, stageId: input.stageId, value: input.value ?? 0 }
  );

  const [row] = await db.select().from(deals).where(eq(deals.id, created.id)).limit(1);
  return row;
}

export async function updateDeal(input: {
  id: number;
  title?: string;
  pipelineId?: number;
  stageId?: number;
  companyId?: number | null;
  primaryContactId?: number | null;
  value?: number;
  expectedCloseDate?: string | null;
  ownerName?: string;
  nextStep?: string | null;
  nextStepDueDate?: string | null;
  customFields?: Record<string, unknown>;
}) {
  const db = await requireDb();
  const [existing] = await db.select().from(deals).where(eq(deals.id, input.id)).limit(1);
  if (!existing) return null;

  const { id, ...rest } = input;
  const patch: Record<string, unknown> = { lastActivityAt: new Date() };
  for (const [k, v] of Object.entries(rest)) {
    if (v !== undefined) patch[k] = v;
  }

  await db.update(deals).set(patch).where(eq(deals.id, id));

  if (input.stageId && input.stageId !== existing.stageId) {
    const stageRows = await db
      .select()
      .from(pipelineStages)
      .where(inArray(pipelineStages.id, [existing.stageId, input.stageId]));
    const fromStage = stageRows.find(s => s.id === existing.stageId);
    const toStage = stageRows.find(s => s.id === input.stageId);

    await db.insert(activities).values({
      entityType: "deal",
      entityId: id,
      type: "stage_change",
      title: `Moved to ${toStage?.name ?? "new stage"}`,
      body: `Stage changed from ${fromStage?.name ?? "previous"} to ${toStage?.name ?? "next"}.`,
      authorName: existing.ownerName,
      metadata: { fromStageId: existing.stageId, toStageId: input.stageId },
    });

    await emitDomainEvent(
      "deal.stage_changed",
      "deal",
      id,
      `Moved "${existing.title}" from ${fromStage?.name ?? "?"} to ${toStage?.name ?? "?"}`,
      {
        fromStageId: existing.stageId,
        fromStageName: fromStage?.name ?? null,
        toStageId: input.stageId,
        toStageName: toStage?.name ?? null,
        value: input.value ?? existing.value,
      }
    );
  } else {
    await emitDomainEvent("deal.updated", "deal", id, `Updated "${existing.title}"`, patch);
  }

  const [updated] = await db.select().from(deals).where(eq(deals.id, id)).limit(1);
  return updated ?? null;
}

export async function moveDealStage(dealId: number, stageId: number) {
  return updateDeal({ id: dealId, stageId });
}

export async function deleteDeal(id: number) {
  const db = await requireDb();
  await db.delete(dealContacts).where(eq(dealContacts.dealId, id));
  await db
    .delete(activities)
    .where(and(eq(activities.entityType, "deal"), eq(activities.entityId, id)));
  await db.delete(tasks).where(and(eq(tasks.entityType, "deal"), eq(tasks.entityId, id)));
  await db.delete(deals).where(eq(deals.id, id));
  await emitDomainEvent("deal.deleted", "deal", id, "Deleted pipeline record", { id });
  return { success: true };
}

export async function addDealContactRole(dealId: number, contactId: number, role: string) {
  const db = await requireDb();
  const existing = await db
    .select()
    .from(dealContacts)
    .where(and(eq(dealContacts.dealId, dealId), eq(dealContacts.contactId, contactId)))
    .limit(1);

  if (existing.length > 0) {
    await db
      .update(dealContacts)
      .set({ role: role.trim() || "Stakeholder" })
      .where(eq(dealContacts.id, existing[0].id));
  } else {
    await db.insert(dealContacts).values({
      dealId,
      contactId,
      role: role.trim() || "Stakeholder",
    });
  }

  await db.update(deals).set({ lastActivityAt: new Date() }).where(eq(deals.id, dealId));
  await emitDomainEvent(
    "deal.stakeholder_linked",
    "deal",
    dealId,
    `Linked contact as ${role.trim() || "Stakeholder"}`,
    { dealId, contactId, role }
  );
  return { success: true };
}

export async function removeDealContactRole(id: number) {
  const db = await requireDb();
  await db.delete(dealContacts).where(eq(dealContacts.id, id));
  return { success: true };
}

// ---------- Activities ----------

export async function listActivities(entityType?: EntityType, entityId?: number, limit = 40) {
  await ensureWorkspaceSeeded();
  const db = await requireDb();
  if (entityType && entityId) {
    return db
      .select()
      .from(activities)
      .where(and(eq(activities.entityType, entityType), eq(activities.entityId, entityId)))
      .orderBy(desc(activities.occurredAt))
      .limit(limit);
  }
  return db.select().from(activities).orderBy(desc(activities.occurredAt)).limit(limit);
}

export async function createActivity(input: {
  entityType: EntityType;
  entityId: number;
  type: ActivityType;
  title: string;
  body?: string;
  authorName?: string;
}) {
  const db = await requireDb();
  const now = new Date();
  const [created] = await db
    .insert(activities)
    .values({
      entityType: input.entityType,
      entityId: input.entityId,
      type: input.type,
      title: input.title.trim(),
      body: input.body?.trim() || null,
      authorName: input.authorName?.trim() || "Workspace Owner",
      occurredAt: now,
    })
    .$returningId();

  if (input.entityType === "deal") {
    await db.update(deals).set({ lastActivityAt: now }).where(eq(deals.id, input.entityId));
  } else if (input.entityType === "contact") {
    await db.update(contacts).set({ lastContactedAt: now }).where(eq(contacts.id, input.entityId));
  }

  await emitDomainEvent(
    "activity.logged",
    input.entityType,
    input.entityId,
    `Logged ${input.type}: "${input.title.trim()}"`,
    { type: input.type, entityType: input.entityType, entityId: input.entityId }
  );

  const [row] = await db.select().from(activities).where(eq(activities.id, created.id)).limit(1);
  return row;
}

export async function deleteActivity(id: number) {
  const db = await requireDb();
  await db.delete(activities).where(eq(activities.id, id));
  return { success: true };
}

// ---------- Tasks ----------

export async function listTasksEnriched() {
  await ensureWorkspaceSeeded();
  const db = await requireDb();
  const [allTasks, allDeals, allContacts, allCompanies] = await Promise.all([
    db.select().from(tasks).orderBy(asc(tasks.completed), asc(tasks.dueDate), desc(tasks.createdAt)),
    db.select().from(deals),
    db.select().from(contacts),
    db.select().from(companies),
  ]);

  const dealById = new Map(allDeals.map(d => [d.id, d.title]));
  const contactById = new Map(
    allContacts.map(c => [c.id, `${c.firstName} ${c.lastName}`.trim()])
  );
  const companyById = new Map(allCompanies.map(c => [c.id, c.name]));

  return allTasks.map(task => {
    let entityLabel: string | null = null;
    if (task.entityType === "deal" && task.entityId) {
      entityLabel = dealById.get(task.entityId) ?? null;
    } else if (task.entityType === "contact" && task.entityId) {
      entityLabel = contactById.get(task.entityId) ?? null;
    } else if (task.entityType === "company" && task.entityId) {
      entityLabel = companyById.get(task.entityId) ?? null;
    }
    return {
      ...task,
      entityLabel,
    };
  });
}

export async function createTask(input: {
  title: string;
  description?: string;
  dueDate?: string | null;
  priority?: TaskPriority;
  entityType?: EntityType | null;
  entityId?: number | null;
  assigneeName?: string;
}) {
  const db = await requireDb();
  const [created] = await db
    .insert(tasks)
    .values({
      title: input.title.trim(),
      description: input.description?.trim() || null,
      dueDate: input.dueDate || null,
      priority: input.priority ?? "medium",
      completed: false,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      assigneeName: input.assigneeName?.trim() || "Workspace Owner",
    })
    .$returningId();

  if (input.entityType === "deal" && input.entityId) {
    await db
      .update(deals)
      .set({
        nextStep: input.title.trim(),
        nextStepDueDate: input.dueDate || null,
      })
      .where(eq(deals.id, input.entityId));
  }

  await emitDomainEvent(
    "task.created",
    input.entityType ?? "task",
    input.entityId ?? created.id,
    `Created task "${input.title.trim()}"`,
    { dueDate: input.dueDate ?? null, priority: input.priority ?? "medium" }
  );

  const [row] = await db.select().from(tasks).where(eq(tasks.id, created.id)).limit(1);
  return row;
}

export async function toggleTaskComplete(id: number, completed: boolean) {
  const db = await requireDb();
  await db
    .update(tasks)
    .set({
      completed,
      completedAt: completed ? new Date() : null,
    })
    .where(eq(tasks.id, id));

  const [row] = await db.select().from(tasks).where(eq(tasks.id, id)).limit(1);
  if (row) {
    await emitDomainEvent(
      completed ? "task.completed" : "task.reopened",
      row.entityType ?? "task",
      row.entityId ?? row.id,
      `${completed ? "Completed" : "Reopened"} task "${row.title}"`,
      { taskId: row.id }
    );
  }
  return row ?? null;
}

export async function deleteTask(id: number) {
  const db = await requireDb();
  await db.delete(tasks).where(eq(tasks.id, id));
  return { success: true };
}

// ---------- Saved Views ----------

export async function listSavedViews(entityType?: EntityType): Promise<SavedView[]> {
  await ensureWorkspaceSeeded();
  const db = await requireDb();
  if (entityType) {
    return db
      .select()
      .from(savedViews)
      .where(eq(savedViews.entityType, entityType))
      .orderBy(desc(savedViews.pinned), asc(savedViews.id));
  }
  return db
    .select()
    .from(savedViews)
    .orderBy(desc(savedViews.pinned), asc(savedViews.id));
}

export async function createSavedView(input: {
  name: string;
  entityType: EntityType;
  layout: "board" | "table";
  pipelineId?: number | null;
  filters: Record<string, unknown>;
  sortBy: string;
  sortDir: "asc" | "desc";
  visibleColumns: string[];
  pinned?: boolean;
}) {
  const db = await requireDb();
  const [created] = await db
    .insert(savedViews)
    .values({
      name: input.name.trim(),
      entityType: input.entityType,
      layout: input.layout,
      pipelineId: input.pipelineId ?? null,
      filters: input.filters,
      sortBy: input.sortBy,
      sortDir: input.sortDir,
      visibleColumns: input.visibleColumns,
      pinned: input.pinned ?? true,
    })
    .$returningId();

  await emitDomainEvent(
    "view.saved",
    input.entityType,
    created.id,
    `Saved view "${input.name.trim()}"`,
    { entityType: input.entityType, layout: input.layout }
  );

  const [row] = await db.select().from(savedViews).where(eq(savedViews.id, created.id)).limit(1);
  return row;
}

export async function deleteSavedView(id: number) {
  const db = await requireDb();
  await db.delete(savedViews).where(eq(savedViews.id, id));
  return { success: true };
}

// ---------- Overview Dashboard ----------

export async function getOverviewSummary() {
  await ensureWorkspaceSeeded();
  const [wsData, allPipelines, allDeals, allTasks, recentActivities, allContacts, allCompanies] =
    await Promise.all([
      getWorkspaceConfig(),
      listPipelinesWithStages(),
      listDealsEnriched(),
      listTasksEnriched(),
      listActivities(undefined, undefined, 12),
      listContactsEnriched(),
      listCompaniesWithRollups(),
    ]);

  const openDeals = allDeals.filter(d => d.stageStatus === "open");
  const wonDeals = allDeals.filter(d => d.stageStatus === "won");
  const lostDeals = allDeals.filter(d => d.stageStatus === "lost");
  const staleDeals = openDeals.filter(d => d.isStale);

  const openPipelineValue = openDeals.reduce((sum, d) => sum + d.value, 0);
  const weightedForecast = openDeals.reduce((sum, d) => sum + d.weightedValue, 0);
  const wonValue = wonDeals.reduce((sum, d) => sum + d.value, 0);
  const closedCount = wonDeals.length + lostDeals.length;
  const winRate = closedCount > 0 ? Math.round((wonDeals.length / closedCount) * 100) : 0;

  const todayIso = getTodayIsoDate();
  const actionTasks = allTasks.filter(t => !t.completed && (!t.dueDate || t.dueDate <= todayIso));
  const overdueTaskCount = allTasks.filter(t => !t.completed && t.dueDate && t.dueDate < todayIso).length;

  const defaultPipeline = allPipelines.find(p => p.isDefault) ?? allPipelines[0];
  const stageBreakdown = defaultPipeline
    ? defaultPipeline.stages.map(stage => {
        const stageDeals = allDeals.filter(d => d.stageId === stage.id);
        return {
          id: stage.id,
          name: stage.name,
          color: stage.color as StageColorKey,
          status: stage.status,
          count: stageDeals.length,
          totalValue: stageDeals.reduce((s, d) => s + d.value, 0),
        };
      })
    : [];

  const dealTitleById = new Map(allDeals.map(d => [d.id, d.title]));
  const contactNameById = new Map(allContacts.map(c => [c.id, c.fullName]));
  const companyNameById = new Map(allCompanies.map(c => [c.id, c.name]));

  const enrichedActivities = recentActivities.map(act => {
    let entityLabel = "Record";
    if (act.entityType === "deal") entityLabel = dealTitleById.get(act.entityId) ?? "Deal";
    else if (act.entityType === "contact")
      entityLabel = contactNameById.get(act.entityId) ?? "Contact";
    else if (act.entityType === "company")
      entityLabel = companyNameById.get(act.entityId) ?? "Company";

    return {
      ...act,
      entityLabel,
    };
  });

  return {
    settings: wsData.settings,
    metrics: {
      openPipelineValue,
      weightedForecast,
      wonValue,
      winRate,
      openDealCount: openDeals.length,
      wonDealCount: wonDeals.length,
      staleDealCount: staleDeals.length,
      overdueTaskCount,
      contactCount: allContacts.length,
      companyCount: allCompanies.length,
    },
    defaultPipelineName: defaultPipeline?.name ?? "Pipeline",
    stageBreakdown,
    staleDeals: staleDeals.slice(0, 6),
    actionTasks: actionTasks.slice(0, 8),
    recentActivities: enrichedActivities,
  };
}

// ---------- Global Search ----------

export async function globalSearch(query: string) {
  await ensureWorkspaceSeeded();
  const q = query.trim().toLowerCase();
  const [allDeals, allContacts, allCompanies, allViews] = await Promise.all([
    listDealsEnriched(),
    listContactsEnriched(),
    listCompaniesWithRollups(),
    listSavedViews(),
  ]);

  if (!q) {
    return {
      deals: allDeals.slice(0, 4),
      contacts: allContacts.slice(0, 4),
      companies: allCompanies.slice(0, 4),
      savedViews: allViews.slice(0, 4),
    };
  }

  return {
    deals: allDeals
      .filter(
        d =>
          d.title.toLowerCase().includes(q) ||
          (d.companyName?.toLowerCase().includes(q) ?? false) ||
          d.stageName.toLowerCase().includes(q)
      )
      .slice(0, 6),
    contacts: allContacts
      .filter(
        c =>
          c.fullName.toLowerCase().includes(q) ||
          (c.email?.toLowerCase().includes(q) ?? false) ||
          (c.companyName?.toLowerCase().includes(q) ?? false) ||
          (c.title?.toLowerCase().includes(q) ?? false)
      )
      .slice(0, 6),
    companies: allCompanies
      .filter(
        co =>
          co.name.toLowerCase().includes(q) ||
          (co.industry?.toLowerCase().includes(q) ?? false) ||
          (co.domain?.toLowerCase().includes(q) ?? false)
      )
      .slice(0, 6),
    savedViews: allViews.filter(v => v.name.toLowerCase().includes(q)).slice(0, 4),
  };
}

// ---------- CSV Bulk Import & Domain Event Log ----------

export async function importCsvRecords(input: {
  entityType: EntityType;
  rows: Record<string, string>[];
  mapping: Record<string, string>; // csvHeader -> core field name OR "cf:<fieldKey>"
  pipelineId?: number;
  stageId?: number;
}) {
  await ensureWorkspaceSeeded();
  const db = await requireDb();
  const fieldDefs = await listCustomFields(input.entityType);
  const fieldDefByKey = new Map(fieldDefs.map(f => [f.fieldKey, f]));
  const [ws] = await db.select().from(workspaceSettings).limit(1);

  let imported = 0;
  let skipped = 0;

  let defaultPipelineId = input.pipelineId;
  let defaultStageId = input.stageId;
  if (input.entityType === "deal" && (!defaultPipelineId || !defaultStageId)) {
    const pipes = await listPipelinesWithStages();
    const targetPipe = pipes.find(p => p.id === defaultPipelineId) ?? pipes[0];
    defaultPipelineId = targetPipe?.id;
    defaultStageId = targetPipe?.stages[0]?.id;
  }

  for (const row of input.rows) {
    const core: Record<string, string> = {};
    const custom: Record<string, unknown> = {};

    for (const [csvHeader, targetField] of Object.entries(input.mapping)) {
      if (!targetField || targetField === "__ignore__") continue;
      const rawVal = row[csvHeader] ?? "";
      if (targetField.startsWith("cf:")) {
        const key = targetField.slice(3);
        const def = fieldDefByKey.get(key);
        if (def) {
          custom[key] = coerceCustomFieldValue(rawVal, def.fieldType);
        }
      } else {
        core[targetField] = rawVal.trim();
      }
    }

    if (input.entityType === "contact") {
      const firstName = core.firstName || core.fullName?.split(" ")[0] || "";
      const lastName =
        core.lastName ||
        (core.fullName ? core.fullName.split(" ").slice(1).join(" ") : "");
      if (!firstName) {
        skipped++;
        continue;
      }
      await db.insert(contacts).values({
        firstName,
        lastName,
        email: core.email || null,
        phone: core.phone || null,
        title: core.title || null,
        status: (["lead", "active", "customer", "archived"].includes(core.status)
          ? core.status
          : "lead") as ContactStatus,
        lastContactedAt: new Date(),
        customFields: custom,
      });
      imported++;
    } else if (input.entityType === "company") {
      if (!core.name) {
        skipped++;
        continue;
      }
      await db.insert(companies).values({
        name: core.name,
        domain: core.domain || null,
        industry: core.industry || null,
        size: core.size || null,
        location: core.location || null,
        website: core.website || null,
        notes: core.notes || null,
        customFields: custom,
      });
      imported++;
    } else if (input.entityType === "deal") {
      if (!core.title || !defaultPipelineId || !defaultStageId) {
        skipped++;
        continue;
      }
      const parsedValue = Number((core.value || "0").replace(/[$,\s]/g, ""));
      await db.insert(deals).values({
        title: core.title,
        pipelineId: defaultPipelineId,
        stageId: defaultStageId,
        value: Number.isFinite(parsedValue) ? Math.round(parsedValue) : 0,
        currency: ws?.currency ?? "USD",
        expectedCloseDate: core.expectedCloseDate || null,
        ownerName: core.ownerName || "Workspace Owner",
        nextStep: core.nextStep || null,
        lastActivityAt: new Date(),
        customFields: custom,
      });
      imported++;
    }
  }

  await emitDomainEvent(
    "data.csv_imported",
    input.entityType,
    null,
    `Imported ${imported} ${input.entityType} record(s) from CSV`,
    { entityType: input.entityType, imported, skipped }
  );

  return { imported, skipped };
}

export async function listDomainEvents(limit = 50): Promise<DomainEvent[]> {
  await ensureWorkspaceSeeded();
  const db = await requireDb();
  return db.select().from(domainEvents).orderBy(desc(domainEvents.createdAt)).limit(limit);
}
