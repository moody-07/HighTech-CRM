import { createHash, timingSafeEqual, randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { Express, Request, Response } from "express";
import { z } from "zod";
import { crmWorkspaceState } from "../drizzle/schema";
import { cloneDefaultWorkspaceState, type Opportunity, type WorkspaceState } from "../shared/quotes";
import { getDb } from "./db";
import { sdk, type AuthenticatedUser } from "./_core/sdk";

type ApiIdentity = Pick<AuthenticatedUser, "openId" | "name" | "email" | "role" | "teamRole">;
type StoredState = { state: WorkspaceState; revision: number; persistent: boolean };

const opportunityInput = z.object({
  title: z.string().trim().min(1).max(200),
  company: z.string().trim().max(180).default(""),
  contact: z.string().trim().max(180).default(""),
  amount: z.number().finite().min(0).default(0),
  currency: z.enum(["USD", "IQD", "EUR", "GBP"]).default("USD"),
  owner: z.string().trim().max(120).default("Power Automate"),
  sourceMessageId: z.string().trim().max(240).optional(),
});

const stateInput = z.object({
  settings: z.record(z.string(), z.unknown()),
  members: z.array(z.record(z.string(), z.unknown())).max(200),
  opportunities: z.array(z.record(z.string(), z.unknown())).max(5000),
  products: z.array(z.record(z.string(), z.unknown())).max(5000),
  quotations: z.array(z.record(z.string(), z.unknown())).max(5000),
}).strict();

const outlookInput = z.object({
  messageId: z.string().trim().min(1).max(240),
  subject: z.string().trim().min(1).max(400),
  from: z.string().trim().max(320).default(""),
  receivedAt: z.string().trim().max(64).optional(),
  bodyPreview: z.string().trim().max(4000).default(""),
});

function roleFlags(user: ApiIdentity | null, state: WorkspaceState) {
  const teamRole = user?.teamRole?.toLowerCase() ?? "";
  const email = user?.email?.trim().toLowerCase() ?? "";
  const trustedAdmin = user?.role === "admin" || teamRole === "owner" || teamRole === "admin";
  const member = email && !email.endsWith(".example")
    ? state.members.find(item => item.email.trim().toLowerCase() === email && item.status === "Active")
    : undefined;
  const memberRole = member?.role.toLowerCase() ?? "";
  const isAdmin = trustedAdmin || memberRole === "admin";
  return {
    isAdmin,
    canWrite: isAdmin || memberRole === "editor",
    isViewer: memberRole === "viewer",
  };
}

function unwrapAffectedRows(result: unknown): number {
  const header = Array.isArray(result) ? result[0] : result;
  return Number((header as { affectedRows?: unknown } | null)?.affectedRows ?? 0);
}

async function getIdentity(req: Request): Promise<ApiIdentity | null> {
  try {
    return await sdk.authenticateRequest(req) as ApiIdentity;
  } catch {
    return null;
  }
}

async function loadState(): Promise<StoredState> {
  const db = await getDb();
  if (!db) return { state: cloneDefaultWorkspaceState(), revision: 0, persistent: false };
  try {
    const rows = await db.select().from(crmWorkspaceState).where(eq(crmWorkspaceState.id, 1)).limit(1);
    if (rows.length === 0) return { state: cloneDefaultWorkspaceState(), revision: 0, persistent: true };
    return {
      state: rows[0].state as unknown as WorkspaceState,
      revision: rows[0].revision,
      persistent: true,
    };
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    console.warn(`[CRM state] Read unavailable (${typeof code === "string" ? code : "UNKNOWN"})`);
    return { state: cloneDefaultWorkspaceState(), revision: 0, persistent: false };
  }
}

async function saveState(state: WorkspaceState, expectedRevision: number): Promise<number | null> {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  if (expectedRevision === 0) {
    try {
      await db.insert(crmWorkspaceState).values({ id: 1, revision: 1, state: state as unknown as Record<string, unknown> });
      return 1;
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      if (code !== "ER_DUP_ENTRY") throw error;
      return null;
    }
  }
  const result = await db.update(crmWorkspaceState)
    .set({
      state: state as unknown as Record<string, unknown>,
      revision: sql`${crmWorkspaceState.revision} + 1`,
      updatedAt: new Date(),
    })
    .where(and(eq(crmWorkspaceState.id, 1), eq(crmWorkspaceState.revision, expectedRevision)))
    .execute();
  if (unwrapAffectedRows(result) !== 1) return null;
  return expectedRevision + 1;
}

function safeEqualSecret(received: string, expected: string): boolean {
  const receivedHash = createHash("sha256").update(received).digest();
  const expectedHash = createHash("sha256").update(expected).digest();
  return timingSafeEqual(receivedHash, expectedHash);
}

function requirePowerAutomate(req: Request, res: Response): boolean {
  const expected = process.env.POWER_AUTOMATE_API_KEY;
  if (!expected) {
    res.status(503).json({ error: "Power Automate API is not enabled. Configure POWER_AUTOMATE_API_KEY in project secrets." });
    return false;
  }
  const authorization = req.header("authorization") ?? "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1] ?? "";
  if (!token || !safeEqualSecret(token, expected)) {
    res.status(401).json({ error: "A valid Bearer API key is required." });
    return false;
  }
  return true;
}

async function persistPowerAutomateOpportunity(input: z.infer<typeof opportunityInput>, source: Opportunity["source"]): Promise<Opportunity> {
  const current = await loadState();
  if (!current.persistent) throw new Error("Persistent database storage is not available");
  if (input.sourceMessageId && current.state.opportunities.some(item => item.sourceMessageId === input.sourceMessageId)) {
    return current.state.opportunities.find(item => item.sourceMessageId === input.sourceMessageId)!;
  }
  const opportunity: Opportunity = {
    id: randomUUID(),
    title: input.title,
    company: input.company,
    contact: input.contact,
    stage: "New",
    amount: input.amount,
    currency: input.currency,
    owner: input.owner,
    source,
    sourceMessageId: input.sourceMessageId,
    updatedAt: new Date().toISOString(),
  };
  const next = { ...current.state, opportunities: [opportunity, ...current.state.opportunities] };
  const savedRevision = await saveState(next, current.revision);
  if (savedRevision === null) throw new Error("Workspace changed; retry this Power Automate request.");
  return opportunity;
}

export function registerQuoteApi(app: Express) {
  app.get("/api/crm/state", async (req, res) => {
    const [stored, user] = await Promise.all([loadState(), getIdentity(req)]);
    res.set("Cache-Control", "no-store").json({
      state: stored.state,
      revision: stored.revision,
      persistent: stored.persistent,
      powerAutomateConfigured: Boolean(process.env.POWER_AUTOMATE_API_KEY),
      user: user ? { name: user.name, email: user.email, role: user.role, teamRole: user.teamRole } : null,
      ...roleFlags(user, stored.state),
    });
  });

  app.put("/api/crm/state", async (req, res) => {
    const user = await getIdentity(req);
    const current = await loadState();
    const flags = roleFlags(user, current.state);
    if (!user || !flags.canWrite) {
      res.status(user ? 403 : 401).json({ error: "Sign in with an authorized workspace account to edit CRM data." });
      return;
    }
    const parsed = z.object({ revision: z.number().int().min(0), state: stateInput }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid workspace payload.", details: parsed.error.flatten() });
      return;
    }
    const { revision, state } = parsed.data;
    if (!current.persistent) {
      res.status(503).json({ error: "Persistent database storage is not available." });
      return;
    }
    const nextState = state as unknown as WorkspaceState;
    if (!flags.isAdmin && (
      JSON.stringify(nextState.settings) !== JSON.stringify(current.state.settings) ||
      JSON.stringify(nextState.members) !== JSON.stringify(current.state.members) ||
      JSON.stringify(nextState.products) !== JSON.stringify(current.state.products)
    )) {
      res.status(403).json({ error: "Only workspace admins can change settings, members, or the product catalogue." });
      return;
    }
    try {
      const savedRevision = await saveState(nextState, revision);
      if (savedRevision === null) {
        res.status(409).json({ error: "This workspace was changed by another teammate. Reload to get the latest version." });
        return;
      }
      res.json({ ok: true, revision: savedRevision });
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      console.error(`[CRM state] Save failed (${typeof code === "string" ? code : "UNKNOWN"})`);
      res.status(500).json({ error: "Unable to save workspace data." });
    }
  });

  app.get("/api/power-automate/docs", (_req, res) => {
    res.json({
      title: "Slate CRM Power Automate API",
      authentication: "Authorization: Bearer <POWER_AUTOMATE_API_KEY>",
      outlookEndpoint: "POST /api/power-automate/outlook/opportunities",
      opportunityEndpoint: "POST /api/v1/opportunities",
      listEndpoint: "GET /api/v1/opportunities",
      outlookBody: { messageId: "internetMessageId", subject: "email subject", from: "sender email", receivedAt: "ISO date", bodyPreview: "optional snippet" },
      opportunityBody: { title: "Opportunity title", company: "Customer name", contact: "Contact name", amount: 0, currency: "USD", owner: "Flow name", sourceMessageId: "optional external id" },
      behavior: "The Outlook endpoint creates an opportunity only when the subject includes one of the workspace's configured subject keywords. Repeated messageId values are idempotent.",
    });
  });

  app.get("/api/v1/opportunities", async (req, res) => {
    if (!requirePowerAutomate(req, res)) return;
    const stored = await loadState();
    if (!stored.persistent) {
      res.status(503).json({ error: "Persistent database storage is not available." });
      return;
    }
    res.json({ data: stored.state.opportunities, count: stored.state.opportunities.length });
  });

  app.post("/api/v1/opportunities", async (req, res) => {
    if (!requirePowerAutomate(req, res)) return;
    const parsed = opportunityInput.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid opportunity payload.", details: parsed.error.flatten() });
      return;
    }
    try {
      res.status(201).json({ data: await persistPowerAutomateOpportunity(parsed.data, "manual") });
    } catch {
      res.status(503).json({ error: "Unable to persist this opportunity. Retry the request." });
    }
  });

  app.post("/api/power-automate/outlook/opportunities", async (req, res) => {
    if (!requirePowerAutomate(req, res)) return;
    const parsed = outlookInput.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid Outlook email payload.", details: parsed.error.flatten() });
      return;
    }
    const stored = await loadState();
    if (!stored.persistent) {
      res.status(503).json({ error: "Persistent database storage is not available." });
      return;
    }
    const message = parsed.data;
    const duplicate = stored.state.opportunities.find(item => item.sourceMessageId === message.messageId);
    if (duplicate) {
      res.json({ accepted: true, duplicate: true, data: duplicate });
      return;
    }
    const keywords = stored.state.settings.outlookSubjectKeywords
      .map(value => String(value).trim().toLowerCase()).filter(Boolean);
    const subject = message.subject.toLowerCase();
    if (keywords.length > 0 && !keywords.some(keyword => subject.includes(keyword))) {
      res.json({ accepted: false, reason: "subject_not_matched", keywords });
      return;
    }
    const title = message.subject.replace(/^(re|fw|fwd)\s*:\s*/i, "").trim() || message.subject;
    const result = opportunityInput.safeParse({
      title,
      company: message.from.split("<")[0].replaceAll('"', "").trim(),
      contact: message.from,
      amount: 0,
      currency: stored.state.settings.baseCurrency,
      owner: "Outlook via Power Automate",
      sourceMessageId: message.messageId,
    });
    if (!result.success) {
      res.status(400).json({ error: "Email could not be converted to an opportunity." });
      return;
    }
    try {
      const opportunity = await persistPowerAutomateOpportunity(result.data, "outlook");
      res.status(201).json({ accepted: true, duplicate: false, data: opportunity });
    } catch {
      res.status(503).json({ error: "Unable to persist the email opportunity. Retry the request." });
    }
  });
}
