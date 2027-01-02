import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Express, Request, Response, RequestHandler } from "express";
import { eq } from "drizzle-orm";
import { crmWorkspaceState } from "../drizzle/schema";
import { calculateQuoteTotals, quoteLineTotal, quoteShippingTotal, quoteUnitPrice } from "../shared/quoteMath";
import type { WorkspaceState } from "../shared/quotes";
import { getDb } from "./db";

// Reserved integration record, separate from the editable workspace and sync outbox.
const connectionId = -2;
const digest = (value: string) => createHash("sha256").update(value).digest();

function reportingHandler(handler: (req: Request, res: Response) => Promise<void>): RequestHandler {
  return (req, res) => { void handler(req, res).catch(() => res.status(503).json({ error: "Reporting storage is unavailable." })); };
}

export function registerPowerBiFeed(app: Express, isAdmin: (req: Request) => Promise<boolean>) {
  const settings = "/api/crm/admin/power-bi";
  app.all(settings, reportingHandler(async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    if (!(await isAdmin(req))) { res.sendStatus(403); return; }
    const db = await getDb();
    if (!db) { res.sendStatus(503); return; }
    if (req.method === "GET") {
      const [row] = await db.select({ id: crmWorkspaceState.id }).from(crmWorkspaceState).where(eq(crmWorkspaceState.id, connectionId));
      res.json({ enabled: !!row }); return;
    }
    if (req.method !== "POST" || !req.is("application/json")) { res.sendStatus(405); return; }
    if (req.body?.action === "revoke") {
      await db.delete(crmWorkspaceState).where(eq(crmWorkspaceState.id, connectionId));
      res.json({ enabled: false }); return;
    }
    if (req.body?.action !== "generate") { res.sendStatus(400); return; }
    const password = randomBytes(32).toString("base64url");
    const state = { hash: digest(password).toString("hex") };
    await db.insert(crmWorkspaceState).values({ id: connectionId, state })
      .onDuplicateKeyUpdate({ set: { state } });
    res.json({ enabled: true, password });
  }));

  app.get("/api/reporting/:dataset", reportingHandler(async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const { dataset } = req.params;
    if (dataset !== "quotations" && dataset !== "quotation-lines") { res.sendStatus(404); return; }
    const auth = /^Basic ([A-Za-z0-9+/=]+)$/i.exec(req.get("authorization") || "");
    const credential = auth && /^powerbi:([\w-]{43})$/.exec(Buffer.from(auth[1], "base64").toString("utf8"));
    const challenge = () => res.set("WWW-Authenticate", 'Basic realm="CRM reporting"').sendStatus(401);
    if (!credential) { challenge(); return; }
    const db = await getDb();
    if (!db) { res.sendStatus(503); return; }
    const [connection] = await db.select().from(crmWorkspaceState).where(eq(crmWorkspaceState.id, connectionId));
    const hash = connection?.state?.hash;
    if (typeof hash !== "string" || !/^[0-9a-f]{64}$/.test(hash) || !timingSafeEqual(digest(credential[1]), Buffer.from(hash, "hex"))) {
      challenge(); return;
    }
    const [row] = await db.select({ state: crmWorkspaceState.state }).from(crmWorkspaceState).where(eq(crmWorkspaceState.id, 1));
    const quotes = (row?.state as Partial<WorkspaceState> | undefined)?.quotations ?? [];
    if (dataset === "quotations") {
      res.json(quotes.map(q => ({
        quoteId: q.id, number: q.number, customer: q.customer, status: q.status, currency: q.currency,
        createdAt: q.createdAt, ...calculateQuoteTotals(q),
      }))); return;
    }
    res.json(quotes.flatMap(q => q.items.map(item => {
      const rate = Number.isFinite(q.fxRate) && q.fxRate > 0 ? q.fxRate : 1;
      const totals = calculateQuoteTotals({ ...q, items: [item] });
      return { quoteId: q.id, itemId: item.id, sku: item.sku, description: item.description,
        currency: q.currency, quantity: item.quantity, unitPrice: quoteUnitPrice(item, rate),
        lineAmount: quoteLineTotal(item, rate), shippingTotal: quoteShippingTotal(item),
        discountAmount: totals.discountAmount, taxAmount: totals.taxAmount, total: totals.total };
    })));
  }));
}
