export interface TenderPortal {
  id: string;
  name: string;
  url: string;
  lastCheckedAt?: string;
  lastAttempt?: string;
  lastRunMode?: "scheduled" | "manual";
  lastScheduledAt?: string;
  checkResult?: string;
  paused?: boolean;
}

export interface TenderRecord {
  id: string;
  portalId: string;
  title: string;
  reference: string;
  url: string;
  publishedAt: string;
  closesAt: string;
  closingTime?:string;
  updatedAt?:string;
  status: "Active" | "Upcoming" | "Closed" | "Unknown";
  notes: string;
  addedAt: string;
}

export const TENDER_CHECK_INTERVAL = 24 * 60 * 60 * 1000;

export function tenderStatus(tender: TenderRecord, now = Date.now()) {
  const deadline = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(tender.closesAt) ? tender.closesAt + "T" + (tender.closingTime ? tender.closingTime+":00" : "23:59:59") + "+03:00" : tender.closesAt);
  if (Number.isFinite(deadline) && deadline < now) return "Expired";
  const published = Date.parse(tender.publishedAt);
  if (Number.isFinite(published) && published > now) return "Upcoming";
  return tender.status;
}

export function portalCheckDue(portal: TenderPortal, now = Date.now()) {
  const last = Date.parse(portal.lastCheckedAt ?? "");
  return !Number.isFinite(last) || now - last >= TENDER_CHECK_INTERVAL;
}

export function isWebLink(value: string) {
  try { const url = new URL(value); return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password; }
  catch { return false; }
}

// Only the company and portal link are imported. Other columns are ignored.
export function parsePortalList(content: string): Array<Pick<TenderPortal, "name" | "url">> {
  const lines = content.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
  const header = (lines.shift() ?? "").split("\t").map(cell => cell.trim().toLowerCase());
  const nameIndex = header.indexOf("company name");
  const linkIndex = header.indexOf("direct link to portal");
  const portalIndex = header.indexOf("portal");
  if (nameIndex < 0 || (linkIndex < 0 && portalIndex < 0)) return [];
  const seen = new Set<string>();
  return lines.flatMap(line => {
    const cells = line.split("\t");
    const name = cells[nameIndex]?.trim() ?? "";
    const url = [cells[linkIndex], cells[portalIndex]].map(cell => cell?.trim() ?? "").find(isWebLink) ?? "";
    if (!name || !url || seen.has(url)) return [];
    const clean = new URL(url).hostname==="service.ariba.com" ? "https://service.ariba.com/Sourcing.aw/" : url;
    if (seen.has(clean)) return [];
    seen.add(clean);
    return [{ name, url:clean }];
  });
}
