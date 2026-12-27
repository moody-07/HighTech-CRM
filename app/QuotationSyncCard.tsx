"use client";
import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Database } from "lucide-react";

type Status = { configured: boolean; threshold: number; debounceMs: number; pending: number; failed: number; lastDeliveredAt: string | null; lastError: string | null };

export default function QuotationSyncCard({ isAdmin }: { isAdmin: boolean }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/crm/quotation-sync", { cache: "no-store", credentials: "include" });
      if (!response.ok) throw new Error("Synchronization status unavailable");
      setStatus(await response.json() as Status); setError("");
    } catch { setError("Synchronization status unavailable."); }
  }, []);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    return () => clearInterval(timer);
  }, [refresh]);
  const retry = async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/crm/quotation-sync", { method: "POST", credentials: "include", headers: { "x-crm-action": "retry-quotation-sync" } });
      if (!response.ok) throw new Error("Unable to retry");
      await refresh();
    } catch { setError("Unable to retry pending quotations."); }
    finally { setBusy(false); }
  };
  return <section className="mb-4 rounded-xl border border-line bg-white p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#eef2f8] text-[#183561]"><Database size={19}/></span>
        <div><h2 className="text-sm font-semibold text-[#183561]">SharePoint Sales Hub · Quotations</h2>
          <p className="mt-1 text-[11px] text-muted">New quotations synchronize immediately. Updates synchronize after 3 saved changes or 3 seconds of inactivity.</p></div>
      </div>
      <span className={`rounded-full px-3 py-1 text-[10px] font-medium ${status?.configured ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-700"}`}>{status ? status.configured ? "Connected" : "Endpoint not configured" : "Checking…"}</span>
    </div>
    <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
      {[["Update threshold", status?.threshold ?? 3], ["Idle delay", "3 s"], ["Pending", status?.pending ?? "—"], ["Failed / retrying", status?.failed ?? "—"]].map(([label,value]) => <div key={label} className="rounded-lg border border-line p-3"><p className="text-[10px] text-muted">{label}</p><p className="mt-1 text-lg font-semibold text-[#183561]">{value}</p></div>)}
    </div>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
      <p className="text-[10px] text-muted">Last accepted by Power Automate: {status?.lastDeliveredAt ? new Date(status.lastDeliveredAt).toLocaleString("en-GB", { timeZone: "Asia/Baghdad" }) : "Not yet recorded"}</p>
      {isAdmin && <button type="button" onClick={() => void retry()} disabled={busy || !status?.configured || !status.pending} className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-[11px] font-medium text-[#183561] disabled:opacity-40"><RefreshCw size={13}/>{busy ? "Retrying…" : "Retry pending now"}</button>}
    </div>
    {(error || status?.lastError) && <p role="status" className="mt-2 rounded-md bg-amber-50 p-2 text-[11px] text-amber-800">{error || status?.lastError}</p>}
    <p className="mt-2 text-[10px] text-muted">Only changed quotation snapshots are sent. The flow must upsert by the permanent CRM quotation ID. The endpoint is stored securely on the server.</p>
  </section>;
}
