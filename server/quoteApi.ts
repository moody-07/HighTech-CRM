import { registerPowerBiFeed } from "./powerBiFeed";
import { createHash, timingSafeEqual, randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import express from "express";
import type { Express, Request, Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { z } from "zod";
import { crmWorkspaceState } from "../drizzle/schema";
import { cloneDefaultWorkspaceState, findDuplicateClientReference, type CustomerRecord, type FileAttachment, type Opportunity, type WorkspaceState } from "../shared/quotes";
import { findMatchingCustomer, findMatchingCustomerContact, mapSharePointCustomerRows, shouldCreateOutlookOpportunity } from "../shared/powerAutomate";
import { authenticateCrmRequest, clearMustChangePassword, generateTemporaryPassword, getAuth, provisionPasswordUser, type CrmAuthenticatedUser } from "./auth";
import { getDb } from "./db";
import { storageGetSignedUrl, storagePutPrivate } from "./storage";
import { workspaceAccessFor } from "./workspaceAccess";
import { enqueueQuotationChanges, quotationSyncConfigured, quotationSyncStatus, retryQuotationSync, runQuotationSync, scheduleQuotationSync } from "./quotationSync";

type ApiIdentity = Pick<CrmAuthenticatedUser, "openId" | "authUserId" | "name" | "email" | "role" | "teamRole" | "mustChangePassword">;
type StoredState = { state: WorkspaceState; revision: number; persistent: boolean };

const opportunityInput = z.object({
  title: z.string().trim().min(1).max(200),
  company: z.string().trim().max(180).default(""),
  customerName: z.string().trim().max(180).optional(),
  contactName: z.string().trim().max(180).optional(),
  contactEmail: z.string().trim().max(320).optional(),
  bodyPreview: z.string().trim().max(4000).optional(),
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
  manualContacts: z.array(z.object({
    id: z.string().min(1), company: z.string().trim(), name: z.string().trim().min(1),
    email: z.string(), phone: z.string(), position: z.string(),
  })).max(10000).optional(),
  customers: z.array(z.record(z.string(), z.unknown())).max(10000).optional(),
  vendors: z.array(z.record(z.string(), z.unknown())).max(5000).optional(),
  tenderPortals: z.array(z.record(z.string(), z.unknown())).max(5000).optional(),
  tenders: z.array(z.record(z.string(), z.unknown())).max(20000).optional(),
}).strict();

const outlookInput = z.object({
  messageId: z.string().trim().min(1).max(240),
  subject: z.string().trim().min(1).max(400),
  from: z.string().trim().max(320).default(""),
  receivedAt: z.string().trim().max(64).optional(),
  bodyPreview: z.string().trim().max(4000).default(""),
  isFlagged: z.boolean().optional().default(false),
  customerName: z.string().trim().max(180).optional(),
  contactName: z.string().trim().max(180).optional(),
  contactEmail: z.string().trim().max(320).optional(),
  opportunityTitle: z.string().trim().max(200).optional(),
});

const sharePointRowsInput = z.array(z.record(z.string(), z.unknown())).max(10000);

function roleFlags(user: ApiIdentity | null, state: WorkspaceState) {
  return workspaceAccessFor(user, state);
}

function hasAttachmentReadAccess(user: ApiIdentity | null, state: WorkspaceState): boolean {
  return roleFlags(user, state).canRead;
}

function attachmentLocation(state: WorkspaceState, entityType: string, entityId: string) {
  if (entityType === "quote") {
    const quote = state.quotations.find(item => item.id === entityId);
    return quote ? { kind: "quote" as const, id: quote.id, attachments: quote.attachments ?? [] } : null;
  }
  if (entityType === "opportunity") {
    const opportunity = state.opportunities.find(item => item.id === entityId);
    return opportunity ? { kind: "opportunity" as const, id: opportunity.id, attachments: opportunity.attachments ?? [] } : null;
  }
  return null;
}

function isValidAttachmentMetadata(value: unknown, kind: "quote" | "opportunity", parentId: string): value is FileAttachment {
  if (!value || typeof value !== "object") return false;
  const attachment = value as Partial<FileAttachment>;
  return typeof attachment.id === "string" && attachment.id.length > 0 &&
    typeof attachment.name === "string" && attachment.name.length > 0 && attachment.name.length <= 180 &&
    typeof attachment.contentType === "string" && SAFE_ATTACHMENT_TYPES.has(attachment.contentType) &&
    Number.isInteger(attachment.size) && (attachment.size ?? 0) > 0 && (attachment.size ?? Infinity) <= 20 * 1024 * 1024 &&
    typeof attachment.storageKey === "string" && attachment.storageKey.startsWith(`private/crm-references/${kind}/${parentId}/${attachment.id}-`) &&
    typeof attachment.uploadedAt === "string" && typeof attachment.uploadedBy === "string";
}

function hasValidAttachmentMetadata(state: WorkspaceState): boolean {
  for (const quote of state.quotations) {
    if (quote.attachments !== undefined && (!Array.isArray(quote.attachments) || quote.attachments.some(file => !isValidAttachmentMetadata(file, "quote", quote.id)))) return false;
  }
  for (const opportunity of state.opportunities) {
    if (opportunity.attachments !== undefined && (!Array.isArray(opportunity.attachments) || opportunity.attachments.some(file => !isValidAttachmentMetadata(file, "opportunity", opportunity.id)))) return false;
  }
  return true;
}

const SAFE_ATTACHMENT_TYPES = new Set([
  "application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "text/csv",
  "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain", "image/jpeg", "image/png", "image/gif", "image/webp", "application/zip", "application/octet-stream",
]);

function unwrapAffectedRows(result: unknown): number {
  const header = Array.isArray(result) ? result[0] : result;
  return Number((header as { affectedRows?: unknown } | null)?.affectedRows ?? 0);
}

async function getIdentity(req: Request): Promise<ApiIdentity | null> {
  try {
    return await authenticateCrmRequest(req);
  } catch {
    return null;
  }
}

export async function loadState(): Promise<StoredState> {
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

export async function saveState(state: WorkspaceState, expectedRevision: number, previousState?: WorkspaceState): Promise<number | null> {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  try {
    return await db.transaction(async tx => {
      const revision = expectedRevision + 1;
      if (expectedRevision === 0) {
        await tx.insert(crmWorkspaceState).values({ id: 1, revision, state: state as unknown as Record<string, unknown> });
      } else {
        const result = await tx.update(crmWorkspaceState)
          .set({ state: state as unknown as Record<string, unknown>,
            revision: sql`${crmWorkspaceState.revision} + 1`, updatedAt: new Date() })
          .where(and(eq(crmWorkspaceState.id, 1), eq(crmWorkspaceState.revision, expectedRevision)))
          .execute();
        if (unwrapAffectedRows(result) !== 1) return null;
      }
      if (previousState) await enqueueQuotationChanges(tx, previousState, state, revision);
      return revision;
    });
  } catch (error) {
    const cause = error as { code?: string; cause?: { code?: string } } | null;
    if (expectedRevision === 0 && (cause?.code === "ER_DUP_ENTRY" || cause?.cause?.code === "ER_DUP_ENTRY")) return null;
    throw error;
  }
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
  const customer = findMatchingCustomer(current.state.customers ?? [], {
    customerName: input.customerName,
    company: input.company,
    contactEmail: input.contactEmail,
    contactName: input.contactName ?? input.contact,
    emailText: `${input.title}\n${input.bodyPreview ?? ""}`,
  });
  const matchedContact = findMatchingCustomerContact(customer, input.contactEmail, input.contactName ?? input.contact);
  const opportunity: Opportunity = {
    id: randomUUID(),
    title: input.title,
    company: customer?.name ?? "To Be Selected",
    customerId: customer?.id,
    contact: matchedContact?.name || input.contactName || input.contact,
    contactEmail: matchedContact?.email || input.contactEmail,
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

function extractSharePointRows(body: unknown): unknown[] | null {
  if (Array.isArray(body)) return body;
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  if (Array.isArray(record.value)) return record.value;
  if (Array.isArray(record.customers)) return record.customers;
  if (Array.isArray(record["body/value"])) return record["body/value"] as unknown[];
  if (record.body && typeof record.body === "object") return extractSharePointRows(record.body);
  return null;
}

async function persistSharePointCustomerRows(rows: unknown[]): Promise<{ count: number; revision: number }> {
  const current = await loadState();
  if (!current.persistent) throw new Error("Persistent database storage is not available");
  const customers = mapSharePointCustomerRows(rows);
  if (rows.length > 0 && customers.length === 0) throw new Error("No valid SharePoint rows contained both ID and Title.");
  const nonSharePointCustomers = (current.state.customers ?? []).filter(customer => customer.source !== "sharepoint" && customer.source !== "sample");
  const nextState = { ...current.state, customers: [...nonSharePointCustomers, ...customers] };
  const revision = await saveState(nextState, current.revision);
  if (revision === null) throw new Error("Workspace changed; retry the customer sync.");
  return { count: customers.length, revision };
}

export function registerQuoteApi(app: Express) {
  registerPowerBiFeed(app, async req => {
    const user = await getIdentity(req);
    if (!user || user.mustChangePassword) return false;
    const current = await loadState();
    return current.persistent && roleFlags(user, current.state).isAdmin;
  });
  app.post("/api/crm/auth/change-password", async (req, res) => {
    const user = await getIdentity(req);
    if (!user?.authUserId) {
      res.status(401).json({ error: "Sign in to change your password." });
      return;
    }
    const parsed = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(10, "Password must be at least 10 characters.").max(128),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid password input." });
      return;
    }
    if (parsed.data.currentPassword === parsed.data.newPassword) {
      res.status(400).json({ error: "New password must be different from your current password." });
      return;
    }
    const auth = await getAuth();
    if (!auth) {
      res.status(503).json({ error: "Authentication service is unavailable." });
      return;
    }
    try {
      await auth.api.changePassword({
        body: {
          currentPassword: parsed.data.currentPassword,
          newPassword: parsed.data.newPassword,
          revokeOtherSessions: true,
        },
        headers: fromNodeHeaders(req.headers),
      });
      await clearMustChangePassword(user.authUserId);
      res.set("Cache-Control", "no-store").json({ ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to update password.";
      res.status(400).json({ error: message.includes("INVALID_PASSWORD") || message.toLowerCase().includes("invalid") ? "Current password is incorrect." : message });
    }
  });

  app.post("/api/crm/admin/members/provision", async (req, res) => {
    const user = await getIdentity(req);
    const current = await loadState();
    const flags = roleFlags(user, current.state);
    if (!user || user.mustChangePassword || !flags.isAdmin) {
      res.status(user ? 403 : 401).json({ error: "Workspace administrator access is required." });
      return;
    }
    const parsed = z.object({
      email: z.string().trim().email().max(255),
      name: z.string().trim().min(1).max(120).optional(),
      role: z.enum(["Admin", "Editor", "Viewer"]).default("Editor"),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide a valid email address." });
      return;
    }
    try {
      const temporaryPassword = generateTemporaryPassword();
      const result = await provisionPasswordUser({
        email: parsed.data.email,
        name: parsed.data.name || parsed.data.email.split("@")[0],
        role: parsed.data.role === "Admin" ? "admin" : "user",
        password: temporaryPassword,
        mustChangePassword: true,
      });
      res.set("Cache-Control", "no-store").json({
        ok: true,
        created: result.created,
        email: parsed.data.email.toLowerCase(),
        temporaryPassword,
      });
    } catch (error) {
      console.error("[CRM auth] Provision user failed:", error instanceof Error ? error.message : "unknown error");
      res.status(500).json({ error: "Unable to create or reset login credentials." });
    }
  });

  app.get("/api/crm/state", async (req, res) => {
    const [stored, user] = await Promise.all([loadState(), getIdentity(req)]);
    if (user?.mustChangePassword) {
      res.set("Cache-Control", "no-store").status(403).json({
        error: "You must set a new personal password before accessing the CRM.",
        mustChangePassword: true,
        user: { name: user.name, email: user.email, role: user.role, mustChangePassword: true },
      });
      return;
    }
    const flags = roleFlags(user, stored.state);
    if (!user || !flags.canRead) {
      res.set("Cache-Control", "no-store").status(user ? 403 : 401).json({
        error: user ? "An active workspace membership is required to view CRM data." : "Sign in with your High Tech Group email and password to view CRM data.",
      });
      return;
    }
    res.set("Cache-Control", "no-store").json({
      state: stored.state,
      revision: stored.revision,
      persistent: stored.persistent,
      powerAutomateConfigured: Boolean(process.env.POWER_AUTOMATE_API_KEY),
      user: user ? { name: user.name, email: user.email, role: user.role, teamRole: user.teamRole } : null,
      ...flags,
    });
  });

  app.put("/api/crm/state", async (req, res) => {
    const user = await getIdentity(req);
    const current = await loadState();
    const flags = roleFlags(user, current.state);
    if (!user || user.mustChangePassword || !flags.canWrite) {
      res.status(user ? 403 : 401).json({ error: "Sign in with an authorized workspace account to edit CRM data." });
      return;
    }
    const parsed = z.object({ revision: z.number().int().min(0), state: stateInput }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid workspace payload.", details: parsed.error.flatten() });
      return;
    }
    const { revision, state } = parsed.data;
    if (revision !== current.revision) {
      res.status(409).json({ error: "This workspace was changed by another teammate. Reload to get the latest version." }); return;
    }
    if (!current.persistent) {
      res.status(503).json({ error: "Persistent database storage is not available." });
      return;
    }
    const defaults = cloneDefaultWorkspaceState();
    const nextState: WorkspaceState = {
      ...state,
      manualContacts: state.manualContacts ?? current.state.manualContacts,
      customers: (state.customers as unknown as CustomerRecord[] | undefined) ?? current.state.customers ?? defaults.customers,
      vendors: (state.vendors as unknown as WorkspaceState["vendors"] | undefined) ?? current.state.vendors ?? defaults.vendors,
    } as unknown as WorkspaceState;
    for (const quote of nextState.quotations) {
      if (typeof quote.id !== "string" || typeof quote.number !== "string" || !quote.number.trim() || quote.number.trim().length > 100) {
        res.status(400).json({ error: "Every quotation must have an ID and a quotation number of 1–100 characters.", field: "number" });
        return;
      }
      if (quote.clientReference !== undefined && (typeof quote.clientReference !== "string" || quote.clientReference.length > 120)) {
        res.status(400).json({ error: "Client ref. / RFQ must be text of at most 120 characters.", field: "clientReference" });
        return;
      }
      if (quote.quickbooksQuoteNumber !== undefined && (typeof quote.quickbooksQuoteNumber !== "string" || quote.quickbooksQuoteNumber.length > 120)) {
        res.status(400).json({ error: "QuickBooks quotation number must be text of at most 120 characters.", field: "quickbooksQuoteNumber" });
        return;
      }
    }
    if (!hasValidAttachmentMetadata(nextState)) {
      res.status(400).json({ error: "Reference-file metadata must point to a valid private file attached to its quotation or opportunity." });
      return;
    }
    const duplicateReference = findDuplicateClientReference(nextState.quotations);
    if (duplicateReference) {
      res.status(409).json({ error: `Client ref. / RFQ must be unique; this value is already used on quotation ${duplicateReference.first.number || duplicateReference.first.id}.`, field: "clientReference" });
      return;
    }
    const quoteNumbers = new Map<string, string>();
    for (const quote of nextState.quotations) {
      const number = quote.number.trim().toLocaleLowerCase();
      const duplicate = quoteNumbers.get(number);
      if (duplicate) {
        res.status(409).json({ error: `Quotation number must be unique; this number is already used by ${duplicate}.`, field: "number" });
        return;
      }
      quoteNumbers.set(number, quote.number);
    }
    if (!flags.isAdmin && (
      JSON.stringify(nextState.settings) !== JSON.stringify(current.state.settings) ||
      JSON.stringify(nextState.members) !== JSON.stringify(current.state.members) ||
      JSON.stringify(nextState.products) !== JSON.stringify(current.state.products)
    )) {
      res.status(403).json({ error: "Only workspace admins can change settings, members, or the product catalogue." });
      return;
    }
    try {
      const savedRevision = await saveState(nextState, revision, current.state);
      if (savedRevision === null) {
        res.status(409).json({ error: "This workspace was changed by another teammate. Reload to get the latest version." });
        return;
      }
      await scheduleQuotationSync();
      res.json({ ok: true, revision: savedRevision });
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      console.error(`[CRM state] Save failed (${typeof code === "string" ? code : "UNKNOWN"})`);
      res.status(500).json({ error: "Unable to save workspace data." });
    }
  });

  app.get("/api/crm/quotation-sync", async (req, res) => {
    const user = await getIdentity(req);
    const current = await loadState();
    if (!user || user.mustChangePassword || !roleFlags(user, current.state).canRead) {
      res.status(user ? 403 : 401).json({ error: "Workspace access required" }); return;
    }
    try { res.set("Cache-Control", "no-store").json(await quotationSyncStatus()); }
    catch { res.status(503).json({ error: "Synchronization status unavailable" }); }
  });
  app.post("/api/crm/quotation-sync", async (req, res) => {
    const user = await getIdentity(req);
    const current = await loadState();
    if (!user || user.mustChangePassword || !roleFlags(user, current.state).isAdmin) {
      res.status(user ? 403 : 401).json({ error: "Administrator access required" }); return;
    }
    if (req.header("x-crm-action") !== "retry-quotation-sync" || req.header("sec-fetch-site") !== "same-origin") {
      res.status(403).json({ error: "Use the CRM integrations page" }); return;
    }
    if (!quotationSyncConfigured()) {
      res.status(503).json({ error: "Quotation flow URL is not configured" }); return;
    }
    try { await retryQuotationSync(); res.json({ ok: true }); }
    catch { res.status(503).json({ error: "Unable to retry quotation synchronization" }); }
  });
  app.get("/api/cron/quotation-sync", async (req, res) => {
    const secret = process.env.CRON_SECRET;
    if (!secret || !safeEqualSecret(req.header("authorization") ?? "", "Bearer " + secret)) {
      res.status(401).json({ error: "Unauthorized" }); return;
    }
    try { await runQuotationSync(60_000); res.json({ ok: true }); }
    catch { res.status(503).json({ error: "Quotation synchronization temporarily unavailable" }); }
  });

  app.post("/api/crm/attachments", express.raw({ type: "application/octet-stream", limit: "20mb" }), async (req, res) => {
    const user = await getIdentity(req);
    const current = await loadState();
    const flags = roleFlags(user, current.state);
    if (!user || user.mustChangePassword || !flags.canWrite) {
      res.status(user ? 403 : 401).json({ error: "Sign in with an authorized editor account to upload reference files." });
      return;
    }
    if (!current.persistent) {
      res.status(503).json({ error: "Persistent private file storage is not available." });
      return;
    }
    const entityType = req.header("x-crm-entity-type") ?? "";
    const entityId = req.header("x-crm-entity-id") ?? "";
    const parent = attachmentLocation(current.state, entityType, entityId);
    if (!parent) {
      res.status(404).json({ error: "The quotation or opportunity was not found." });
      return;
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      res.status(400).json({ error: "Choose a non-empty reference file." });
      return;
    }
    if (req.body.length > 20 * 1024 * 1024) {
      res.status(413).json({ error: "Reference files must be 20 MB or smaller." });
      return;
    }
    const encodedName = req.header("x-file-name") ?? "";
    let decodedName = encodedName;
    try { decodedName = decodeURIComponent(encodedName); } catch { /* Treat malformed encoding as a literal name. */ }
    const name = decodedName.replace(/\\/g, "/").split("/").pop()?.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 180) ?? "";
    if (!name) {
      res.status(400).json({ error: "A valid file name is required." });
      return;
    }
    const requestedType = (req.header("x-file-type") ?? "application/octet-stream").split(";")[0].trim().toLowerCase();
    const contentType = SAFE_ATTACHMENT_TYPES.has(requestedType) ? requestedType : "application/octet-stream";
    const attachmentId = randomUUID();
    const keyName = name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100) || "reference-file";
    try {
      const stored = await storagePutPrivate(`crm-references/${parent.kind}/${parent.id}/${attachmentId}-${keyName}`, req.body, contentType);
      const attachment: FileAttachment = {
        id: attachmentId,
        name,
        contentType,
        size: req.body.length,
        storageKey: stored.key,
        uploadedAt: new Date().toISOString(),
        uploadedBy: user.name || user.email || "Workspace user",
      };
      res.set("Cache-Control", "no-store").status(201).json({ attachment });
    } catch (error) {
      console.error("[CRM attachments] Upload failed:", error instanceof Error ? error.message : "unknown error");
      res.status(502).json({ error: "The private file upload failed. Please try again." });
    }
  });

  app.get("/api/crm/attachments/:attachmentId", async (req, res) => {
    const user = await getIdentity(req);
    const current = await loadState();
    if (!user || user.mustChangePassword || !hasAttachmentReadAccess(user, current.state)) {
      res.status(user ? 403 : 401).send("Sign in with workspace access to download this reference file.");
      return;
    }
    const attachmentId = String(req.params.attachmentId ?? "");
    const entry = [
      ...current.state.quotations.flatMap(quote => (quote.attachments ?? []).map(attachment => ({ attachment, kind: "quote" as const, parentId: quote.id }))),
      ...current.state.opportunities.flatMap(opportunity => (opportunity.attachments ?? []).map(attachment => ({ attachment, kind: "opportunity" as const, parentId: opportunity.id }))),
    ].find(item => item.attachment.id === attachmentId);
    if (!entry || !isValidAttachmentMetadata(entry.attachment, entry.kind, entry.parentId)) {
      res.status(404).send("Reference file not found.");
      return;
    }
    try {
      const signedUrl = await storageGetSignedUrl(entry.attachment.storageKey, 300);
      res.set("Cache-Control", "no-store").set("Referrer-Policy", "no-referrer").redirect(302, signedUrl);
    } catch (error) {
      console.error("[CRM attachments] Download signing failed:", error instanceof Error ? error.message : "unknown error");
      res.status(502).send("Unable to prepare the private download.");
    }
  });

  app.get("/api/power-automate/docs", (_req, res) => {
    res.json({
      title: "High Tech CRM Power Automate API",
      quotationSync: { direction: "CRM to SharePoint", method: "POST", destination: "POWER_AUTOMATE_QUOTATION_FLOW_URL (server secret)", events: ["quotation.created", "quotation.updated"], updateThreshold: 3, debounceMs: 3000, key: "id", version: "monotonic workspace revision", statusEndpoint: "GET /api/crm/quotation-sync", note: "Single complete quotation snapshot per request; resolve ownerEmail, sharePointCustomerId and calculated totals on the server." },
      authentication: "Authorization: Bearer <POWER_AUTOMATE_API_KEY>",
      sharePointCustomerSync: {
        manualSyncEndpoint: "POST /api/crm/customer-sync (signed-in editor/admin; server calls the flow URL stored in POWER_AUTOMATE_CUSTOMER_FLOW_URL)",
        pushSyncEndpoint: "POST /api/power-automate/sharepoint/customers (Bearer key)",
        customersListEndpoint: "GET /api/v1/customers (Bearer key)",
        flowRequestBody: { allCustomers: true },
        acceptedFlowResponses: "A JSON array of SharePoint Get items rows, or {value:[...]} / {customers:[...]}.",
        sharePointFields: { ID: "required stable SharePoint item ID", Title: "required customer name", ContactName: "optional primary contact", Note: "optional note", BusinessEmail: "optional contact email", ContactPosition: "optional contact title" },
        mapping: { ID: "customer.sharePointId", Title: "customer.name", ContactName: "customer.contacts[0].name", Note: "customer.note", BusinessEmail: "customer.contacts[0].email", ContactPosition: "customer.contacts[0].position" },
        syncBehavior: "Each successful sync replaces the previous SharePoint snapshot; sample customers are removed. Other non-sample sources are preserved. Customer and contact records appear in the CRM Contacts directory.",
      },
      outlookEndpoint: "POST /api/power-automate/outlook/opportunities",
      opportunityEndpoint: "POST /api/v1/opportunities",
      listEndpoint: "GET /api/v1/opportunities",
      outlookBody: { messageId: "Message Id dynamic content", subject: "Subject dynamic content", from: "From dynamic content", receivedAt: "Received Time dynamic content", bodyPreview: "Body Preview dynamic content", isFlagged: true, customerName: "optional company extracted by the flow", contactName: "optional contact name", contactEmail: "optional sender/customer email", opportunityTitle: "optional cleaned opportunity title" },
      opportunityBody: { title: "required opportunity title", customerName: "optional SharePoint customer name", company: "optional customer name (alias)", contactName: "optional contact name", contactEmail: "optional contact email", bodyPreview: "optional email/request text searched for a customer name", amount: 0, currency: "USD", owner: "Flow name", sourceMessageId: "optional external id; repeated values are idempotent" },
      customerMatching: "Exact customer name first, then exact email/contact match, then customer name found in bodyPreview/title. If no SharePoint match is found, company becomes To Be Selected and customerId is omitted; the incoming contact details are retained.",
      behavior: "A flagged email (isFlagged=true) creates an opportunity regardless of subject keywords; unflagged messages use configured subject filters. Repeated messageId values are idempotent.",
    });
  });

  app.post("/api/crm/customer-sync", async (req, res) => {
    const user = await getIdentity(req);
    const current = await loadState();
    if (!user || user.mustChangePassword || !roleFlags(user, current.state).canWrite) {
      res.status(user ? 403 : 401).json({ error: "Sign in with an authorized editor account to sync customers." });
      return;
    }
    if (!current.persistent) {
      res.status(503).json({ error: "Persistent database storage is not available." });
      return;
    }
    const flowUrl = process.env.POWER_AUTOMATE_CUSTOMER_FLOW_URL;
    if (!flowUrl) {
      res.status(503).json({ error: "Customer sync is not configured. Add POWER_AUTOMATE_CUSTOMER_FLOW_URL as a project secret." });
      return;
    }
    let parsedUrl: URL;
    try { parsedUrl = new URL(flowUrl); } catch {
      res.status(503).json({ error: "The configured customer flow URL is invalid." });
      return;
    }
    if (parsedUrl.protocol !== "https:" || !parsedUrl.hostname.endsWith(".powerplatform.com")) {
      res.status(503).json({ error: "The configured customer flow must use a secure Power Automate endpoint." });
      return;
    }
    try {
      const response = await fetch(flowUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ allCustomers: true }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        res.status(502).json({ error: `The customer flow returned HTTP ${response.status}. Check its trigger condition and Response action.` });
        return;
      }
      const rows = extractSharePointRows(await response.json());
      if (!rows) {
        res.status(502).json({ error: "The customer flow response must be a JSON array of SharePoint rows (or an object containing value[])." });
        return;
      }
      const result = await persistSharePointCustomerRows(rows);
      res.set("Cache-Control", "no-store").json({ ok: true, ...result, message: `${result.count} SharePoint customers synchronized.` });
    } catch (error) {
      const message = error instanceof Error && error.name === "TimeoutError" ? "The customer flow timed out after 30 seconds." : error instanceof Error ? error.message : "The customer sync failed.";
      res.status(502).json({ error: message });
    }
  });

  app.post("/api/power-automate/sharepoint/customers", async (req, res) => {
    if (!requirePowerAutomate(req, res)) return;
    const parsed = sharePointRowsInput.safeParse(extractSharePointRows(req.body));
    if (!parsed.success) {
      res.status(400).json({ error: "Send a JSON array of SharePoint rows (or {value:[...]}). Maximum 10,000 rows." });
      return;
    }
    try {
      const result = await persistSharePointCustomerRows(parsed.data);
      res.set("Cache-Control", "no-store").json({ ok: true, ...result });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Customer sync failed.";
      const status = message.includes("Workspace changed") ? 409 : message.includes("valid SharePoint") ? 400 : 503;
      res.status(status).json({ error: message });
    }
  });

  app.get("/api/v1/customers", async (req, res) => {
    if (!requirePowerAutomate(req, res)) return;
    const stored = await loadState();
    if (!stored.persistent) {
      res.status(503).json({ error: "Persistent database storage is not available." });
      return;
    }
    const customers = stored.state.customers ?? [];
    res.set("Cache-Control", "no-store").json({ data: customers, count: customers.length });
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
    const keywords = stored.state.settings.outlookSubjectKeywords.map(value => String(value));
    if (!shouldCreateOutlookOpportunity(message.subject, keywords, message.isFlagged)) {
      res.json({ accepted: false, reason: "subject_not_matched", keywords: keywords.map(value => value.trim()).filter(Boolean) });
      return;
    }
    const title = message.opportunityTitle || message.subject.replace(/^(re|fw|fwd)\s*:\s*/i, "").trim() || message.subject;
    const sender = message.from.match(/^\s*"?([^"<]*)"?\s*<([^>]+)>/);
    const senderName = sender?.[1]?.trim() || "";
    const senderEmail = sender?.[2]?.trim() || (message.from.includes("@") ? message.from.trim() : "");
    const customerName = message.customerName || "";
    const contactName = message.contactName || senderName;
    const result = opportunityInput.safeParse({
      title,
      company: customerName,
      customerName,
      contactName,
      contactEmail: message.contactEmail || senderEmail,
      contact: contactName || senderEmail || message.from,
      bodyPreview: message.bodyPreview,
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
