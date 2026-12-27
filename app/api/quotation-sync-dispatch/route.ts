import { timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { quotationSyncConfigured, runQuotationSync } from "../../../server/quotationSync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Internal worker dispatch, used only if the legacy Pages Router context does
// not expose a request-lifetime hook. No business data or endpoint is accepted.
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ ok: false }, { status: 503 });
  const expected = Buffer.from("Bearer " + secret);
  const supplied = Buffer.from(req.headers.get("authorization") ?? "");
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied))
    return Response.json({ ok: false }, { status: 401 });
  if (!quotationSyncConfigured()) return Response.json({ ok: false }, { status: 503 });
  after(async () => {
    try { await runQuotationSync(); }
    catch { console.error("[Quotation sync] Dispatch worker failed; pending jobs retained"); }
  });
  return Response.json({ ok: true }, { status: 202, headers: { "Cache-Control": "no-store" } });
}
