"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { WorkspaceState } from "@shared/quotes";
import { isWebLink, parsePortalList, portalCheckDue, tenderStatus, type TenderPortal, type TenderRecord } from "@shared/tendering";

type Props = {
  state: WorkspaceState;
  canWrite: boolean;
  isAdmin: boolean;
  saved:boolean;
  onRefresh:()=>Promise<boolean|undefined>;
  updateState: (updater: (current: WorkspaceState) => WorkspaceState) => void;
};

const input = "block w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-[#183561]";
const button = "rounded-lg bg-[#183561] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
const blank = (): TenderRecord => ({
  id: "", portalId: "", title: "", reference: "", url: "", publishedAt: "", closesAt: "",
  status: "Unknown", notes: "", addedAt: "",
});

export default function TenderingView({ state, canWrite, isAdmin, saved, onRefresh, updateState }: Props) {
  const [tab, setTab] = useState<"tenders" | "portals">("tenders");
  const [filter, setFilter] = useState<"Today" | "Active" | "Expired" | "All">("Today");
  const [draft, setDraft] = useState<TenderRecord | null>(null);
  const [portalName, setPortalName] = useState("");
  const [portalUrl, setPortalUrl] = useState("");
  const [imported, setImported] = useState<Array<Pick<TenderPortal, "name" | "url">>>([]);
  const [notice, setNotice] = useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  async function check() {
    setBusy(true);
    try {
      const res=await fetch("/api/tender-check",{method:"POST",headers:{"X-CRM-Action":"review"}});
      const status=await res.json().catch(()=>({}));
      if(res.ok){
        const refreshed=await onRefresh();
        setFilter("Today");setTab("tenders");
        setMessage(refreshed?"Review finished. See each portal for access status.":"Review finished. Save pending changes before refreshing.");
        return;
      }
      setMessage(res.status===429?"A check has already started. Try later.":status.reason || "Check failed ("+res.status+").");
    } catch { setMessage("Could not reach the checker."); }
    finally {setBusy(false);}
  }
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(timer); }, []);
  const privateIds=["daily-ariba","daily-kpcl","daily-wq2","daily-halfaya"];
  const daily=state.tenderPortals.filter(p=>p.id.startsWith("daily-"));
  const verified=daily.filter(p=>privateIds.includes(p.id)&&p.lastAttempt&&p.lastAttempt===p.lastCheckedAt&&p.checkResult?.startsWith("Private list"));
  const scheduled=daily.map(p=>p.lastScheduledAt??"").sort().at(-1);
  const baghdad=(stamp:string)=>new Date(stamp).toLocaleString("en-GB",{timeZone:"Asia/Baghdad",dateStyle:"short",timeStyle:"short"});
  const due = state.tenderPortals.filter(portal => portalCheckDue(portal, now));
  const day = (value: string) => {
    const date = new Date(value.length === 10 ? value + "T12:00:00+03:00" : value);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-CA",{timeZone:"Asia/Baghdad"});
  };
  const rows = state.tenders.filter(tender => {
    const status = tenderStatus(tender, now);
    if (filter === "Today") return [tender.addedAt,tender.updatedAt,tender.publishedAt].some(d=>d && day(d)===day(new Date(now).toISOString()));
    return filter === "All" || status === filter;
  }).sort((a, b) => (b.publishedAt || b.addedAt).localeCompare(a.publishedAt || a.addedAt));

  function saveTender(event: FormEvent) {
    event.preventDefault();
    if (!draft || !canWrite || !draft.title.trim() || (draft.url && !isWebLink(draft.url))) return;
    const record = { ...draft, title: draft.title.trim(), id: draft.id || crypto.randomUUID(), addedAt: draft.addedAt || new Date().toISOString() };
    updateState(current => ({ ...current, tenders: draft.id ? current.tenders.map(t => t.id === draft.id ? record : t) : [...current.tenders, record] }));
    setDraft(null); setFilter("All");
  }
  function addPortal(event: FormEvent) {
    event.preventDefault();
    if (!canWrite || !portalName.trim() || !isWebLink(portalUrl.trim())) return;
    const portal = { id: crypto.randomUUID(), name: portalName.trim(), url: portalUrl.trim() };
    updateState(current => ({ ...current, tenderPortals: current.tenderPortals.some(p => p.url === portal.url) ? current.tenderPortals : [...current.tenderPortals, portal] }));
    setPortalName(""); setPortalUrl("");
  }
  function saveImport() {
    if (!canWrite) return;
    updateState(current => {
      const existing = new Set(current.tenderPortals.map(p => p.url));
      const additions = imported.filter(p => !existing.has(p.url)).map(p => ({ ...p, id: crypto.randomUUID() }));
      return { ...current, tenderPortals: [...current.tenderPortals, ...additions] };
    });
    setImported([]); setNotice("Portal list imported.");
  }

  return <div className="space-y-4">
    <div className="rounded-xl border border-line bg-white p-5">
      <h2 className="text-lg font-semibold text-[#183561]">Tendering</h2>
      <p className="mt-1 text-sm text-muted">Track tender opportunities, deadlines and portal reviews.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button onClick={() => setTab("tenders")} className={tab === "tenders" ? button : "rounded-lg border border-line px-4 py-2 text-sm"}>Tenders</button>
        <button onClick={() => setTab("portals")} className={tab === "portals" ? button : "rounded-lg border border-line px-4 py-2 text-sm"}>Portals · {state.tenderPortals.length}</button>
      </div>
      <p className="mt-3 text-sm text-muted">{due.length} portal{due.length === 1 ? "" : "s"} due for review. Daily portal reviews are scheduled for 08:00 Baghdad time. Confirm potential IT matches and deadlines in the original portal.</p>
    </div>
    <div className="rounded-xl border border-line bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Daily portal checks</h3>
      {isAdmin && <button className={button} disabled={busy||!saved} onClick={check}>{busy?"Checking…":"Check now"}</button>}</div>
      <div className="my-2 flex flex-wrap gap-x-4 gap-y-1 text-xs"><strong>{verified.length} of 4 private lists verified</strong><span>{scheduled?"Last scheduled run "+baghdad(scheduled)+" Baghdad":"Awaiting the next recorded scheduled run"}</span></div>
      {message && <p className="text-sm" role="status">{message}</p>}
      {!state.tenderPortals.some(p=>p.id.startsWith("daily-")) && <p className="text-sm">No automated review recorded yet.</p>}
      <details className="mt-2"><summary className="cursor-pointer text-sm">Portal results · {state.tenderPortals.filter(p=>p.lastAttempt && p.lastAttempt===p.lastCheckedAt).length} checked · {state.tenderPortals.filter(p=>p.lastAttempt && p.lastAttempt!==p.lastCheckedAt).length} need review</summary>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">{state.tenderPortals.filter(p=>p.id.startsWith("daily-")).map(p=>
        <div key={p.id} className="min-w-0 rounded-lg bg-slate-50 p-3 text-sm">
          <a className="font-semibold text-blue-800 underline" href={isWebLink(p.url)?p.url:undefined} target="_blank" rel="noreferrer">{p.name}</a>
          <p className="my-1 text-xs font-medium">{privateIds.includes(p.id)?"Private account":"Public board"}</p>
          <p>{p.checkResult}</p>
          {p.lastAttempt && <p className="text-xs text-muted">{p.lastRunMode==="scheduled"?"Scheduled":"Last attempt"} · {baghdad(p.lastAttempt)} Baghdad</p>}
          {p.lastCheckedAt && p.lastAttempt!==p.lastCheckedAt && <p className="text-xs text-muted">Last confirmed check {baghdad(p.lastCheckedAt)}</p>}
          {canWrite && <button className="mt-1 text-xs text-blue-800 underline" onClick={()=>{setTab("tenders");setDraft({...blank(),portalId:p.id,url:p.url});}}>Add a tender from this portal</button>}
          {p.paused && <p className="text-amber-800">Paused to protect your account. {isAdmin && <button className="underline" onClick={()=>updateState(s=>({...s,tenderPortals:s.tenderPortals.map(row=>row.id===p.id?{...row,paused:false,checkResult:"Retry scheduled"}:row)}))}>Resume after review</button>}</p>}
        </div>)}</div></details>
    </div>
    {tab === "tenders" && <div className="rounded-xl border border-line bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">{(["Today", "Active", "Expired", "All"] as const).map(value => <button key={value} onClick={() => setFilter(value)} className={filter === value ? button : "rounded-lg border border-line px-3 py-2 text-sm"}>{value==="Today"?"New or updated today":value}</button>)}</div>
        {canWrite && <button className={button} onClick={() => setDraft(blank())}>Add tender</button>}
      </div>
      {draft && <form onSubmit={saveTender} className="mt-4 grid gap-3 rounded-lg bg-[#f2f2f2] p-4 sm:grid-cols-2">
        <label className="text-xs">Tender title<input required className={input} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })}/></label>
        <label className="text-xs">Reference<input className={input} value={draft.reference} onChange={e => setDraft({ ...draft, reference: e.target.value })}/></label>
        <label className="text-xs">Portal<select className={input} value={draft.portalId} onChange={e => setDraft({ ...draft, portalId: e.target.value })}><option value="">Select portal</option>{state.tenderPortals.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="text-xs">Tender link<input type="url" className={input} value={draft.url} onChange={e => setDraft({ ...draft, url: e.target.value })}/></label>
        <label className="text-xs">Published date<input type="date" className={input} value={draft.publishedAt} onChange={e => setDraft({ ...draft, publishedAt: e.target.value })}/></label>
        <label className="text-xs">Closing date<input type="date" className={input} value={draft.closesAt} onChange={e => setDraft({ ...draft, closesAt: e.target.value })}/></label>
        <label className="text-xs">Status<select className={input} value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value as TenderRecord["status"] })}>{["Unknown", "Active", "Upcoming", "Closed"].map(s => <option key={s}>{s}</option>)}</select></label>
        <label className="text-xs">Notes<input className={input} value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })}/></label>
        <div className="flex gap-2"><button className={button}>Save tender</button><button type="button" onClick={() => setDraft(null)} className="px-3 text-sm">Cancel</button></div>
      </form>}
      <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm">
        <thead className="border-b border-line text-xs text-muted"><tr><th className="py-2">Tender</th><th>Portal</th><th>Published</th><th>Closes</th><th>Status</th><th/></tr></thead>
        <tbody>{rows.map(t => <tr key={t.id} className="border-b border-line">
          <td className="py-3 pr-3 font-medium">{isWebLink(t.url) ? <a href={t.url} target="_blank" rel="noreferrer" className="text-[#0f4ba3] underline">{t.title}</a> : t.title}<span className="block text-xs text-muted">{t.reference}</span></td>
          <td>{state.tenderPortals.find(p => p.id === t.portalId)?.name || "—"}</td><td>{t.publishedAt || "—"}</td><td>{t.closesAt || "Unconfirmed"} {t.closingTime && <span className="block text-xs">{t.closingTime} Baghdad</span>}</td>
          <td><span className="rounded bg-[#f2f2f2] px-2 py-1 text-xs">{tenderStatus(t, now)}</span></td>
          <td>{canWrite && <button className="px-2 text-xs text-[#0f4ba3] underline" onClick={() => setDraft(t)}>Edit</button>}</td>
        </tr>)}</tbody>
      </table>{!rows.length && <p className="py-5 text-sm text-muted">No tenders in this view yet.</p>}</div>
    </div>}
    {tab === "portals" && <div className="rounded-xl border border-line bg-white p-5">
      <h3 className="font-semibold text-[#183561]">Tender portals</h3>
      {canWrite && <>
        <label className="mt-3 block text-sm">Import portal list (.txt, tab-separated)<input type="file" accept=".txt,.tsv" className="mt-1 block text-xs" onChange={async e => {
          const file = e.target.files?.[0]; if (!file) return;
          const parsed = parsePortalList(await file.text()); setImported(parsed);
          setNotice(parsed.length ? "Review the portal names and links before importing. Passwords are ignored." : "No matching portal rows found.");
          e.target.value = "";
        }}/></label>
        {imported.length > 0 && <div className="mt-2"><p className="text-xs text-muted">{imported.length} portals ready to import</p><button className={button} onClick={saveImport}>Import portals</button></div>}
        <form onSubmit={addPortal} className="mt-4 flex flex-wrap items-end gap-2">
          <label className="flex-1 text-xs">Company<input required className={input} value={portalName} onChange={e => setPortalName(e.target.value)}/></label>
          <label className="flex-1 text-xs">Portal URL<input required type="url" className={input} value={portalUrl} onChange={e => setPortalUrl(e.target.value)}/></label>
          <button className={button}>Add portal</button>
        </form>
      </>}
      {notice && <p role="status" className="mt-2 text-xs text-muted">{notice}</p>}
      <div className="mt-4 divide-y divide-line">{state.tenderPortals.map(portal => <div key={portal.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
        <a href={isWebLink(portal.url) ? portal.url : undefined} target="_blank" rel="noreferrer" className="flex-1 font-medium text-[#0f4ba3] underline">{portal.name}</a>
        <span className="text-xs text-muted">{portalCheckDue(portal, now) ? "Review due" : "Checked " + new Date(portal.lastCheckedAt!).toLocaleString()}</span>
        {canWrite && <button className="rounded border border-line px-2 py-1 text-xs" onClick={() => updateState(current => ({ ...current, tenderPortals: current.tenderPortals.map(p => p.id === portal.id ? { ...p, lastCheckedAt: new Date().toISOString() } : p) }))}>Mark checked</button>}
      </div>)}</div>
    </div>}
    <p className="text-xs text-muted">Only configured accounts are checked automatically. Other portals, inbox invitations and verification challenges need manual review.</p>
  </div>;
}
