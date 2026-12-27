import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { after } from "next/server";
import { crmWorkspaceState } from "../drizzle/schema";
import type { WorkspaceState } from "../shared/quotes";
import { getDb } from "./db";
import { changedQuotations, enqueue, claimJob, settle, nextWake, createPayload, emptyOutbox, type Outbox, type SyncJob } from "./quotationSyncCore";

// Row 1 contains the CRM workspace. A reserved negative row ID keeps the queue
// independent of its optimistic revision and avoids a production schema migration.
const OUTBOX_ID = -1;
type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
const safeError = (error: unknown) => error instanceof Error && error.message.startsWith("Quotation owner must")
  ? error.message : "Quotation payload or delivery failed";
const asRecord = (outbox: Outbox) => outbox as unknown as Record<string, unknown>;
function outboxFrom(value: unknown): Outbox {
  if (!value) return emptyOutbox();
  const doc = value as Outbox;
  if (!Array.isArray(doc.jobs)) throw new Error("Quotation outbox has an invalid format");
  return doc;
}

function endpoint(): URL | null {
  try {
    const url = new URL(process.env.POWER_AUTOMATE_QUOTATION_FLOW_URL ?? "");
    // Never accept a destination from the browser, or redirect to a different host.
    return url.protocol === "https:" && url.hostname.endsWith(".powerplatform.com") &&
      !url.username && !url.password ? url : null;
  } catch { return null; }
}
export function quotationSyncConfigured() { return endpoint() !== null; }

async function lockOutbox(tx: Tx): Promise<Outbox | null> {
  const [row] = await tx.select({ state: crmWorkspaceState.state }).from(crmWorkspaceState)
    .where(eq(crmWorkspaceState.id, OUTBOX_ID)).for("update");
  return row ? outboxFrom(row.state) : null;
}
async function writeOutbox(tx: Tx, outbox: Outbox) {
  await tx.update(crmWorkspaceState).set({ state: asRecord(outbox), updatedAt: new Date(),
    revision: sql`${crmWorkspaceState.revision} + 1` }).where(eq(crmWorkspaceState.id, OUTBOX_ID));
}

// Invoked inside the same transaction as the successfully revision-checked CRM save.
export async function enqueueQuotationChanges(tx: Tx, previous: WorkspaceState, next: WorkspaceState, version: number) {
  if (!quotationSyncConfigured()) return;
  const changes = changedQuotations(previous, next);
  if (!changes.length) return;
  await tx.insert(crmWorkspaceState).values({ id: OUTBOX_ID, revision: 1, state: asRecord(emptyOutbox()) })
    .onDuplicateKeyUpdate({ set: { id: OUTBOX_ID } });
  const outbox = await lockOutbox(tx);
  if (!outbox) throw new Error("Quotation outbox unavailable");
  await writeOutbox(tx, enqueue(outbox, changes, version, Date.now()));
}

async function claim() {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  return db.transaction(async tx => {
    // Same lock order as the workspace writer, so the payload and queued version
    // are consistent even when multiple Vercel instances process saves.
    const [workspace] = await tx.select({ state: crmWorkspaceState.state }).from(crmWorkspaceState)
      .where(eq(crmWorkspaceState.id, 1)).for("update");
    const outbox = await lockOutbox(tx);
    if (!workspace || !outbox) return { next: undefined };
    const job = claimJob(outbox, Date.now(), randomUUID());
    if (!job) return { next: nextWake(outbox) };
    const state = workspace.state as unknown as WorkspaceState;
    const quotation = state.quotations.find(q => q.id === job.id);
    if (!quotation) {
      // Deletions are not propagated: just discard the queued deleted snapshot.
      outbox.jobs = outbox.jobs.filter(entry => entry.id !== job.id);
      await writeOutbox(tx, outbox);
      return { next: Date.now() };
    }
    let payload: ReturnType<typeof createPayload> | undefined;
    let error: string | undefined;
    try { payload = createPayload(quotation, state, job); } catch (err) { error = safeError(err); }
    await writeOutbox(tx, outbox);
    return { job, payload, error, next: undefined };
  });
}
async function finish(job: SyncJob, error?: string) {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  await db.transaction(async tx => {
    const outbox = await lockOutbox(tx);
    if (!outbox) return;
    settle(outbox, job, Date.now(), error);
    await writeOutbox(tx, outbox);
  });
}

