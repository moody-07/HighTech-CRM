"use client";

import { useEffect, useState } from "react";

const settingsUrl = "/api/crm/admin/power-bi";
const datasets = {
  Quotations: {
    path: "quotations",
    schema: "quoteId=nullable text, number=nullable text, customer=nullable text, status=nullable text, currency=nullable text, createdAt=nullable text, costSubtotal=nullable number, markupAmount=nullable number, subtotal=nullable number, shippingTotal=nullable number, discountAmount=nullable number, taxAmount=nullable number, total=nullable number",
  },
  "Quotation lines": {
    path: "quotation-lines",
    schema: "quoteId=nullable text, itemId=nullable text, sku=nullable text, description=nullable text, currency=nullable text, quantity=nullable number, unitPrice=nullable number, lineAmount=nullable number, shippingTotal=nullable number, discountAmount=nullable number, taxAmount=nullable number, total=nullable number",
  },
} as const;

export default function PowerBiConnection() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [dataset, setDataset] = useState<keyof typeof datasets>("Quotations");
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    let active = true;
    setOrigin(window.location.origin);
    fetch(settingsUrl, { cache: "no-store" }).then(async response => {
      if (!response.ok) throw Error();
      const data = await response.json();
      if (active) setEnabled(data.enabled);
    }).catch(() => { if (active) setNotice("Connection status unavailable. Reload this page to retry."); });
    return () => { active = false; };
  }, []);

  async function change(action: "generate" | "revoke") {
    if (enabled && !window.confirm(action === "revoke" ? "Disable Power BI refresh for this CRM?" : "Replace the password? Update your Power BI credentials afterwards.")) return;
    setBusy(true);
    try {
      const response = await fetch(settingsUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
      if (!response.ok) throw Error();
      const data = await response.json();
      setEnabled(data.enabled);
      setPassword(data.password || "");
      setNotice(data.enabled ? "Copy the password now. It is shown once." : "Reporting access revoked.");
    } catch { setNotice("Could not confirm the change. Reload to check connection status."); }
    finally { setBusy(false); }
  }
  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); setNotice(label + " copied."); }
    catch { setNotice("Select the field and copy it manually."); }
  }
  const table = datasets[dataset];
  const query = `let
    Rows = Json.Document(Web.Contents("${origin}/api/reporting/${table.path}")),
    Result = Table.FromRecords(Rows, type table [${table.schema}], MissingField.UseNull)
in
    Result`;
  const button = "rounded-md border border-line bg-white px-3 py-1.5 text-xs font-medium disabled:opacity-50";
  return <section className="mb-4 rounded-xl border border-line bg-white p-5 text-sm text-[#183561]">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Power BI reporting</h2>
      <span className="rounded bg-[#eef2f8] px-2 py-1 text-xs">{enabled === null ? "Checking access" : enabled ? "Reporting access enabled" : "Reporting access disabled"}</span></div>
    <div className="mt-4 grid gap-5 lg:grid-cols-2">
      <div><h3 className="font-semibold">1. Create reporting credentials</h3>
        <p className="my-2 text-xs">This read-only connection provides saved quotations and line items, including costs and profit.</p>
        <button className={button} disabled={busy || enabled === null} onClick={() => change("generate")}>{enabled ? "Replace password" : "Generate password"}</button>
        {enabled && <button className={button + " ml-2"} disabled={busy} onClick={() => change("revoke")}>Revoke access</button>}
        <p className="mt-3 text-xs">Basic username <code>powerbi</code> <button className={button} onClick={() => copy("powerbi", "Username")}>Copy username</button></p>
        {password && <div className="mt-2"><input className="max-w-full rounded border p-1 font-mono text-xs" readOnly type="password" aria-label="Generated reporting password" value={password} onFocus={e => e.target.select()}/> <button className={button} onClick={() => copy(password, "Password")}>Copy password</button></div>}
      </div>
      <div><h3 className="font-semibold">2. Connect in Power BI online</h3>
        <p className="my-2 text-xs">Select Create → Get data in <a className="font-semibold underline" href="https://app.powerbi.com/" target="_blank" rel="noopener noreferrer">Power BI online</a>. Search for Blank query, paste the copied query into the editor, then continue. Under Configure connection, choose Basic, enter the reporting username and password, and connect.</p>
        <label className="text-xs">Table <select className="rounded border p-1" value={dataset} onChange={e => setDataset(e.target.value as keyof typeof datasets)}>{Object.keys(datasets).map(name => <option key={name}>{name}</option>)}</select></label>
        <button className={button + " ml-2"} onClick={() => copy(query, "Power Query")}>Copy Power Query</button>
        <textarea aria-label="Power Query" readOnly value={query} rows={3} className="mt-2 w-full rounded border bg-slate-50 p-2 font-mono text-xs" onFocus={e => e.target.select()}/>
      </div>
    </div>
    <p className="mt-4 text-xs">For item analysis, import both tables and relate Quotations[quoteId] to Quotation lines[quoteId] (one to many). Choose Create a report and save it in your workspace. Run Refresh now on the semantic model before scheduling refresh.</p>
    <p className="mt-2 text-xs" role="status">{notice}</p>
  </section>;
}
