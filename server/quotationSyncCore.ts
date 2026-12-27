import type { Quotation, WorkspaceState } from "../shared/quotes";
import { normalizeWorkspaceState } from "../shared/quotes";
import { calculateQuoteTotals, quoteCurrencyConversionFactor } from "../shared/quoteMath";

export const UPDATE_THRESHOLD = 3;
export const DEBOUNCE_MS = 3000;
export const LEASE_MS = 90_000;
export type SyncJob = {
  id: string; version: number; pending: number; dueAt: number; updatedAt: string;
  event: "quotation.created" | "quotation.updated"; attempts: number;
  lease?: { token: string; until: number; version: number };
  error?: string;
};
export type Outbox = { jobs: SyncJob[]; lastDeliveredAt?: string };
export const emptyOutbox = (): Outbox => ({ jobs: [] });

function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  const record = value as Record<string, unknown>;
  return "{" + Object.keys(record).filter(key => record[key] !== undefined).sort()
    .map(key => JSON.stringify(key) + ":" + canonical(record[key])).join(",") + "}";
}

export function changedQuotations(previous: WorkspaceState, next: WorkspaceState) {
  const old = new Map(normalizeWorkspaceState(previous).quotations.map(q => [q.id, q]));
  return normalizeWorkspaceState(next).quotations.filter(q => !old.has(q.id) || canonical(old.get(q.id)) !== canonical(q))
    .map(q => ({ id: q.id, created: !old.has(q.id) }));
}

export function enqueue(outbox: Outbox, changes: { id: string; created: boolean }[], version: number, now: number): Outbox {
  const jobs = new Map(outbox.jobs.map(job => [job.id, job]));
  for (const change of changes) {
    const previous = jobs.get(change.id);
    const pending = (previous?.pending ?? 0) + 1;
    const immediate = change.created || pending >= UPDATE_THRESHOLD ||
      (!!previous && previous.pending > 0 && previous.dueAt <= now && !previous.error);
    jobs.set(change.id, {
      id: change.id, version, pending, dueAt: immediate ? now : now + DEBOUNCE_MS,
      updatedAt: new Date(now).toISOString(),
      event: change.created || previous?.event === "quotation.created" ? "quotation.created" : "quotation.updated",
      attempts: 0, lease: previous?.lease,
    });
  }
  return { ...outbox, jobs: [...jobs.values()] };
}

export function claimJob(outbox: Outbox, now: number, token: string): SyncJob | undefined {
  // An expired lease represents an interrupted worker. Recover its snapshot unless a newer save exists.
  for (const job of outbox.jobs) {
    if (job.lease && job.lease.until <= now) {
      job.pending = Math.max(1, job.pending);
      delete job.lease;
    }
  }
  const job = outbox.jobs.filter(job => !job.lease && job.pending > 0 && job.dueAt <= now)
    .sort((a, b) => a.dueAt - b.dueAt)[0];
  if (!job) return;
  job.lease = { token, until: now + LEASE_MS, version: job.version };
  job.pending = 0;
  return { ...job, lease: { ...job.lease } };
}

export function nextWake(outbox: Outbox): number | undefined {
  const times = outbox.jobs.map(job => job.lease ? Math.max(job.lease.until, job.dueAt) : job.dueAt);
  return times.length ? Math.min(...times) : undefined;
}

export function settle(outbox: Outbox, claimed: SyncJob, now: number, error?: string) {
  const job = outbox.jobs.find(x => x.id === claimed.id);
  if (!job || !job.lease || job.lease.token !== claimed.lease?.token) return;
  delete job.lease;
  const newer = job.version !== claimed.version;
  if (!error) {
    outbox.lastDeliveredAt = new Date(now).toISOString();
    if (!newer) outbox.jobs = outbox.jobs.filter(x => x.id !== job.id);
    else { job.event = "quotation.updated"; job.attempts = 0; delete job.error; }
  } else if (!newer) {
    job.attempts += 1;
    job.pending = 1;
    job.dueAt = now + Math.min(300_000, 2000 * 2 ** Math.min(job.attempts - 1, 7));
    job.error = error;
  } else {
    // Never overwrite a newer save, including its own debounce deadline.
    job.error = error;
  }
}

function normalized(value: string | undefined) { return (value ?? "").trim().toLowerCase(); }
function memberEmail(state: WorkspaceState, name: string | undefined) {
  const key = normalized(name);
  if (!key) return null;
  const matches = state.members.filter(m => [m.name, m.fullName, m.email].some(v => normalized(v) === key));
  const emails = [...new Set(matches.map(m => normalized(m.email)).filter(v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)))];
  return emails.length === 1 ? emails[0] : null;
}

export function createPayload(quote: Quotation, state: WorkspaceState, job: SyncJob) {
  const ownerEmail = memberEmail(state, quote.owner);
  if (!ownerEmail) throw new Error("Quotation owner must match exactly one CRM member with an email address.");
  const customerMatches = (state.customers ?? []).filter(c => normalized(c.name) === normalized(quote.customer));
  const customer = customerMatches.length === 1 ? customerMatches[0] : undefined;
  const rawId = customer?.sharePointId;
  const numericId = rawId && /^\d+$/.test(rawId) ? Number(rawId) : null;
  const sharePointCustomerId = numericId && Number.isSafeInteger(numericId) && numericId > 0 ? numericId : null;
  const totals = calculateQuoteTotals(quote);
  const usdFactor = quoteCurrencyConversionFactor(quote.currency, "USD", quote.fxRate, quote.usdToIqdRate);
  const iqdFactor = quoteCurrencyConversionFactor(quote.currency, "IQD", quote.fxRate, quote.usdToIqdRate);
  const money = (n: number) => Math.round(n * 100) / 100;
  return {
    ...quote,
    // Attachment storage paths are private implementation details, not needed by Sales Hub.
    attachments: quote.attachments?.map(({ storageKey: _storageKey, ...attachment }) => attachment),
    event: job.event, ownerEmail, creatorEmail: memberEmail(state, quote.creator),
    updatedAt: job.updatedAt, version: job.version,
    customerId: customer?.id ?? null, sharePointCustomerId,
    totals, totalAmountUsd: money(totals.total * usdFactor),
    totalAmountIqd: money(totals.total * iqdFactor),
    costPriceUsd: money(totals.costInQuoteCurrency * usdFactor),
  };
}
