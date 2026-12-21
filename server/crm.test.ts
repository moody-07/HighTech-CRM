import { describe, expect, it } from "vitest";
import {
  classifyTaskBucket,
  coerceCustomFieldValue,
  computeWeightedValue,
  isDealStale,
  parseCsv,
  serializeCsv,
  slugifyFieldKey,
} from "../shared/crm";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { workspaceAccessFor } from "./workspaceAccess";

function createTestCaller(role: "guest" | "user" | "admin" = "admin") {
  const user: TrpcContext["user"] =
    role === "guest"
      ? null
      : {
          id: role === "admin" ? 1 : 2,
          openId: role === "admin" ? "owner-open-id" : "visitor-open-id",
          name: role === "admin" ? "Workspace Owner" : "Visitor",
          email: role === "admin" ? "owner@example.com" : "visitor@example.com",
          loginMethod: "manus",
          teamRole: null,
          role,
          createdAt: new Date(),
          updatedAt: new Date(),
          lastSignedIn: new Date(),
        };
  const ctx: TrpcContext = {
    user,
    workspaceAccess: workspaceAccessFor(user, null),
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: () => {} } as unknown as TrpcContext["res"],
  };
  return appRouter.createCaller(ctx);
}

describe("Shared CRM domain helpers", () => {
  it("computes weighted values and clamps invalid probabilities", () => {
    expect(computeWeightedValue(100000, 60)).toBe(60000);
    expect(computeWeightedValue(50000, 0)).toBe(0);
    expect(computeWeightedValue(50000, 140)).toBe(50000);
    expect(computeWeightedValue(50000, -10)).toBe(0);
  });

  it("flags stale deals only when open and past inactivity threshold", () => {
    const now = new Date("2026-12-20T00:00:00Z");
    const twentyDaysAgo = new Date("2026-11-30T00:00:00Z");
    const fiveDaysAgo = new Date("2026-12-15T00:00:00Z");

    expect(isDealStale(twentyDaysAgo, "open", 14, now)).toBe(true);
    expect(isDealStale(fiveDaysAgo, "open", 14, now)).toBe(false);
    expect(isDealStale(twentyDaysAgo, "won", 14, now)).toBe(false);
    expect(isDealStale(twentyDaysAgo, "lost", 14, now)).toBe(false);
  });

  it("classifies tasks into overdue, today, upcoming, and completed buckets", () => {
    expect(classifyTaskBucket("2026-12-15", false, "2026-12-16")).toBe("overdue");
    expect(classifyTaskBucket("2026-12-16", false, "2026-12-16")).toBe("today");
    expect(classifyTaskBucket("2026-12-22", false, "2026-12-16")).toBe("upcoming");
    expect(classifyTaskBucket("2026-12-10", true, "2026-12-16")).toBe("completed");
  });

  it("coerces custom field values across types", () => {
    expect(coerceCustomFieldValue("$42,500", "currency")).toBe(42500);
    expect(coerceCustomFieldValue("yes", "checkbox")).toBe(true);
    expect(coerceCustomFieldValue("Alpha; Beta, Gamma", "multiselect")).toEqual([
      "Alpha",
      "Beta",
      "Gamma",
    ]);
    expect(slugifyFieldKey("Contract Term (Years)")).toBe("contract_term_years");
  });

  it("round-trips CSV serialization and parsing including quoted commas", () => {
    const headers = ["Name", "Notes", "Value"];
    const rows = [
      { Name: "Northbridge, Inc.", Notes: 'Asked for "annual" billing', Value: 54000 },
      { Name: "Vellum Bio", Notes: "Pilot ready", Value: 38500 },
    ];
    const csv = serializeCsv(headers, rows);
    const parsed = parseCsv(csv);
    expect(parsed.headers).toEqual(headers);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0].Name).toBe("Northbridge, Inc.");
    expect(parsed.rows[0].Notes).toBe('Asked for "annual" billing');
  });
});