export async function runQuotationSync(maxWaitMs = 45_000) {
  const url = endpoint();
  if (!url) return;
  const deadline = Date.now() + maxWaitMs;
  // Bounded invocation; concurrent workers coordinate using durable leases.
  for (let i = 0; i < 60 && Date.now() < deadline; i++) {
    const result = await claim();
    if (!result.job) {
      if (result.next === undefined || result.next > deadline) return;
      await new Promise(resolve => setTimeout(resolve, Math.max(50, result.next! - Date.now())));
      continue;
    }
    let error = result.error;
    if (result.payload && !error) {
      try {
        const response = await fetch(url, {
          method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(result.payload), redirect: "error", signal: AbortSignal.timeout(25_000),
        });
        if (!response.ok) error = "Power Automate returned HTTP " + response.status;
        else if (response.status !== 202) {
          const body: unknown = await response.json().catch(() => null);
          if (body && typeof body === "object" && "success" in body && body.success === false) error = "Power Automate reported a failed synchronization";
        }
      } catch { error = "Power Automate request failed or timed out"; }
    }
    await finish(result.job, error);
  }
}
export async function scheduleQuotationSync() {
  if (!quotationSyncConfigured()) return;
  const work = async () => {
    try { await runQuotationSync(); }
    catch { console.error("[Quotation sync] Worker failed; pending jobs retained"); }
  };
  try { after(work); return; } catch { /* Pages Router does not always expose the App Router after context. */ }
  // Vercel exposes the request-lifetime primitive in its Next.js request context.
  const contexts = globalThis as unknown as Record<symbol, { get?: () => { waitUntil?: (promise: Promise<void>) => void } | undefined } | undefined>;
  const waitUntil = contexts[Symbol.for("@next/request-context")]?.get?.()?.waitUntil;
  if (waitUntil) { waitUntil(work()); return; }
  // If the legacy Pages API is not given a request context, hand off to an
  // authenticated App Router route that can guarantee the post-response lifetime.
  if (process.env.VERCEL === "1" && process.env.CRON_SECRET) {
    try {
      const response = await fetch("https://hightech-crm.vercel.app/api/quotation-sync-dispatch", {
        method: "POST", headers: { Authorization: "Bearer " + process.env.CRON_SECRET },
        redirect: "error", signal: AbortSignal.timeout(5000),
      });
      if (response.ok) return;
    } catch { /* Durable queue and scheduled recovery remain available. */ }
    console.warn("[Quotation sync] Dispatch unavailable; pending jobs retained");
  }
  void work(); // standalone Express development mode, or best-effort recovery
}

export async function quotationSyncStatus() {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const [row] = await db.select({ state: crmWorkspaceState.state }).from(crmWorkspaceState)
    .where(eq(crmWorkspaceState.id, OUTBOX_ID)).limit(1);
  const outbox = outboxFrom(row?.state);
  return {
    configured: quotationSyncConfigured(), threshold: 3, debounceMs: 3000,
    pending: outbox.jobs.length,
    failed: outbox.jobs.filter(job => job.error).length,
    lastDeliveredAt: outbox.lastDeliveredAt ?? null,
    lastError: outbox.jobs.find(job => job.error)?.error ?? null,
  };
}

export async function retryQuotationSync() {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  await db.transaction(async tx => {
    const outbox = await lockOutbox(tx);
    if (!outbox) return;
    for (const job of outbox.jobs) {
      if (!job.lease || job.lease.until <= Date.now()) {
        job.dueAt = Date.now(); job.pending = Math.max(job.pending, 1);
        delete job.lease; delete job.error; job.attempts = 0;
      }
    }
    await writeOutbox(tx, outbox);
  });
  await scheduleQuotationSync();
}