describe("Slate CRM full-stack workflows", () => {
  it("rejects anonymous and uninvited reads and preserves protected mutation checks", async () => {
    const guest = createTestCaller("guest");
    const visitor = createTestCaller("user");

    await expect(guest.companies.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(visitor.companies.list()).rejects.toMatchObject({ code: "FORBIDDEN" });

    await expect(
      guest.companies.create({ name: "Unauthorized Corp" })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(
      guest.workspace.applyPreset({ presetKey: "agency" })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(
      guest.data.importCsv({
        entityType: "contact",
        rows: [{ Name: "Spam" }],
        mapping: { Name: "fullName" },
      })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });

    await expect(
      visitor.companies.create({ name: "Non-Owner Corp" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      visitor.workspace.applyPreset({ presetKey: "agency" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("seeds workspace idempotently, supports custom fields, stage moves with timeline/events, and CSV import", async () => {
    const caller = createTestCaller("admin");

    // 1. Seeded workspace returns B2B Sales default with pipelines & stages
    const ws = await caller.workspace.get();
    expect(ws.settings.name).toBe("Slate");
    expect(ws.settings.seedVersion).toBe(1);

    const pipes = await caller.pipelines.list();
    expect(pipes.length).toBeGreaterThanOrEqual(2);
    const defaultPipe = pipes[0];
    expect(defaultPipe.stages.length).toBeGreaterThanOrEqual(4);

    // 2. Add a custom field to deals dynamically
    const field = await caller.customFields.create({
      entityType: "deal",
      label: "Deployment Region",
      fieldType: "select",
      options: ["US-East", "EU-West", "APAC"],
      showInTable: true,
    });
    expect(field.fieldKey).toMatch(/^deployment_region(?:_\d+)?$/);

    // 3. Create a company, contact, and deal with custom field value
    const company = await caller.companies.create({
      name: "Meridian Freight Co",
      industry: "Logistics",
    });
    const contact = await caller.contacts.create({
      firstName: "Amina",
      lastName: "Yusuf",
      email: "amina@meridianfreight.example",
      companyId: company.id,
    });
    const deal = await caller.deals.create({
      title: "Meridian Freight - Regional Rollout",
      pipelineId: defaultPipe.id,
      stageId: defaultPipe.stages[0].id,
      companyId: company.id,
      primaryContactId: contact.id,
      value: 80000,
      customFields: { [field.fieldKey]: "EU-West" },
    });

    // 4. Verify company pipeline rollup reflects the new deal
    const companiesList = await caller.companies.list();
    const meridianRollup = companiesList.find(c => c.id === company.id);
    expect(meridianRollup?.openPipelineValue).toBe(80000);
    expect(meridianRollup?.contactCount).toBe(1);

    // 5. Move deal to next stage and verify automatic timeline entry + domain event
    const nextStage = defaultPipe.stages[1];
    await caller.deals.moveStage({ id: deal.id, stageId: nextStage.id });

    const dealDetail = await caller.deals.get({ id: deal.id });
    expect(dealDetail?.deal.stageId).toBe(nextStage.id);
    expect(dealDetail?.deal.customFields[field.fieldKey]).toBe("EU-West");
    expect(dealDetail?.activities.some(a => a.type === "stage_change")).toBe(true);

    const events = await caller.data.listEvents({ limit: 15 });
    expect(events.some(e => e.eventType === "deal.stage_changed" && e.entityId === deal.id)).toBe(
      true
    );

    // 6. Bulk CSV import contacts
    const importRes = await caller.data.importCsv({
      entityType: "contact",
      rows: [
        { "Full Name": "Liam Gallagher", Email: "liam@test.example", Status: "lead" },
        { "Full Name": "", Email: "empty@test.example", Status: "lead" },
      ],
      mapping: { "Full Name": "fullName", Email: "email", Status: "status" },
    });
    expect(importRes.imported).toBe(1);
    expect(importRes.skipped).toBe(1);

    // Clean up test records so repeated runs don't pollute shared tables
    await caller.deals.delete({ id: deal.id }).catch(() => {});
    await caller.contacts.delete({ id: contact.id }).catch(() => {});
    await caller.companies.delete({ id: company.id }).catch(() => {});
    await caller.customFields.delete({ id: field.id }).catch(() => {});
  });
});
