"use client";

import { startLogin } from "@/const";
import { calculateQuoteTotals, quoteLineTotal, quoteUnitPrice } from "@shared/quoteMath";
import {
  cloneDefaultWorkspaceState,
  DEFAULT_EXPORT_FIELDS,
  type ActivityKind,
  type CurrencyCode,
  type Opportunity,
  type Product,
  type QuoteActivity,
  type QuoteItem,
  type Quotation,
  type WorkspaceState,
} from "@shared/quotes";
import {
  Activity, ArrowDownToLine, ArrowLeft, ArrowRight, BadgeCheck, Bell, Building2, Calculator,
  CalendarDays, Check, CheckCircle2, ChevronDown, ChevronRight, CircleDollarSign, ClipboardList,
  Cloud, ContactRound, Download, FileSpreadsheet, FileText, Filter, Globe2, LayoutDashboard,
  Link2, ListFilter, LockKeyhole, Mail, MessageSquare, MoreHorizontal, Package, Pencil,
  Phone, Plus, RefreshCw, Search, Send, Settings2, ShieldCheck, SlidersHorizontal, Sparkles,
  UserRound, Users, X, Zap,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";

type ApiEnvelope = {
  state: WorkspaceState;
  revision: number;
  persistent: boolean;
  canWrite: boolean;
  isAdmin: boolean;
  powerAutomateConfigured?: boolean;
  user: { name?: string | null; email?: string | null; role?: string | null; teamRole?: string | null } | null;
};

type Section = "overview" | "opportunities" | "quotations" | "products" | "contacts" | "integrations" | "settings";
const NAV: Array<{ id: Section; label: string; icon: typeof LayoutDashboard }> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "opportunities", label: "Opportunities", icon: Activity },
  { id: "quotations", label: "Quotations", icon: FileText },
  { id: "products", label: "Products", icon: Package },
  { id: "contacts", label: "Contacts", icon: Users },
];
const CURRENCIES: CurrencyCode[] = ["USD", "IQD", "EUR", "GBP"];
const EXAMPLE_CUSTOMERS = [
  { name: "Northstar Logistics", address: "Northstar Logistics\nAccounts Payable\nBaghdad, Iraq", shipping: "Northstar Logistics\nWarehouse 3, Erbil\nIraq" },
  { name: "Al Noor Distribution", address: "Al Noor Distribution\nFinance Office\nBaghdad, Iraq", shipping: "Al Noor Distribution\nMain Warehouse\nErbil, Iraq" },
  { name: "Cedar Health Group", address: "Cedar Health Group\nFinance Department\nBaghdad, Iraq", shipping: "Cedar Health Group\nMain clinic, Baghdad\nIraq" },
  { name: "Kayan Energy Services", address: "Kayan Energy Services\nAccounts Payable\nBasra, Iraq", shipping: "Kayan Energy Services\nOperations site\nBasra, Iraq" },
];
const EXAMPLE_CONTACTS = [
  { name: "Samira Hasan", email: "samira@northstar.example", company: "Northstar Logistics" },
  { name: "Omar Khalid", email: "omar@alnoor.example", company: "Al Noor Distribution" },
  { name: "Lina Faris", email: "lina@cedarhealth.example", company: "Cedar Health Group" },
  { name: "Tariq Nasser", email: "tariq@kayan.example", company: "Kayan Energy Services" },
];
const inputClass = "h-9 w-full rounded-lg border border-line bg-white px-3 text-[13px] outline-none transition focus:border-[#7ca99b] focus:ring-2 focus:ring-[#e4f0eb]";
const selectClass = `${inputClass} pr-8`;
const textAreaClass = "min-h-[74px] w-full resize-y rounded-lg border border-line bg-white px-3 py-2 text-[13px] leading-5 outline-none transition focus:border-[#7ca99b] focus:ring-2 focus:ring-[#e4f0eb]";

function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
function money(value: number, currency: CurrencyCode = "USD") {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: currency === "IQD" ? 0 : 2 }).format(Number.isFinite(value) ? value : 0);
  } catch {
    return `${currency} ${Number(value || 0).toLocaleString()}`;
  }
}
function shortDate(value: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value));
}
function relativeTime(value: string) {
  const days = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 86400000));
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return `${days} days ago`;
}
function humanRole(user: ApiEnvelope["user"]) {
  if (!user) return "Guest";
  if (user.role === "admin" || user.teamRole === "owner" || user.teamRole === "admin") return "Admin";
  return user.email || user.name || "Workspace member";
}
function classNames(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(" ");
}

function Modal({ title, description, children, onClose, wide = false }: { title: string; description?: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#121a18]/35 p-3 backdrop-blur-[2px]" onMouseDown={e => { if (e.currentTarget === e.target) onClose(); }}>
      <section role="dialog" aria-modal="true" className={classNames("max-h-[92vh] w-full overflow-y-auto rounded-2xl border border-line bg-panel shadow-2xl", wide ? "max-w-4xl" : "max-w-xl")}>
        <header className="flex items-start justify-between border-b border-line px-6 py-5">
          <div><h2 className="text-[17px] font-semibold tracking-tight">{title}</h2>{description && <p className="mt-1 text-[12px] text-muted">{description}</p>}</div>
          <button onClick={onClose} className="rounded-md p-1.5 text-muted hover:bg-canvas" aria-label="Close"><X size={17} /></button>
        </header>
        <div className="px-6 py-5">{children}</div>
      </section>
    </div>
  );
}
function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="block min-w-0"><span className="mb-1.5 block text-[11px] font-medium text-[#606d78]">{label}</span>{children}{hint && <span className="mt-1 block text-[10px] leading-4 text-muted">{hint}</span>}</label>;
}
function StatusPill({ children, tone = "gray" }: { children: ReactNode; tone?: "gray" | "green" | "amber" | "blue" | "red" }) {
  const tones = { gray: "bg-[#f1f3f5] text-[#616b76]", green: "bg-[#e8f4ee] text-[#36745a]", amber: "bg-[#fbf2df] text-[#9d7320]", blue: "bg-[#e9f0f8] text-[#4e6d8d]", red: "bg-[#fae8e7] text-[#b24c44]" };
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-medium ${tones[tone]}`}>{children}</span>;
}
function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-line bg-panel ${className}`}>{children}</section>;
}
function SectionHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: ReactNode }) {
  return <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><div>{eyebrow && <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[.15em] text-[#698477]">{eyebrow}</p>}<h1 className="text-[24px] font-semibold tracking-[-.04em] text-ink">{title}</h1>{description && <p className="mt-1 text-[12px] text-muted">{description}</p>}</div>{actions}</div>;
}
function ActionButton({ children, onClick, icon: Icon, variant = "primary", disabled = false }: { children: ReactNode; onClick?: () => void; icon?: typeof Plus; variant?: "primary" | "secondary" | "ghost"; disabled?: boolean }) {
  const classes = variant === "primary" ? "border-[#315e53] bg-[#315e53] text-white hover:bg-[#284e45]" : variant === "secondary" ? "border-line bg-white text-[#27352f] hover:bg-[#f8faf9]" : "border-transparent bg-transparent text-[#67737d] hover:bg-[#f1f4f2]";
  return <button type="button" disabled={disabled} onClick={onClick} className={`inline-flex h-9 items-center justify-center gap-2 rounded-lg border px-3.5 text-[12px] font-medium transition disabled:cursor-not-allowed disabled:opacity-45 ${classes}`}>{Icon && <Icon size={14} strokeWidth={1.8} />}{children}</button>;
}

export default function CRMWorkspace() {
  const pathname = usePathname();
  const router = useRouter();
  const section = (pathname?.split("/").filter(Boolean)[0] as Section | undefined) ?? "overview";
  const [state, setState] = useState<WorkspaceState>(cloneDefaultWorkspaceState);
  const [revision, setRevision] = useState(0);
  const [ready, setReady] = useState(false);
  const [persistent, setPersistent] = useState(false);
  const [canWrite, setCanWrite] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [powerAutomateConfigured, setPowerAutomateConfigured] = useState(false);
  const [user, setUser] = useState<ApiEnvelope["user"]>(null);
  const [saveStatus, setSaveStatus] = useState("Loading workspace…");
  const [search, setSearch] = useState("");
  const [selectedQuoteId, setSelectedQuoteId] = useState<string | null>(null);
  const [createOpportunityOpen, setCreateOpportunityOpen] = useState(false);
  const [createQuoteOpen, setCreateQuoteOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [productOpen, setProductOpen] = useState(false);
  const [opportunityDraft, setOpportunityDraft] = useState({ title: "", company: "", contact: "", amount: "", currency: "USD" as CurrencyCode });
  const [quoteDraft, setQuoteDraft] = useState({ opportunityId: "", customer: "Northstar Logistics", contact: "Samira Hasan", currency: "USD" as CurrencyCode, fxRate: "1", taxPercent: "0", validUntil: "2027-01-17", billTo: EXAMPLE_CUSTOMERS[0].address, shipTo: EXAMPLE_CUSTOMERS[0].shipping });
  const [activityDraft, setActivityDraft] = useState({ kind: "note" as ActivityKind, title: "", body: "" });
  const [productDraft, setProductDraft] = useState({ sku: "", name: "", category: "Services", description: "", unitCost: "0" });
  const [memberDraft, setMemberDraft] = useState("");
  const [settingsTab, setSettingsTab] = useState<"workspace" | "documents" | "members">("workspace");
  const [integrationNotice, setIntegrationNotice] = useState("");
  const lastSavedRef = useRef("");
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshWorkspace = useCallback(async () => {
    setSaveStatus("Loading workspace…");
    try {
      const response = await fetch("/api/crm/state", { cache: "no-store", credentials: "same-origin" });
      if (!response.ok) throw new Error("Workspace unavailable");
      const data = await response.json() as ApiEnvelope;
      setState(data.state);
      setRevision(data.revision);
      setPersistent(data.persistent);
      setCanWrite(data.canWrite);
      setIsAdmin(data.isAdmin);
      setPowerAutomateConfigured(Boolean(data.powerAutomateConfigured));
      setUser(data.user);
      lastSavedRef.current = JSON.stringify(data.state);
      setSaveStatus(data.persistent ? (data.canWrite ? "All changes saved" : "Read-only preview") : "Demo data · database setup required");
    } catch {
      setPersistent(false);
      setCanWrite(false);
      setSaveStatus("Demo data · could not reach the CRM service");
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => { void refreshWorkspace(); }, [refreshWorkspace]);

  useEffect(() => {
    if (!ready || !canWrite || !persistent) return;
    const serialized = JSON.stringify(state);
    if (serialized === lastSavedRef.current) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    setSaveStatus("Unsaved changes");
    saveTimer.current = setTimeout(async () => {
      try {
        const response = await fetch("/api/crm/state", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ revision, state }),
        });
        if (!response.ok) {
          const error = await response.json().catch(() => ({})) as { error?: string };
          setSaveStatus(response.status === 409 ? "A teammate changed the workspace · reload" : error.error || "Unable to save");
          return;
        }
        const result = await response.json() as { revision: number };
        lastSavedRef.current = serialized;
        setRevision(result.revision);
        setSaveStatus("All changes saved");
      } catch {
        setSaveStatus("Unable to save · check your connection");
      }
    }, 550);
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current); };
  }, [state, revision, ready, canWrite, persistent]);

  const updateState = useCallback((updater: (current: WorkspaceState) => WorkspaceState) => {
    setState(current => updater(current));
  }, []);
  const selectedQuote = state.quotations.find(quote => quote.id === selectedQuoteId) ?? null;
  const updateQuote = (quoteId: string, updater: (quote: Quotation) => Quotation) => updateState(current => ({ ...current, quotations: current.quotations.map(quote => quote.id === quoteId ? updater(quote) : quote) }));
  const sectionLabel = NAV.find(item => item.id === section)?.label ?? (section === "settings" ? "Workspace settings" : section === "integrations" ? "Integrations" : "Overview");
  const navigate = (next: Section) => { setSelectedQuoteId(null); router.push(next === "overview" ? "/" : `/${next}`); };
  const signIn = () => { try { startLogin(); } catch { setSaveStatus("Sign-in is not configured for this project yet"); } };

  const saveOpportunity = (event: FormEvent) => {
    event.preventDefault();
    if (!opportunityDraft.title.trim()) return;
    const created: Opportunity = {
      id: newId(), title: opportunityDraft.title.trim(), company: opportunityDraft.company.trim(), contact: opportunityDraft.contact.trim(), stage: "New", amount: Math.max(0, Number(opportunityDraft.amount) || 0), currency: opportunityDraft.currency, owner: user?.name || user?.email || "Workspace owner", source: "manual", updatedAt: new Date().toISOString(),
    };
    updateState(current => ({ ...current, opportunities: [created, ...current.opportunities] }));
    setOpportunityDraft({ title: "", company: "", contact: "", amount: "", currency: "USD" });
    setCreateOpportunityOpen(false);
  };

  const saveQuotation = (event: FormEvent) => {
    event.preventDefault();
    const opportunity = state.opportunities.find(item => item.id === quoteDraft.opportunityId);
    const customer = EXAMPLE_CUSTOMERS.find(item => item.name === quoteDraft.customer);
    const contact = EXAMPLE_CONTACTS.find(item => item.name === quoteDraft.contact);
    const number = `QT-${new Date().getFullYear()}-${String(state.quotations.length + 19).padStart(3, "0")}`;
    const created: Quotation = {
      id: newId(), number, opportunityId: opportunity?.id ?? "", title: opportunity?.title || quoteDraft.customer, customer: quoteDraft.customer, contact: quoteDraft.contact, contactEmail: contact?.email ?? "", billTo: quoteDraft.billTo || customer?.address || "", shipTo: quoteDraft.shipTo || customer?.shipping || "", status: "Draft", currency: quoteDraft.currency, fxRate: Math.max(0.000001, Number(quoteDraft.fxRate) || 1), taxPercent: Math.max(0, Number(quoteDraft.taxPercent) || 0), validUntil: quoteDraft.validUntil, owner: user?.name || user?.email || "Workspace owner", design: state.settings.defaultDesign, items: [], timeline: [{ id: newId(), kind: "note", title: "Quotation created", body: opportunity ? `Created from opportunity “${opportunity.title}”.` : "New quotation draft.", author: user?.name || "Workspace owner", occurredAt: new Date().toISOString() }], createdAt: new Date().toISOString(),
    };
    updateState(current => ({ ...current, quotations: [created, ...current.quotations] }));
    setSelectedQuoteId(created.id);
    setCreateQuoteOpen(false);
    setQuoteDraft({ opportunityId: "", customer: "Northstar Logistics", contact: "Samira Hasan", currency: "USD", fxRate: "1", taxPercent: "0", validUntil: "2027-01-17", billTo: EXAMPLE_CUSTOMERS[0].address, shipTo: EXAMPLE_CUSTOMERS[0].shipping });
  };

  const addWriteInItem = (quote: Quotation) => {
    const item: QuoteItem = { id: newId(), source: "write_in", sku: "", description: "New manual item", quantity: 1, unitCost: 0, markupPercent: 30 };
    updateQuote(quote.id, current => ({ ...current, items: [...current.items, item] }));
  };
  const addCatalogItems = (quote: Quotation, chosen: Product[]) => {
    const items: QuoteItem[] = chosen.map(product => ({ id: newId(), source: product.source, productId: product.id, sku: product.sku, description: product.name, quantity: 1, unitCost: product.unitCost, markupPercent: 30 }));
    updateQuote(quote.id, current => ({ ...current, items: [...current.items, ...items] }));
    setCatalogOpen(false);
  };
  const addTimelineEntry = (event: FormEvent, quote: Quotation) => {
    event.preventDefault();
    if (!activityDraft.title.trim()) return;
    const entry: QuoteActivity = { id: newId(), kind: activityDraft.kind, title: activityDraft.title.trim(), body: activityDraft.body.trim(), author: user?.name || user?.email || "Workspace owner", occurredAt: new Date().toISOString() };
    updateQuote(quote.id, current => ({ ...current, timeline: [entry, ...current.timeline] }));
    setActivityDraft({ kind: "note", title: "", body: "" });
    setTimelineOpen(false);
  };

  const openNewQuote = () => {
    const opportunity = state.opportunities.find(item => !["Won", "Lost"].includes(item.stage));
    const customer = opportunity?.company || "Northstar Logistics";
    const address = EXAMPLE_CUSTOMERS.find(item => item.name === customer) ?? EXAMPLE_CUSTOMERS[0];
    const contact = EXAMPLE_CONTACTS.find(item => item.name === opportunity?.contact) ?? EXAMPLE_CONTACTS[0];
    setQuoteDraft(current => ({ ...current, opportunityId: opportunity?.id ?? "", customer, contact: contact.name, billTo: address.address, shipTo: address.shipping }));
    setCreateQuoteOpen(true);
  };

  const exportExcel = async (quote: Quotation) => {
    const XLSX = await import("xlsx");
    const fields = state.settings.exportFields;
    const totals = calculateQuoteTotals(quote);
    const summary: Array<Array<string | number>> = [
      [state.settings.workspaceName, "Quotation"], ["Quotation number", quote.number], ["Title", quote.title], ["Customer", quote.customer], ["Contact", quote.contact], ["Status", quote.status], ["Valid until", quote.validUntil], ["Currency", quote.currency],
    ];
    if (fields.showBillTo) summary.push(["Bill To", quote.billTo]);
    if (fields.showShipTo) summary.push(["Ship To", quote.shipTo]);
    if (fields.showFxRate) summary.push(["Exchange rate · 1 USD", quote.fxRate]);
    if (fields.showTax) summary.push(["Tax rate", `${quote.taxPercent}%`]);
    summary.push(["Cost subtotal", totals.costSubtotal], ["Markup amount", totals.markupAmount], ["Subtotal", totals.subtotal]);
    if (fields.showTax) summary.push(["Tax", totals.taxAmount]);
    summary.push(["Total", totals.total]);
    const columns = [
      ...(fields.showSku ? [{ key: "sku", label: fields.mapping.sku }] : []),
      { key: "description", label: fields.mapping.description },
      { key: "quantity", label: fields.mapping.quantity },
      ...(fields.showUnitCost ? [{ key: "unitCost", label: "Unit cost" }] : []),
      ...(fields.showMarkup ? [{ key: "markup", label: "Markup %" }] : []),
      { key: "unitPrice", label: fields.mapping.unitPrice },
      { key: "lineTotal", label: fields.mapping.lineTotal },
    ];
    const items = [columns.map(column => column.label), ...quote.items.map(item => columns.map(column => {
      if (column.key === "sku") return item.sku;
      if (column.key === "description") return item.description;
      if (column.key === "quantity") return item.quantity;
      if (column.key === "unitCost") return item.unitCost * quote.fxRate;
      if (column.key === "markup") return item.markupPercent;
      if (column.key === "unitPrice") return quoteUnitPrice(item, quote.fxRate);
      return quoteLineTotal(item, quote.fxRate);
    }))];
    const workbook = XLSX.utils.book_new();
    const cover = XLSX.utils.aoa_to_sheet(summary);
    const detail = XLSX.utils.aoa_to_sheet(items);
    cover["!cols"] = [{ wch: 25 }, { wch: 58 }];
    detail["!cols"] = columns.map(column => ({ wch: Math.max(14, column.label.length + 4) }));
    XLSX.utils.book_append_sheet(workbook, cover, "Quotation");
    XLSX.utils.book_append_sheet(workbook, detail, "Items");
    XLSX.writeFile(workbook, `${quote.number}.xlsx`);
  };

  const exportPdf = async (quote: Quotation) => {
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const palette = quote.design === "Bold" ? { brand: "#315e53", pale: "#e8f1ed" } : quote.design === "Paper" ? { brand: "#6c5b45", pale: "#f4efe6" } : { brand: "#315e53", pale: "#edf3f0" };
    const fields = state.settings.exportFields;
    const totals = calculateQuoteTotals(quote);
    const brandColor = palette.brand;
    doc.setFillColor(brandColor); doc.rect(0, 0, 210, 38, "F");
    if (state.settings.quoteLogoDataUrl) {
      try { doc.addImage(state.settings.quoteLogoDataUrl, state.settings.quoteLogoDataUrl.startsWith("data:image/jpeg") ? "JPEG" : "PNG", 15, 9, 21, 18, undefined, "FAST"); } catch { /* Invalid/unsupported image: keep the wordmark fallback. */ }
    }
    doc.setTextColor(255, 255, 255); doc.setFontSize(16); doc.setFont("helvetica", "bold");
    doc.text(state.settings.workspaceName, state.settings.quoteLogoDataUrl ? 41 : 15, 17);
    doc.setFontSize(9); doc.setFont("helvetica", "normal"); doc.text("CUSTOMER QUOTATION", 15, 29);
    doc.setFontSize(11); doc.text(quote.number, 195, 17, { align: "right" });
    doc.setFontSize(8); doc.text(`Valid until ${quote.validUntil || "—"}`, 195, 28, { align: "right" });
    doc.setTextColor(31, 42, 47); doc.setFontSize(13); doc.setFont("helvetica", "bold"); doc.text(quote.title, 15, 50);
    doc.setFontSize(9); doc.setFont("helvetica", "normal"); doc.text(`Customer  ${quote.customer}`, 15, 58); doc.text(`Contact  ${quote.contact}${quote.contactEmail ? ` · ${quote.contactEmail}` : ""}`, 15, 64);
    let y = 75;
    if (fields.showBillTo || fields.showShipTo) {
      const boxes = [fields.showBillTo ? ["BILL TO", quote.billTo] : null, fields.showShipTo ? ["SHIP TO", quote.shipTo] : null].filter(Boolean) as string[][];
      const width = 180 / boxes.length;
      boxes.forEach((box, index) => {
        const x = 15 + index * (width + 8);
        doc.setFillColor(palette.pale); doc.roundedRect(x, y, width, 32, 2, 2, "F");
        doc.setTextColor(brandColor); doc.setFontSize(7); doc.setFont("helvetica", "bold"); doc.text(box[0], x + 4, y + 7);
        doc.setTextColor(55, 62, 66); doc.setFontSize(8); doc.setFont("helvetica", "normal");
        doc.text(box[1].split("\n").slice(0, 4), x + 4, y + 14, { maxWidth: width - 8 });
      });
      y += 42;
    }
    const headings = [
      ...(fields.showSku ? [fields.mapping.sku] : []), fields.mapping.description, fields.mapping.quantity,
      ...(fields.showUnitCost ? ["Cost"] : []), ...(fields.showMarkup ? ["Markup"] : []), fields.mapping.unitPrice, fields.mapping.lineTotal,
    ];
    const widths = headings.map((_, index) => index === (fields.showSku ? 1 : 0) ? 59 : Math.max(15, 160 / headings.length));
    doc.setFillColor(brandColor); doc.rect(15, y, 180, 9, "F");
    doc.setTextColor(255, 255, 255); doc.setFontSize(7); doc.setFont("helvetica", "bold");
    let x = 18;
    headings.forEach((heading, index) => { doc.text(heading, x, y + 6); x += widths[index]; });
    y += 9;
    doc.setFont("helvetica", "normal"); doc.setTextColor(44, 53, 55); doc.setFontSize(7.5);
    quote.items.forEach((item, rowIndex) => {
      const lineHeight = Math.max(9, Math.ceil(doc.getTextDimensions(item.description, { maxWidth: 55 }).h) + 4);
      if (y > 258) { doc.addPage(); y = 20; }
      if (rowIndex % 2 === 1) { doc.setFillColor(248, 249, 248); doc.rect(15, y, 180, lineHeight, "F"); }
      const values = [
        ...(fields.showSku ? [item.sku || "—"] : []), item.description, String(item.quantity),
        ...(fields.showUnitCost ? [money(item.unitCost * quote.fxRate, quote.currency)] : []), ...(fields.showMarkup ? [`${item.markupPercent}%`] : []),
        money(quoteUnitPrice(item, quote.fxRate), quote.currency), money(quoteLineTotal(item, quote.fxRate), quote.currency),
      ];
      let colX = 18;
      values.forEach((value, index) => {
        const rightAlign = index >= values.length - 2;
        doc.text(String(value), rightAlign ? colX + widths[index] - 4 : colX, y + 6, { maxWidth: widths[index] - 4, align: rightAlign ? "right" : "left" });
        colX += widths[index];
      });
      y += lineHeight;
    });
    y += 5;
    const summaryX = 124;
    const summaryRows: Array<[string, number]> = [["Cost subtotal", totals.costSubtotal], ["Markup", totals.markupAmount], ["Subtotal", totals.subtotal]];
    if (fields.showTax) summaryRows.push([`Tax (${quote.taxPercent}%)`, totals.taxAmount]);
    summaryRows.forEach(([label, amount]) => { doc.setFontSize(8); doc.setTextColor(93, 103, 106); doc.text(label, summaryX, y); doc.setTextColor(44, 53, 55); doc.text(money(amount, quote.currency), 194, y, { align: "right" }); y += 6; });
    doc.setFillColor(palette.pale); doc.roundedRect(summaryX - 3, y - 2, 74, 12, 1.5, 1.5, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(brandColor); doc.text("TOTAL", summaryX, y + 5); doc.text(money(totals.total, quote.currency), 194, y + 5, { align: "right" });
    y += 17;
    if (fields.showFxRate) { doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(110, 120, 120); doc.text(`Exchange rate stored on quote: 1 USD = ${quote.fxRate.toLocaleString()} ${quote.currency}`, 15, y); }
    doc.save(`${quote.number}.pdf`);
  };

  const uploadLogo = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type) || file.size > 1024 * 1024) {
      setSaveStatus("Choose a PNG/JPG logo under 1 MB");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => updateState(current => ({ ...current, settings: { ...current.settings, quoteLogoDataUrl: String(reader.result || "") } }));
    reader.readAsDataURL(file);
    event.target.value = "";
  };

  const headline = state.opportunities.reduce((total, item) => ["Won", "Lost"].includes(item.stage) ? total : total + item.amount, 0);
  const quoteTotal = state.quotations.reduce((total, quote) => total + calculateQuoteTotals(quote).total / Math.max(0.000001, quote.fxRate), 0);
  const openQuotes = state.quotations.filter(quote => quote.status === "Draft" || quote.status === "Sent").length;

  const pageActions = section === "opportunities" ? <ActionButton icon={Plus} onClick={() => setCreateOpportunityOpen(true)} disabled={!canWrite || !persistent}>New opportunity</ActionButton> : section === "quotations" && !selectedQuote ? <ActionButton icon={Plus} onClick={openNewQuote} disabled={!canWrite || !persistent}>Create quotation</ActionButton> : section === "products" ? <ActionButton icon={Plus} onClick={() => setProductOpen(true)} disabled={!isAdmin || !persistent}>Add write-in product</ActionButton> : undefined;

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-[236px] flex-col border-r border-line bg-white lg:flex">
        <div className="flex h-[66px] items-center gap-3 border-b border-line px-5">
          <div className="relative flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#315e53] text-white"><span className="absolute left-[7px] top-[9px] h-[3px] w-4 rounded bg-white/60"/><span className="absolute left-[7px] top-[14px] h-[3px] w-[18px] rounded bg-white"/><span className="absolute left-[10px] top-[19px] h-[3px] w-4 rounded bg-white/75"/></div>
          <div className="min-w-0"><p className="truncate text-[14px] font-semibold tracking-tight">{state.settings.workspaceName}</p><p className="mt-0.5 text-[10px] text-muted">SALES WORKSPACE</p></div>
          <button className="ml-auto rounded-md p-1 text-muted hover:bg-canvas" aria-label="Workspace options" onClick={() => navigate("settings")}><ChevronDown size={15}/></button>
        </div>
        <div className="px-3 pt-4"><div className="flex h-9 items-center gap-2 rounded-lg border border-line bg-[#fafbfb] px-3 text-[11px] text-muted"><Search size={13}/><input value={search} onChange={e => setSearch(e.target.value)} className="w-full bg-transparent outline-none placeholder:text-muted" placeholder="Search workspace"/><span className="rounded border border-line bg-white px-1.5 py-0.5 font-mono text-[9px]">⌘K</span></div></div>
        <nav className="flex-1 space-y-1 px-3 pt-5">
          <p className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-[.13em] text-[#9aa3a9]">Workspace</p>
          {NAV.map(item => { const Icon = item.icon; const active = section === item.id; return <button key={item.id} onClick={() => navigate(item.id)} className={classNames("flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[12px] transition", active ? "bg-[#eaf2ee] font-medium text-[#315e53]" : "text-[#68747d] hover:bg-[#f4f6f5] hover:text-ink")}><Icon size={15} strokeWidth={1.8}/>{item.label}{item.id === "opportunities" && <span className="ml-auto text-[10px] tabular-nums text-[#89939a]">{state.opportunities.length}</span>}</button>; })}
          <div className="my-4 border-t border-line"/>
          <p className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-[.13em] text-[#9aa3a9]">Manage</p>
          {[{ id: "integrations" as const, label: "Integrations", icon: Zap }, { id: "settings" as const, label: "Settings", icon: Settings2 }].map(item => { const Icon = item.icon; return <button key={item.id} onClick={() => navigate(item.id)} className={classNames("flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[12px] transition", section === item.id ? "bg-[#eaf2ee] font-medium text-[#315e53]" : "text-[#68747d] hover:bg-[#f4f6f5]")}><Icon size={15} strokeWidth={1.8}/>{item.label}</button>; })}
          <div className="mt-7 rounded-xl border border-[#e6eee9] bg-[#f6faf7] p-3.5"><div className="flex items-center gap-2"><Sparkles size={14} className="text-[#51806c]"/><span className="text-[11px] font-semibold text-[#34574a]">Quote desk</span></div><p className="mt-2 text-[10px] leading-4 text-[#71847a]">Create a quote from a product, opportunity, or customer conversation.</p><button onClick={openNewQuote} disabled={!canWrite || !persistent} className="mt-3 flex h-7 w-full items-center justify-center gap-1.5 rounded-md bg-[#315e53] text-[10px] font-medium text-white hover:bg-[#284e45] disabled:opacity-45"><Plus size={12}/>New quotation</button></div>
        </nav>
        <div className="border-t border-line px-3 py-3">
          <div className="flex items-center gap-2 rounded-lg p-2"><div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#edf1ed] text-[#567165]"><UserRound size={15}/></div><div className="min-w-0 flex-1"><p className="truncate text-[11px] font-medium">{user?.name || user?.email || "Preview visitor"}</p><p className="mt-0.5 truncate text-[10px] text-muted">{humanRole(user)}</p></div><button className="rounded-md p-1 text-muted hover:bg-canvas" title={saveStatus} onClick={() => { if (saveStatus.includes("reload")) void refreshWorkspace(); }}><Bell size={14}/></button></div>
          {!canWrite && <button onClick={signIn} className="ml-2 mt-1 inline-flex items-center gap-1.5 text-[10px] font-medium text-[#315e53] hover:underline"><LockKeyhole size={12}/>Owner sign in to edit</button>}
        </div>
      </aside>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col lg:pl-[236px]">
        <header className="no-print sticky top-0 z-20 flex h-[58px] items-center justify-between border-b border-line bg-white/95 px-4 backdrop-blur md:px-8">
          <div className="flex items-center gap-2 text-[11px] text-muted"><span>{state.settings.workspaceName}</span><ChevronRight size={13}/><span className="font-medium text-[#33413a]">{selectedQuote ? selectedQuote.number : sectionLabel}</span></div>
          <div className="flex items-center gap-2"><div className="hidden items-center gap-2 border-r border-line pr-3 text-[10px] text-muted sm:flex"><span className={`h-1.5 w-1.5 rounded-full ${saveStatus.includes("saved") ? "bg-[#599071]" : saveStatus.includes("Loading") ? "bg-[#c79636]" : "bg-[#d17b52]"}`}/>{saveStatus}</div>{pageActions}{!canWrite && <button onClick={signIn} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[11px] font-medium hover:bg-canvas"><LockKeyhole size={13}/>Sign in</button>}</div>
        </header>

        <main className="mx-auto w-full max-w-[1480px] flex-1 px-4 py-6 md:px-8 md:py-8">
          {section === "overview" && <OverviewView state={state} openNewQuote={openNewQuote} newOpportunity={() => setCreateOpportunityOpen(true)} navigate={navigate} canWrite={canWrite && persistent}/>} 
          {section === "opportunities" && <OpportunitiesView state={state} search={search} canWrite={canWrite && persistent} onCreate={() => setCreateOpportunityOpen(true)} onStageChange={(id, stage) => updateState(current => ({ ...current, opportunities: current.opportunities.map(item => item.id === id ? { ...item, stage, updatedAt: new Date().toISOString() } : item) }))} onQuote={(opportunity) => { setQuoteDraft(current => ({ ...current, opportunityId: opportunity.id, customer: opportunity.company || "Northstar Logistics", contact: opportunity.contact || "Samira Hasan" })); setCreateQuoteOpen(true); }}/>} 
          {section === "quotations" && (selectedQuote ? <QuotationEditor quote={selectedQuote} state={state} canWrite={canWrite && persistent} onBack={() => setSelectedQuoteId(null)} onUpdate={updater => updateQuote(selectedQuote.id, updater)} onRemoveItem={itemId => updateQuote(selectedQuote.id, current => ({ ...current, items: current.items.filter(item => item.id !== itemId) }))} onCatalog={() => setCatalogOpen(true)} onWriteIn={() => addWriteInItem(selectedQuote)} onTimeline={() => setTimelineOpen(true)} onExportExcel={() => void exportExcel(selectedQuote)} onExportPdf={() => void exportPdf(selectedQuote)}/>
            : <QuotationsView state={state} canWrite={canWrite && persistent} onCreate={openNewQuote} onOpen={quote => setSelectedQuoteId(quote.id)}/>)}
          {section === "products" && <ProductsView state={state} canAdmin={isAdmin && persistent} onSelect={(id, selected) => updateState(current => ({ ...current, products: current.products.map(product => product.id === id ? { ...product, selected } : product) }))} onCreate={() => setProductOpen(true)}/>}
          {section === "contacts" && <ContactsView state={state}/>}
          {section === "integrations" && <IntegrationsView state={state} configured={powerAutomateConfigured} onKeywords={keywords => updateState(current => ({ ...current, settings: { ...current.settings, outlookSubjectKeywords: keywords } }))} notice={integrationNotice} setNotice={setIntegrationNotice}/>}
          {section === "settings" && <SettingsView state={state} isAdmin={isAdmin && persistent} tab={settingsTab} setTab={setSettingsTab} updateState={updateState} memberDraft={memberDraft} setMemberDraft={setMemberDraft} uploadLogo={uploadLogo}/>}
        </main>
        <footer className="no-print flex items-center justify-between border-t border-line px-4 py-3 text-[10px] text-[#9aa3a9] md:px-8"><span>{state.settings.workspaceName} · Sales workspace</span><span className="flex items-center gap-1.5"><ShieldCheck size={12}/>{persistent ? "Shared workspace" : "Preview sample data"}</span></footer>
      </div>

      {createOpportunityOpen && <Modal title="New opportunity" description="Start a customer request in your pipeline." onClose={() => setCreateOpportunityOpen(false)}><form onSubmit={saveOpportunity} className="space-y-4"><Field label="Opportunity name"><input autoFocus required className={inputClass} placeholder="e.g. Branch network upgrade" value={opportunityDraft.title} onChange={e => setOpportunityDraft({ ...opportunityDraft, title: e.target.value })}/></Field><div className="grid gap-3 sm:grid-cols-2"><Field label="Customer"><input className={inputClass} placeholder="Company name" value={opportunityDraft.company} onChange={e => setOpportunityDraft({ ...opportunityDraft, company: e.target.value })}/></Field><Field label="Primary contact"><input className={inputClass} placeholder="Contact name" value={opportunityDraft.contact} onChange={e => setOpportunityDraft({ ...opportunityDraft, contact: e.target.value })}/></Field></div><div className="grid gap-3 sm:grid-cols-[1fr_120px]"><Field label="Estimated amount"><input type="number" min="0" className={inputClass} placeholder="0" value={opportunityDraft.amount} onChange={e => setOpportunityDraft({ ...opportunityDraft, amount: e.target.value })}/></Field><Field label="Currency"><select className={selectClass} value={opportunityDraft.currency} onChange={e => setOpportunityDraft({ ...opportunityDraft, currency: e.target.value as CurrencyCode })}>{CURRENCIES.map(currency => <option key={currency}>{currency}</option>)}</select></Field></div><div className="flex justify-end gap-2 border-t border-line pt-4"><ActionButton variant="secondary" onClick={() => setCreateOpportunityOpen(false)}>Cancel</ActionButton><button className="h-9 rounded-lg bg-[#315e53] px-4 text-[12px] font-medium text-white">Create opportunity</button></div></form></Modal>}

      {createQuoteOpen && <Modal title="Create quotation" description="Link the quote to an opportunity, customer, and contact." onClose={() => setCreateQuoteOpen(false)} wide><form onSubmit={saveQuotation} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><Field label="From opportunity"><select className={selectClass} value={quoteDraft.opportunityId} onChange={e => { const opportunity = state.opportunities.find(item => item.id === e.target.value); const customer = EXAMPLE_CUSTOMERS.find(item => item.name === opportunity?.company) ?? EXAMPLE_CUSTOMERS[0]; setQuoteDraft(current => ({ ...current, opportunityId: e.target.value, customer: opportunity?.company || current.customer, contact: opportunity?.contact || current.contact, billTo: customer.address, shipTo: customer.shipping })); }}><option value="">Create without linking</option>{state.opportunities.map(item => <option value={item.id} key={item.id}>{item.title} · {item.company || "No customer"}</option>)}</select></Field><Field label="Customer / company"><select className={selectClass} value={quoteDraft.customer} onChange={e => { const customer = EXAMPLE_CUSTOMERS.find(item => item.name === e.target.value) ?? EXAMPLE_CUSTOMERS[0]; setQuoteDraft(current => ({ ...current, customer: e.target.value, billTo: customer.address, shipTo: customer.shipping })); }}>{EXAMPLE_CUSTOMERS.map(item => <option key={item.name}>{item.name}</option>)}</select></Field><Field label="Contact"><select className={selectClass} value={quoteDraft.contact} onChange={e => setQuoteDraft({ ...quoteDraft, contact: e.target.value })}>{EXAMPLE_CONTACTS.filter(person => !quoteDraft.customer || person.company === quoteDraft.customer).map(person => <option key={person.name}>{person.name}</option>)}</select></Field><Field label="Contact email"><input className={inputClass} value={EXAMPLE_CONTACTS.find(person => person.name === quoteDraft.contact)?.email || ""} readOnly/></Field></div><div className="grid gap-4 sm:grid-cols-2"><Field label="Bill to"><textarea className={textAreaClass} value={quoteDraft.billTo} onChange={e => setQuoteDraft({ ...quoteDraft, billTo: e.target.value })}/></Field><Field label="Ship to"><textarea className={textAreaClass} value={quoteDraft.shipTo} onChange={e => setQuoteDraft({ ...quoteDraft, shipTo: e.target.value })}/></Field></div><div className="grid gap-4 sm:grid-cols-4"><Field label="Currency"><select className={selectClass} value={quoteDraft.currency} onChange={e => setQuoteDraft({ ...quoteDraft, currency: e.target.value as CurrencyCode, fxRate: e.target.value === "USD" ? "1" : quoteDraft.fxRate })}>{CURRENCIES.map(currency => <option key={currency}>{currency}</option>)}</select></Field><Field label="Exchange rate · 1 USD"><input type="number" min="0.000001" step="any" className={inputClass} value={quoteDraft.fxRate} onChange={e => setQuoteDraft({ ...quoteDraft, fxRate: e.target.value })}/></Field><Field label="Tax %"><input type="number" min="0" step="0.01" className={inputClass} value={quoteDraft.taxPercent} onChange={e => setQuoteDraft({ ...quoteDraft, taxPercent: e.target.value })}/></Field><Field label="Valid until"><input type="date" className={inputClass} value={quoteDraft.validUntil} onChange={e => setQuoteDraft({ ...quoteDraft, validUntil: e.target.value })}/></Field></div><div className="flex justify-end gap-2 border-t border-line pt-4"><ActionButton variant="secondary" onClick={() => setCreateQuoteOpen(false)}>Cancel</ActionButton><button className="h-9 rounded-lg bg-[#315e53] px-4 text-[12px] font-medium text-white">Create draft</button></div></form></Modal>}

      {catalogOpen && selectedQuote && <CatalogPicker products={state.products} onClose={() => setCatalogOpen(false)} onAdd={products => addCatalogItems(selectedQuote, products)}/>}
      {timelineOpen && selectedQuote && <Modal title="Log activity" description={`Add to ${selectedQuote.number}'s timeline.`} onClose={() => setTimelineOpen(false)}><form onSubmit={event => addTimelineEntry(event, selectedQuote)} className="space-y-4"><Field label="Activity type"><select className={selectClass} value={activityDraft.kind} onChange={e => setActivityDraft({ ...activityDraft, kind: e.target.value as ActivityKind })}><option value="note">Note</option><option value="email">Email</option><option value="phone">Phone call</option><option value="message">Message</option></select></Field><Field label="Title"><input className={inputClass} required value={activityDraft.title} onChange={e => setActivityDraft({ ...activityDraft, title: e.target.value })} placeholder="What happened?"/></Field><Field label="Details"><textarea className={textAreaClass} value={activityDraft.body} onChange={e => setActivityDraft({ ...activityDraft, body: e.target.value })} placeholder="Add context for your team…"/></Field><div className="flex justify-end"><button className="h-9 rounded-lg bg-[#315e53] px-4 text-[12px] font-medium text-white">Add to timeline</button></div></form></Modal>}
      {productOpen && <Modal title="Add write-in product" description="Add an internal catalogue item that is not synced from QuickBooks." onClose={() => setProductOpen(false)}><form onSubmit={event => { event.preventDefault(); const product: Product = { id: newId(), sku: productDraft.sku, name: productDraft.name, category: productDraft.category, description: productDraft.description || productDraft.name, unitCost: Number(productDraft.unitCost) || 0, currency: "USD", source: "write_in", selected: true }; updateState(current => ({ ...current, products: [product, ...current.products] })); setProductDraft({ sku: "", name: "", category: "Services", description: "", unitCost: "0" }); setProductOpen(false); }} className="space-y-4"><div className="grid grid-cols-2 gap-3"><Field label="Product name"><input required className={inputClass} value={productDraft.name} onChange={e => setProductDraft({ ...productDraft, name: e.target.value })}/></Field><Field label="SKU"><input className={inputClass} value={productDraft.sku} onChange={e => setProductDraft({ ...productDraft, sku: e.target.value })}/></Field></div><div className="grid grid-cols-2 gap-3"><Field label="Category"><input className={inputClass} value={productDraft.category} onChange={e => setProductDraft({ ...productDraft, category: e.target.value })}/></Field><Field label="Unit cost · USD"><input type="number" min="0" step="0.01" className={inputClass} value={productDraft.unitCost} onChange={e => setProductDraft({ ...productDraft, unitCost: e.target.value })}/></Field></div><Field label="Description"><textarea className={textAreaClass} value={productDraft.description} onChange={e => setProductDraft({ ...productDraft, description: e.target.value })}/></Field><div className="flex justify-end"><button className="h-9 rounded-lg bg-[#315e53] px-4 text-[12px] font-medium text-white">Add product</button></div></form></Modal>}
    </div>
  );
}

function OverviewView({ state, openNewQuote, newOpportunity, navigate, canWrite }: { state: WorkspaceState; openNewQuote: () => void; newOpportunity: () => void; navigate: (section: Section) => void; canWrite: boolean }) {
  const openOpps = state.opportunities.filter(item => !["Won", "Lost"].includes(item.stage));
  const pipelineValue = openOpps.reduce((total, item) => total + item.amount, 0);
  const quoteValue = state.quotations.reduce((total, quote) => total + calculateQuoteTotals(quote).total / Math.max(0.000001, quote.fxRate), 0);
  const waiting = state.quotations.filter(quote => quote.status === "Sent").length;
  return <>
    <SectionHeader eyebrow="WORKSPACE OVERVIEW" title="Good morning" description="Your active opportunities and quotes, in one place." actions={<div className="flex gap-2"><ActionButton variant="secondary" icon={Plus} disabled={!canWrite} onClick={newOpportunity}>New opportunity</ActionButton><ActionButton icon={FileText} disabled={!canWrite} onClick={openNewQuote}>Create quotation</ActionButton></div>}/>
    <div className="mb-6 flex items-center gap-3 rounded-xl border border-[#dfeae3] bg-[#f3f8f5] px-4 py-3.5"><div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[#54816c]"><Sparkles size={15}/></div><div className="min-w-0 flex-1"><p className="text-[12px] font-medium text-[#3a5949]">Make your next customer response faster</p><p className="mt-0.5 text-[11px] text-[#718477]">Start with a product, link the opportunity, then export a polished quote.</p></div><button className="text-[11px] font-medium text-[#315e53]" onClick={() => navigate("quotations")}>Open quote desk <ArrowRight size={12} className="ml-1 inline"/></button></div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Metric label="Open opportunities" value={openOpps.length.toString()} detail="Across your active pipeline" icon={Activity}/>
      <Metric label="Pipeline value" value={money(pipelineValue)} detail="Open opportunity estimates" icon={CircleDollarSign}/>
      <Metric label="Quotation value" value={money(quoteValue)} detail={`${state.quotations.length} quotes created`} icon={Calculator}/>
      <Metric label="Awaiting response" value={waiting.toString()} detail="Sent quotations" icon={Send}/>
    </div>
    <div className="mt-5 grid gap-4 xl:grid-cols-[1.5fr_1fr]">
      <Card><div className="flex items-center justify-between border-b border-line px-5 py-4"><div><h2 className="text-[13px] font-semibold">Recent opportunities</h2><p className="mt-0.5 text-[10px] text-muted">Keep next actions moving</p></div><button onClick={() => navigate("opportunities")} className="text-[11px] font-medium text-[#315e53]">View all <ArrowRight size={12} className="ml-1 inline"/></button></div><div className="divide-y divide-[#f0f1f2]">{state.opportunities.slice(0, 4).map(item => <div key={item.id} className="flex items-center gap-3 px-5 py-3.5"><div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#f1f4f2] text-[#698477]"><Building2 size={14}/></div><div className="min-w-0 flex-1"><p className="truncate text-[12px] font-medium">{item.title}</p><p className="mt-0.5 truncate text-[10px] text-muted">{item.company || "No customer"} · {item.contact || "No contact"}</p></div><StatusPill tone={item.stage === "Negotiation" ? "amber" : item.stage === "Proposal" ? "blue" : "gray"}>{item.stage}</StatusPill><span className="hidden w-24 text-right font-mono text-[11px] tabular-nums sm:block">{money(item.amount, item.currency)}</span></div>)}</div></Card>
      <Card><div className="flex items-center justify-between border-b border-line px-5 py-4"><div><h2 className="text-[13px] font-semibold">Latest quotations</h2><p className="mt-0.5 text-[10px] text-muted">Documents in progress</p></div><button onClick={() => navigate("quotations")} className="text-[11px] font-medium text-[#315e53]">All quotes <ArrowRight size={12} className="ml-1 inline"/></button></div><div className="divide-y divide-[#f0f1f2]">{state.quotations.slice(0, 4).map(quote => <button key={quote.id} onClick={() => navigate("quotations")} className="flex w-full items-center gap-3 px-5 py-3.5 text-left hover:bg-[#fafbfa]"><div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#f4f1e9] text-[#8d7750]"><FileText size={14}/></div><div className="min-w-0 flex-1"><p className="truncate text-[12px] font-medium">{quote.title}</p><p className="mt-0.5 truncate text-[10px] text-muted">{quote.number} · {quote.customer}</p></div><StatusPill tone={quote.status === "Accepted" ? "green" : quote.status === "Sent" ? "blue" : "gray"}>{quote.status}</StatusPill><span className="hidden w-24 text-right font-mono text-[11px] tabular-nums sm:block">{money(calculateQuoteTotals(quote).total, quote.currency)}</span></button>)}</div></Card>
    </div>
    <div className="mt-5 grid gap-4 md:grid-cols-3"><QuickStart icon={Package} title="Curate your product list" body="Choose which catalogue products appear when building a quote." onClick={() => navigate("products")}/><QuickStart icon={Zap} title="Connect your tools" body="Configure a Power Automate flow for Outlook opportunity capture." onClick={() => navigate("integrations")}/><QuickStart icon={Users} title="Invite the team" body="Add teammate emails and choose editor or viewer access." onClick={() => navigate("settings")}/></div>
  </>;
}
function Metric({ label, value, detail, icon: Icon }: { label: string; value: string; detail: string; icon: typeof Activity }) {
  return <Card className="px-4 py-4"><div className="flex items-center justify-between"><p className="text-[11px] font-medium text-[#68747d]">{label}</p><Icon size={15} className="text-[#789184]"/></div><p className="mt-3 text-[23px] font-semibold tracking-[-.04em] tabular-nums">{value}</p><p className="mt-1 text-[10px] text-muted">{detail}</p></Card>;
}
function QuickStart({ icon: Icon, title, body, onClick }: { icon: typeof Activity; title: string; body: string; onClick: () => void }) {
  return <button onClick={onClick} className="rounded-xl border border-line bg-white p-4 text-left transition hover:border-[#c9d9d0] hover:shadow-sm"><div className="flex items-center justify-between"><div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f1f5f2] text-[#648071]"><Icon size={15}/></div><ArrowRight size={14} className="text-[#9da6a8]"/></div><h3 className="mt-3 text-[12px] font-semibold">{title}</h3><p className="mt-1 text-[10px] leading-4 text-muted">{body}</p></button>;
}

function OpportunitiesView({ state, search, canWrite, onCreate, onStageChange, onQuote }: { state: WorkspaceState; search: string; canWrite: boolean; onCreate: () => void; onStageChange: (id: string, stage: Opportunity["stage"]) => void; onQuote: (opportunity: Opportunity) => void }) {
  const [stageFilter, setStageFilter] = useState("All stages");
  const stages: Opportunity["stage"][] = ["New", "Qualified", "Proposal", "Negotiation", "Won", "Lost"];
  const rows = state.opportunities.filter(item => (stageFilter === "All stages" || item.stage === stageFilter) && `${item.title} ${item.company} ${item.contact}`.toLowerCase().includes(search.toLowerCase()));
  return <><SectionHeader eyebrow="SALES PIPELINE" title="Opportunities" description="Track customer requests from first conversation to decision." actions={<ActionButton icon={Plus} onClick={onCreate} disabled={!canWrite}>New opportunity</ActionButton>}/>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2 text-[11px] text-muted"><ListFilter size={14}/>{rows.length} opportunities <span className="text-[#c2c8cc]">·</span>{money(rows.reduce((sum, item) => sum + item.amount, 0))} total estimate</div><div className="flex items-center gap-2"><Filter size={13} className="text-muted"/><select className="h-8 rounded-lg border border-line bg-white px-2.5 text-[11px]" value={stageFilter} onChange={e => setStageFilter(e.target.value)}><option>All stages</option>{stages.map(stage => <option key={stage}>{stage}</option>)}</select></div></div>
    <Card className="overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[880px] border-collapse text-left"><thead><tr className="h-10 border-b border-line bg-[#fafbfa] text-[10px] font-medium text-muted"><th className="px-5">Opportunity</th><th className="px-3">Customer / contact</th><th className="px-3">Stage</th><th className="px-3 text-right">Est. amount</th><th className="px-3">Owner</th><th className="px-3">Source</th><th className="px-4">Updated</th><th className="px-4"/></tr></thead><tbody className="divide-y divide-[#f0f1f2]">{rows.map(item => <tr key={item.id} className="h-[58px] hover:bg-[#fbfcfb]"><td className="px-5"><div className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#f1f4f2] text-[#71887c]"><Building2 size={13}/></span><div className="max-w-[250px]"><p className="truncate text-[11px] font-medium">{item.title}</p><p className="mt-0.5 truncate text-[10px] text-muted">Opportunity</p></div></div></td><td className="px-3"><p className="text-[11px]">{item.company || "—"}</p><p className="mt-0.5 text-[10px] text-muted">{item.contact || "No contact"}</p></td><td className="px-3"><select disabled={!canWrite} className="h-7 max-w-[128px] rounded-md border border-line bg-white px-2 text-[10px]" value={item.stage} onChange={e => onStageChange(item.id, e.target.value as Opportunity["stage"])}>{stages.map(stage => <option key={stage}>{stage}</option>)}</select></td><td className="px-3 text-right font-mono text-[11px] tabular-nums">{money(item.amount, item.currency)}</td><td className="px-3 text-[10px] text-[#65717b]">{item.owner}</td><td className="px-3">{item.source === "outlook" ? <StatusPill tone="blue"><Mail size={10} className="mr-1"/>Outlook</StatusPill> : <StatusPill>Manual</StatusPill>}</td><td className="px-4 text-[10px] text-muted">{relativeTime(item.updatedAt)}</td><td className="px-4"><button disabled={!canWrite} onClick={() => onQuote(item)} className="whitespace-nowrap rounded-md border border-line px-2.5 py-1.5 text-[10px] font-medium text-[#315e53] hover:bg-[#f3f8f5] disabled:opacity-40">Create quote</button></td></tr>)}{rows.length === 0 && <tr><td colSpan={8} className="py-14 text-center text-[12px] text-muted">No opportunities match this filter.</td></tr>}</tbody></table></div></Card>
    <div className="mt-3 flex items-center gap-2 rounded-lg border border-dashed border-[#d8dedb] px-4 py-3 text-[10px] text-muted"><Mail size={13}/><span>Outlook opportunities can arrive automatically through your Power Automate flow.</span></div>
  </>;
}

function QuotationsView({ state, canWrite, onCreate, onOpen }: { state: WorkspaceState; canWrite: boolean; onCreate: () => void; onOpen: (quote: Quotation) => void }) {
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const statuses: Quotation["status"][] = ["Draft", "Sent", "Accepted", "Expired"];
  const rows = state.quotations.filter(quote => statusFilter === "All statuses" || quote.status === statusFilter);
  return <><SectionHeader eyebrow="CUSTOMER DOCUMENTS" title="Quotations" description="Prepare, review, and send customer-ready pricing." actions={<ActionButton icon={Plus} onClick={onCreate} disabled={!canWrite}>Create quotation</ActionButton>}/>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div className="flex gap-2">{["All statuses", ...statuses].map(status => <button key={status} onClick={() => setStatusFilter(status)} className={classNames("rounded-full px-3 py-1.5 text-[10px] transition", status === statusFilter ? "bg-[#315e53] text-white" : "bg-white text-[#69757c] hover:bg-[#f0f3f1]")}>{status}</button>)}</div><span className="text-[10px] text-muted">{rows.length} quotations</span></div>
    <Card className="overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[760px] border-collapse text-left"><thead><tr className="h-10 border-b border-line bg-[#fafbfa] text-[10px] font-medium text-muted"><th className="px-5">Quotation</th><th className="px-3">Customer</th><th className="px-3">Contact</th><th className="px-3">Status</th><th className="px-3 text-right">Total</th><th className="px-3">Valid until</th><th className="px-4"/></tr></thead><tbody className="divide-y divide-[#f0f1f2]">{rows.map(quote => { const tone = quote.status === "Accepted" ? "green" : quote.status === "Sent" ? "blue" : quote.status === "Expired" ? "red" : "gray"; return <tr key={quote.id} className="h-[61px] hover:bg-[#fbfcfb]"><td className="px-5"><button className="flex items-center gap-2 text-left" onClick={() => onOpen(quote)}><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f3f5f3] text-[#6c8477]"><FileText size={15}/></span><span><span className="block text-[11px] font-medium text-ink">{quote.title}</span><span className="mt-0.5 block font-mono text-[9px] text-muted">{quote.number}</span></span></button></td><td className="px-3 text-[11px]">{quote.customer}</td><td className="px-3 text-[10px] text-[#68747d]">{quote.contact}</td><td className="px-3"><StatusPill tone={tone}>{quote.status}</StatusPill></td><td className="px-3 text-right font-mono text-[11px] font-medium tabular-nums">{money(calculateQuoteTotals(quote).total, quote.currency)}</td><td className="px-3 text-[10px] text-muted">{shortDate(quote.validUntil)}</td><td className="px-4"><button onClick={() => onOpen(quote)} className="rounded-md px-2.5 py-1.5 text-[10px] text-[#315e53] hover:bg-[#f2f6f3]">Open <ArrowRight size={11} className="ml-1 inline"/></button></td></tr>; })}{rows.length === 0 && <tr><td colSpan={7} className="py-16 text-center text-[12px] text-muted">No quotations here yet.</td></tr>}</tbody></table></div></Card>
    <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#e3eae5] bg-[#f4f8f5] p-4"><FileSpreadsheet size={16} className="mt-0.5 text-[#6f8b7a]"/><div><p className="text-[11px] font-medium text-[#405c4d]">Ready for customer review</p><p className="mt-1 text-[10px] leading-4 text-[#77867d]">Open any quotation to edit line items, log customer activity, or download a branded XLSX/PDF.</p></div></div>
  </>;
}

function QuotationEditor({ quote, state, canWrite, onBack, onUpdate, onRemoveItem, onCatalog, onWriteIn, onTimeline, onExportExcel, onExportPdf }: { quote: Quotation; state: WorkspaceState; canWrite: boolean; onBack: () => void; onUpdate: (updater: (quote: Quotation) => Quotation) => void; onRemoveItem: (id: string) => void; onCatalog: () => void; onWriteIn: () => void; onTimeline: () => void; onExportExcel: () => void; onExportPdf: () => void }) {
  const totals = calculateQuoteTotals(quote);
  const fields = state.settings.exportFields;
  return <>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><button onClick={onBack} className="mb-2 inline-flex items-center gap-1.5 text-[10px] text-muted hover:text-ink"><ArrowLeft size={12}/>All quotations</button><div className="flex flex-wrap items-center gap-2"><span className="font-mono text-[10px] text-[#75817e]">{quote.number}</span><span className="text-[#c4cace]">/</span><h1 className="text-[22px] font-semibold tracking-[-.04em]">{quote.title}</h1><StatusPill tone={quote.status === "Sent" ? "blue" : quote.status === "Accepted" ? "green" : "gray"}>{quote.status}</StatusPill></div><p className="mt-1 text-[10px] text-muted">Prepared for {quote.customer} · Created {shortDate(quote.createdAt)}</p></div><div className="flex flex-wrap gap-2"><ActionButton variant="secondary" icon={FileSpreadsheet} onClick={onExportExcel}>Download Excel</ActionButton><ActionButton icon={ArrowDownToLine} onClick={onExportPdf}>Download PDF</ActionButton></div></div>
    <div className="grid items-start gap-4 2xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-4">
        <Card className="p-5"><div className="mb-4 flex items-center justify-between"><div><p className="text-[12px] font-semibold">Customer & delivery</p><p className="mt-0.5 text-[10px] text-muted">Account details shown on this quotation</p></div><ContactRound size={16} className="text-[#7b9085]"/></div><div className="grid gap-3 sm:grid-cols-2"><Field label="Customer / company"><select disabled={!canWrite} className={selectClass} value={quote.customer} onChange={e => { const customer = EXAMPLE_CUSTOMERS.find(item => item.name === e.target.value); onUpdate(current => ({ ...current, customer: e.target.value, billTo: customer?.address ?? current.billTo, shipTo: customer?.shipping ?? current.shipTo })); }}>{EXAMPLE_CUSTOMERS.map(item => <option key={item.name}>{item.name}</option>)}</select></Field><Field label="Contact"><select disabled={!canWrite} className={selectClass} value={quote.contact} onChange={e => { const contact = EXAMPLE_CONTACTS.find(person => person.name === e.target.value); onUpdate(current => ({ ...current, contact: e.target.value, contactEmail: contact?.email ?? "" })); }}>{EXAMPLE_CONTACTS.map(person => <option key={person.name}>{person.name}</option>)}</select></Field><Field label="Bill to"><textarea disabled={!canWrite} className={textAreaClass} value={quote.billTo} onChange={e => onUpdate(current => ({ ...current, billTo: e.target.value }))}/></Field><Field label="Ship to"><textarea disabled={!canWrite} className={textAreaClass} value={quote.shipTo} onChange={e => onUpdate(current => ({ ...current, shipTo: e.target.value }))}/></Field></div></Card>
        <Card className="overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4"><div><p className="text-[12px] font-semibold">Items</p><p className="mt-0.5 text-[10px] text-muted">Catalog products and manual write-ins</p></div><div className="flex gap-2"><ActionButton variant="secondary" icon={Package} onClick={onCatalog} disabled={!canWrite}>Browse products</ActionButton><ActionButton icon={Plus} onClick={onWriteIn} disabled={!canWrite}>Write-in item</ActionButton></div></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] border-collapse text-left"><thead><tr className="h-9 border-b border-line bg-[#fafbfa] text-[9px] font-medium text-muted"><th className="px-4">Item</th><th className="w-[84px] px-2">Qty</th><th className="w-[112px] px-2">Cost · USD</th><th className="w-[94px] px-2">Markup %</th><th className="w-[125px] px-3 text-right">Unit price</th><th className="w-[125px] px-4 text-right">Line total</th><th className="w-8"/></tr></thead><tbody className="divide-y divide-[#f0f1f2]">{quote.items.map(item => <tr key={item.id} className="group min-h-14 hover:bg-[#fbfcfb]"><td className="px-4 py-2.5"><div className="flex items-start gap-2"><span className={classNames("mt-0.5 rounded px-1.5 py-0.5 text-[8px] font-medium", item.source === "quickbooks" ? "bg-[#eff2fa] text-[#61769a]" : "bg-[#f3f0e8] text-[#8e7955]")}>{item.source === "quickbooks" ? "QB" : "WRITE-IN"}</span><div className="min-w-0 flex-1"><input disabled={!canWrite} value={item.description} onChange={e => onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, description: e.target.value } : row) }))} className="w-full min-w-[180px] border-0 bg-transparent text-[11px] font-medium outline-none disabled:cursor-default"/><input disabled={!canWrite} value={item.sku} onChange={e => onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, sku: e.target.value } : row) }))} placeholder="SKU" className="mt-0.5 w-full border-0 bg-transparent font-mono text-[9px] text-muted outline-none disabled:cursor-default"/></div></div></td><td className="px-2"><input disabled={!canWrite} type="number" min="0" step="any" value={item.quantity} onChange={e => onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, quantity: Number(e.target.value) || 0 } : row) }))} className="h-8 w-full rounded-md border border-line bg-white px-2 text-right font-mono text-[10px] tabular-nums disabled:bg-transparent"/></td><td className="px-2"><input disabled={!canWrite} type="number" min="0" step="0.01" value={item.unitCost} onChange={e => onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, unitCost: Number(e.target.value) || 0 } : row) }))} className="h-8 w-full rounded-md border border-line bg-white px-2 text-right font-mono text-[10px] tabular-nums disabled:bg-transparent"/></td><td className="px-2"><div className="relative"><input disabled={!canWrite} type="number" min="0" step="0.1" value={item.markupPercent} onChange={e => onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, markupPercent: Number(e.target.value) || 0 } : row) }))} className="h-8 w-full rounded-md border border-line bg-white px-2 pr-5 text-right font-mono text-[10px] tabular-nums disabled:bg-transparent"/><span className="absolute right-2 top-[9px] text-[9px] text-muted">%</span></div></td><td className="px-3 text-right font-mono text-[10px] tabular-nums">{money(quoteUnitPrice(item, quote.fxRate), quote.currency)}</td><td className="px-4 text-right font-mono text-[10px] font-medium tabular-nums">{money(quoteLineTotal(item, quote.fxRate), quote.currency)}</td><td className="pr-3"><button disabled={!canWrite} onClick={() => onRemoveItem(item.id)} className="rounded p-1 text-[#a4acae] opacity-0 hover:bg-red-50 hover:text-red-600 group-hover:opacity-100 disabled:hidden" title="Remove item"><X size={13}/></button></td></tr>)}{quote.items.length === 0 && <tr><td colSpan={7} className="py-10 text-center"><Package size={20} className="mx-auto text-[#a8b3ad]"/><p className="mt-2 text-[11px] font-medium">No line items yet</p><p className="mt-1 text-[10px] text-muted">Add products from the catalogue or write in a custom item.</p></td></tr>}</tbody></table></div>
          <div className="border-t border-line bg-[#fcfdfc] px-5 py-4"><div className="mb-4 grid gap-3 sm:grid-cols-4"><Field label="Quote currency"><select disabled={!canWrite} className={selectClass} value={quote.currency} onChange={e => onUpdate(current => ({ ...current, currency: e.target.value as CurrencyCode, fxRate: e.target.value === "USD" ? 1 : current.currency === "USD" ? e.target.value === "IQD" ? 1310 : 0.92 : current.fxRate }))}>{CURRENCIES.map(currency => <option key={currency}>{currency}</option>)}</select></Field><Field label="FX rate · 1 USD"><input disabled={!canWrite} type="number" min="0.000001" step="any" className={inputClass} value={quote.fxRate} onChange={e => onUpdate(current => ({ ...current, fxRate: Math.max(0.000001, Number(e.target.value) || 1) }))}/></Field><Field label="Tax %"><input disabled={!canWrite} type="number" min="0" step="0.01" className={inputClass} value={quote.taxPercent} onChange={e => onUpdate(current => ({ ...current, taxPercent: Math.max(0, Number(e.target.value) || 0) }))}/></Field><Field label="Valid until"><input disabled={!canWrite} type="date" className={inputClass} value={quote.validUntil} onChange={e => onUpdate(current => ({ ...current, validUntil: e.target.value }))}/></Field></div><div className="flex flex-col items-end gap-1.5"><TotalRow label="Cost subtotal" value={money(totals.costSubtotal, quote.currency)}/><TotalRow label="Markup amount" value={money(totals.markupAmount, quote.currency)} detail={`Across ${quote.items.length} line items`}/><TotalRow label="Subtotal" value={money(totals.subtotal, quote.currency)}/><TotalRow label={`Tax (${quote.taxPercent}%)`} value={money(totals.taxAmount, quote.currency)}/><div className="mt-2 flex w-full max-w-[300px] items-center justify-between rounded-lg bg-[#eaf2ee] px-3 py-2.5"><span className="text-[11px] font-semibold text-[#35584a]">Quotation total</span><span className="font-mono text-[13px] font-semibold tabular-nums text-[#315e53]">{money(totals.total, quote.currency)}</span></div><p className="mt-1 text-right text-[9px] text-muted">Unit price = USD cost × (1 + markup) × FX rate</p></div></div>
        </Card>
        <Card className="p-5"><div className="mb-4 flex items-center justify-between"><div><p className="text-[12px] font-semibold">Quotation activity</p><p className="mt-0.5 text-[10px] text-muted">Emails, calls, messages, and internal notes</p></div><ActionButton variant="secondary" icon={Plus} onClick={onTimeline} disabled={!canWrite}>Log activity</ActionButton></div><Timeline timeline={quote.timeline}/></Card>
      </div>
      <aside className="space-y-4"><Card className="p-4"><div className="flex items-center justify-between"><div><p className="text-[11px] font-semibold">Quote summary</p><p className="mt-0.5 text-[9px] text-muted">Current document totals</p></div><Calculator size={15} className="text-[#809287]"/></div><div className="mt-4 space-y-3"><SummaryLine label="Customer" value={quote.customer}/><SummaryLine label="Contact" value={quote.contact}/><SummaryLine label="Owner" value={quote.owner}/><SummaryLine label="Valid until" value={shortDate(quote.validUntil)}/><div className="border-t border-line pt-3"><SummaryLine label="Currency" value={quote.currency}/><SummaryLine label="1 USD =" value={`${quote.fxRate.toLocaleString()} ${quote.currency}`}/></div></div><div className="mt-4 rounded-lg bg-[#f3f7f4] p-3"><p className="text-[9px] uppercase tracking-[.11em] text-[#71827a]">Total</p><p className="mt-1 font-mono text-[19px] font-semibold tracking-tight tabular-nums text-[#315e53]">{money(totals.total, quote.currency)}</p><p className="mt-1 text-[9px] text-[#829087]">{quote.items.length} items · includes {quote.taxPercent}% tax</p></div><Field label="Status"><select disabled={!canWrite} className={selectClass} value={quote.status} onChange={e => onUpdate(current => ({ ...current, status: e.target.value as Quotation["status"] }))}><option>Draft</option><option>Sent</option><option>Accepted</option><option>Expired</option></select></Field></Card>
        <Card className="p-4"><div className="flex items-center justify-between"><p className="text-[11px] font-semibold">Document style</p><SlidersHorizontal size={14} className="text-[#829087]"/></div><select disabled={!canWrite} className={`${selectClass} mt-3`} value={quote.design} onChange={e => onUpdate(current => ({ ...current, design: e.target.value as Quotation["design"] }))}><option>Slate</option><option>Paper</option><option>Bold</option></select><p className="mt-2 text-[9px] leading-4 text-muted">Manage Bill To, Ship To, field mapping, and the quote logo in Workspace settings → Documents.</p><button className="mt-2 text-[10px] font-medium text-[#315e53]" onClick={() => onUpdate(current => ({ ...current, design: state.settings.defaultDesign }))}>Use workspace default</button></Card>
        <Card className="p-4"><div className="flex items-center gap-2"><ShieldCheck size={14} className="text-[#678675]"/><p className="text-[10px] font-semibold">Calculation detail</p></div><p className="mt-2 text-[9px] leading-4 text-muted">Each line keeps its cost and markup, then multiplies the converted unit price by quantity. The quote's own FX rate is applied to every item and saved with the document.</p></Card></aside>
    </div>
  </>;
}
function TotalRow({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return <div className="flex w-full max-w-[300px] items-center justify-between gap-3"><span className="text-[10px] text-[#7b858b]">{label}{detail && <span className="ml-1 text-[9px]">· {detail}</span>}</span><span className="font-mono text-[10px] tabular-nums">{value}</span></div>;
}
function SummaryLine({ label, value }: { label: string; value: string }) {
  return <div className="flex items-start justify-between gap-3"><span className="text-[9px] text-muted">{label}</span><span className="max-w-[170px] text-right text-[9px] font-medium">{value || "—"}</span></div>;
}
function Timeline({ timeline }: { timeline: QuoteActivity[] }) {
  const ordered = [...timeline].sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
  const icon = (kind: ActivityKind) => kind === "email" ? Mail : kind === "phone" ? Phone : kind === "message" ? MessageSquare : Pencil;
  return <div className="space-y-3">{ordered.map(item => { const Icon = icon(item.kind); return <div className="flex gap-3" key={item.id}><div className="relative flex w-7 shrink-0 justify-center"><span className="z-10 flex h-7 w-7 items-center justify-center rounded-full border border-line bg-white text-[#6b8376]"><Icon size={12}/></span></div><div className="min-w-0 flex-1 rounded-lg bg-[#fafbfa] px-3 py-2.5"><div className="flex flex-wrap items-baseline justify-between gap-1"><p className="text-[10px] font-semibold">{item.title}</p><time className="text-[9px] text-muted">{shortDate(item.occurredAt)}</time></div>{item.body && <p className="mt-1 whitespace-pre-wrap text-[10px] leading-4 text-[#68747d]">{item.body}</p>}<p className="mt-1.5 text-[9px] text-[#99a2a6]">{item.author} · {item.kind}</p></div></div>; })}{ordered.length === 0 && <p className="py-5 text-center text-[10px] text-muted">No activity logged yet.</p>}</div>;
}
function CatalogPicker({ products, onClose, onAdd }: { products: Product[]; onClose: () => void; onAdd: (products: Product[]) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const available = products.filter(product => product.selected && `${product.name} ${product.sku} ${product.category}`.toLowerCase().includes(query.toLowerCase()));
  return <Modal title="Add catalogue products" description="Choose from your active product catalogue. QuickBooks rows are sample data until a live connector is authorized." onClose={onClose} wide><div className="mb-3 flex items-center justify-between gap-3"><div className="flex h-9 flex-1 items-center gap-2 rounded-lg border border-line px-3 text-muted"><Search size={13}/><input className="w-full bg-transparent text-[11px] outline-none" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search product or SKU"/></div><StatusPill tone="blue">{available.length} products</StatusPill></div><div className="max-h-[50vh] overflow-auto rounded-lg border border-line"><table className="w-full min-w-[600px] text-left"><thead><tr className="h-9 border-b border-line bg-[#fafbfa] text-[9px] text-muted"><th className="w-10 px-3"/><th className="px-2">Product</th><th className="px-2">SKU</th><th className="px-2">Source</th><th className="px-3 text-right">Unit cost</th></tr></thead><tbody className="divide-y divide-[#f0f1f2]">{available.map(product => <tr key={product.id} className="h-12 hover:bg-[#fafbfa]"><td className="px-3"><input type="checkbox" checked={selected.includes(product.id)} onChange={e => setSelected(current => e.target.checked ? [...current, product.id] : current.filter(id => id !== product.id))}/></td><td className="px-2"><p className="text-[10px] font-medium">{product.name}</p><p className="mt-0.5 text-[9px] text-muted">{product.category}</p></td><td className="px-2 font-mono text-[9px] text-muted">{product.sku || "—"}</td><td className="px-2"><StatusPill tone={product.source === "quickbooks" ? "blue" : "gray"}>{product.source === "quickbooks" ? "QuickBooks · sample" : "Write-in"}</StatusPill></td><td className="px-3 text-right font-mono text-[10px]">{money(product.unitCost, product.currency)}</td></tr>)}</tbody></table>{available.length === 0 && <p className="py-10 text-center text-[10px] text-muted">No selected catalogue products match.</p>}</div><div className="mt-4 flex items-center justify-between"><p className="text-[10px] text-muted">{selected.length} selected</p><div className="flex gap-2"><ActionButton variant="secondary" onClick={onClose}>Cancel</ActionButton><ActionButton icon={Plus} onClick={() => onAdd(products.filter(product => selected.includes(product.id)))} disabled={selected.length === 0}>Add selected</ActionButton></div></div></Modal>;
}

function ProductsView({ state, canAdmin, onSelect, onCreate }: { state: WorkspaceState; canAdmin: boolean; onSelect: (id: string, selected: boolean) => void; onCreate: () => void }) {
  const [query, setQuery] = useState("");
  const products = state.products.filter(product => `${product.name} ${product.sku} ${product.category}`.toLowerCase().includes(query.toLowerCase()));
  const selectedCount = state.products.filter(product => product.selected).length;
  return <><SectionHeader eyebrow="PRODUCT CATALOGUE" title="Products" description="Choose the items your team can add to quotations." actions={<div className="flex gap-2"><ActionButton variant="secondary" icon={RefreshCw} onClick={() => window.location.assign("/integrations")} disabled={!canAdmin}>QuickBooks setup</ActionButton><ActionButton icon={Plus} onClick={onCreate} disabled={!canAdmin}>Add write-in product</ActionButton></div>}/>
    <div className="mb-4 grid gap-3 sm:grid-cols-3"><Metric label="Catalogue products" value={state.products.length.toString()} detail="Available for quotations" icon={Package}/><Metric label="Selected for quote entry" value={selectedCount.toString()} detail="Visible in the product picker" icon={CheckCircle2}/><Metric label="QuickBooks catalogue" value={state.products.filter(p => p.source === "quickbooks").length.toString()} detail="Illustrative records · not synced" icon={Cloud}/></div>
    <Card className="overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4"><div className="flex h-9 w-full max-w-sm items-center gap-2 rounded-lg border border-line bg-white px-3 text-muted"><Search size={13}/><input className="w-full bg-transparent text-[11px] outline-none" placeholder="Search products" value={query} onChange={e => setQuery(e.target.value)}/></div><div className="flex items-center gap-2 text-[10px] text-muted"><span className="h-2 w-2 rounded-full bg-[#4c8d6a]"/>Selected products are available to your quote team</div></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left"><thead><tr className="h-10 border-b border-line bg-[#fafbfa] text-[9px] font-medium text-muted"><th className="w-12 px-4">Use</th><th className="px-2">Product</th><th className="px-2">SKU</th><th className="px-2">Category</th><th className="px-2">Source</th><th className="px-4 text-right">Unit cost</th></tr></thead><tbody className="divide-y divide-[#f0f1f2]">{products.map(product => <tr key={product.id} className="h-[58px] hover:bg-[#fbfcfb]"><td className="px-4"><input type="checkbox" checked={product.selected} disabled={!canAdmin} onChange={e => onSelect(product.id, e.target.checked)} aria-label={`Select ${product.name}`}/></td><td className="px-2"><div className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#f0f4f1] text-[#6a8476]"><Package size={13}/></span><div><p className="text-[10px] font-medium">{product.name}</p><p className="mt-0.5 max-w-[350px] truncate text-[9px] text-muted">{product.description}</p></div></div></td><td className="px-2 font-mono text-[9px] text-muted">{product.sku || "—"}</td><td className="px-2 text-[10px] text-muted">{product.category}</td><td className="px-2"><StatusPill tone={product.source === "quickbooks" ? "blue" : "gray"}>{product.source === "quickbooks" ? "QuickBooks · sample" : "Write-in"}</StatusPill></td><td className="px-4 text-right font-mono text-[10px]">{money(product.unitCost, product.currency)}</td></tr>)}</tbody></table></div><div className="border-t border-line bg-[#fcfdfc] px-4 py-3 text-[9px] leading-4 text-muted">QuickBooks product rows are illustrative to preview the selection workflow. Live product synchronization requires Intuit app credentials, OAuth authorization, and a field mapping review.</div></Card>
  </>;
}

function ContactsView({ state }: { state: WorkspaceState }) {
  const [query, setQuery] = useState("");
  const quoteContacts = state.quotations.map(quote => ({ name: quote.contact, email: quote.contactEmail, company: quote.customer, latest: quote.createdAt }));
  const rows = [...new Map([...EXAMPLE_CONTACTS, ...quoteContacts].map(person => [person.email || person.name, person])).values()].filter(person => `${person.name} ${person.email} ${person.company}`.toLowerCase().includes(query.toLowerCase()));
  return <><SectionHeader eyebrow="CUSTOMER RELATIONSHIPS" title="Contacts" description="People currently referenced by your opportunities and quotations."/><Card className="overflow-hidden"><div className="flex items-center gap-2 border-b border-line p-4"><Search size={14} className="text-muted"/><input className="w-full max-w-sm bg-transparent text-[11px] outline-none" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search contacts"/></div><div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left"><thead><tr className="h-10 border-b border-line bg-[#fafbfa] text-[9px] text-muted"><th className="px-5">Contact</th><th className="px-3">Company</th><th className="px-3">Email</th><th className="px-4">Related quotations</th></tr></thead><tbody className="divide-y divide-[#f0f1f2]">{rows.map(contact => <tr key={contact.email || contact.name} className="h-14"><td className="px-5"><div className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#edf2ee] text-[#627b6d]"><UserRound size={13}/></span><span className="text-[10px] font-medium">{contact.name}</span></div></td><td className="px-3 text-[10px]">{contact.company}</td><td className="px-3 text-[10px] text-muted">{contact.email || "—"}</td><td className="px-4 text-[10px]">{state.quotations.filter(quote => quote.contact === contact.name).length}</td></tr>)}</tbody></table></div></Card><p className="mt-3 text-[9px] text-muted">Customer and contact selectors use the workspace's linked quotation records and illustrative starter contacts. The legacy CRM Contacts directory remains available through its original API.</p></>;
}

function IntegrationsView({ state, configured, onKeywords, notice, setNotice }: { state: WorkspaceState; configured: boolean; onKeywords: (keywords: string[]) => void; notice: string; setNotice: (message: string) => void }) {
  const [keywordText, setKeywordText] = useState(state.settings.outlookSubjectKeywords.join(", "));
  useEffect(() => setKeywordText(state.settings.outlookSubjectKeywords.join(", ")), [state.settings.outlookSubjectKeywords]);
  const endpoint = "/api/power-automate/outlook/opportunities";
  const apiBase = typeof window === "undefined" ? "https://your-crm-domain" : window.location.origin;
  return <><SectionHeader eyebrow="CONNECT YOUR TOOLS" title="Integrations" description="Bring your existing products and email workflows into the quote desk."/>
    <div className="grid gap-4 xl:grid-cols-2"><IntegrationCard icon={Cloud} title="QuickBooks" badge="Setup required" description="Import QuickBooks products, SKUs, and cost data into a selectable catalogue." tone="amber"><div className="flex items-start gap-3 rounded-lg bg-[#faf8f1] p-3"><div className="mt-0.5 flex h-7 w-7 items-center justify-center rounded-md bg-white text-[#90794e]"><Package size={13}/></div><div><p className="text-[10px] font-medium">Catalogue preview available</p><p className="mt-1 text-[9px] leading-4 text-muted">The current product list demonstrates selection and quoting, but is not synced to a QuickBooks company.</p></div></div><button onClick={() => setNotice("QuickBooks is not connected. Configure an Intuit developer app and approve company access before syncing live products.")} className="mt-3 h-8 rounded-lg border border-line px-3 text-[10px] font-medium hover:bg-canvas">Connection requirements</button></IntegrationCard>
      <IntegrationCard icon={Mail} title="Outlook · via Power Automate" badge={configured ? "API key configured" : "API key needed"} description="Use a Power Automate flow to watch new Outlook messages and create matching opportunities." tone={configured ? "green" : "amber"}><div className="space-y-3"><Field label="Create opportunity when subject contains"><input className={inputClass} value={keywordText} onChange={e => setKeywordText(e.target.value)} placeholder="quotation, quote request, pricing, rfq"/></Field><div className="flex items-center justify-between gap-2"><p className="text-[9px] text-muted">Separate phrases with commas. Matching happens on the server.</p><ActionButton variant="secondary" onClick={() => onKeywords(keywordText.split(",").map(item => item.trim()).filter(Boolean))}>Save filters</ActionButton></div><div className="rounded-lg border border-line bg-[#fafbfa] p-3"><p className="text-[9px] font-semibold uppercase tracking-[.1em] text-[#77827f]">Flow destination</p><code className="mt-2 block break-all text-[10px] text-[#315e53]">{apiBase}{endpoint}</code><p className="mt-2 text-[9px] text-muted">HTTP POST · Authorization: Bearer POWER_AUTOMATE_API_KEY</p></div></div></IntegrationCard>
    </div>
    <Card className="mt-4 p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div className="flex items-start gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#eff3f1] text-[#658073]"><Zap size={16}/></span><div><h2 className="text-[12px] font-semibold">Power Automate REST API</h2><p className="mt-1 max-w-2xl text-[10px] leading-4 text-muted">Use the HTTP action after your Outlook trigger and subject condition. Requests are protected by the server-side API key and incoming messages are deduplicated by message ID.</p></div></div><StatusPill tone={configured ? "green" : "amber"}>{configured ? "Ready for API requests" : "Configure API key to activate"}</StatusPill></div><div className="mt-4 grid gap-3 lg:grid-cols-2"><ApiCard method="POST" route="/api/power-automate/outlook/opportunities" note="Filtered Outlook message → opportunity"/><ApiCard method="POST" route="/api/v1/opportunities" note="Create opportunity directly"/><ApiCard method="GET" route="/api/v1/opportunities" note="List opportunities"/><ApiCard method="GET" route="/api/power-automate/docs" note="Request and payload documentation"/></div><div className="mt-4 flex flex-wrap gap-3 border-t border-line pt-4"><Step number="1" title="Store your API key" text="Add POWER_AUTOMATE_API_KEY in project secrets."/><Step number="2" title="Create an Outlook flow" text="Trigger on new email, then pass message ID, subject, and sender."/><Step number="3" title="Test the action" text="Use the endpoint and Bearer header shown above."/></div></Card>
    <div className="mt-4 flex gap-3 rounded-xl border border-[#e8ebee] bg-white p-4"><Globe2 size={15} className="mt-0.5 shrink-0 text-[#84918c]"/><p className="text-[9px] leading-4 text-muted">Direct Microsoft Graph or QuickBooks OAuth is not connected in this preview. The API bridge is ready for Power Automate once its protected key is configured; do not treat sample product rows as accounting data.</p></div>
    {notice && <div className="fixed bottom-5 right-5 z-40 max-w-sm rounded-xl border border-line bg-white p-4 shadow-xl"><div className="flex items-start gap-3"><p className="text-[11px] leading-5">{notice}</p><button onClick={() => setNotice("")} className="text-muted"><X size={14}/></button></div></div>}
  </>;
}
function IntegrationCard({ icon: Icon, title, badge, description, tone, children }: { icon: typeof Activity; title: string; badge: string; description: string; tone: "green" | "amber"; children: ReactNode }) {
  return <Card className="p-5"><div className="flex items-start justify-between gap-3"><div className="flex items-start gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#f1f4f2] text-[#658073]"><Icon size={16}/></span><div><h2 className="text-[12px] font-semibold">{title}</h2><p className="mt-1 max-w-sm text-[10px] leading-4 text-muted">{description}</p></div></div><StatusPill tone={tone}>{badge}</StatusPill></div><div className="mt-5">{children}</div></Card>;
}
function ApiCard({ method, route, note }: { method: string; route: string; note: string }) {
  return <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white px-3 py-2.5"><span className={classNames("rounded px-1.5 py-1 font-mono text-[8px] font-bold", method === "GET" ? "bg-[#eef2f8] text-[#5d7596]" : "bg-[#eaf3ed] text-[#4c7a60]")}>{method}</span><code className="text-[9px] font-medium">{route}</code><span className="ml-auto text-[9px] text-muted">{note}</span></div>;
}
function Step({ number, title, text }: { number: string; title: string; text: string }) {
  return <div className="flex min-w-[180px] flex-1 gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#eaf2ee] text-[9px] font-semibold text-[#315e53]">{number}</span><div><p className="text-[9px] font-semibold">{title}</p><p className="mt-0.5 text-[9px] leading-4 text-muted">{text}</p></div></div>;
}

function SettingsView({ state, isAdmin, tab, setTab, updateState, memberDraft, setMemberDraft, uploadLogo }: { state: WorkspaceState; isAdmin: boolean; tab: "workspace" | "documents" | "members"; setTab: (tab: "workspace" | "documents" | "members") => void; updateState: (updater: (state: WorkspaceState) => WorkspaceState) => void; memberDraft: string; setMemberDraft: (value: string) => void; uploadLogo: (event: ChangeEvent<HTMLInputElement>) => void }) {
  const fields = state.settings.exportFields;
  const updateExport = (patch: Partial<typeof fields>) => updateState(current => ({ ...current, settings: { ...current.settings, exportFields: { ...current.settings.exportFields, ...patch } } }));
  const toggleField = (key: keyof Omit<typeof fields, "mapping">) => updateExport({ [key]: !fields[key] } as Partial<typeof fields>);
  const addMember = (event: FormEvent) => {
    event.preventDefault();
    const email = memberDraft.trim().toLowerCase();
    if (!email || state.members.some(member => member.email.toLowerCase() === email)) return;
    updateState(current => ({ ...current, members: [...current.members, { id: newId(), name: email.split("@")[0], email, role: "Editor", status: "Invited" }] }));
    setMemberDraft("");
  };
  return <><SectionHeader eyebrow="WORKSPACE CONTROL" title="Settings" description="Manage your CRM identity, team access, and quotation output."/><div className="mb-5 flex gap-1 border-b border-line">{([{id:"workspace",label:"Workspace",icon:Settings2},{id:"documents",label:"Quote documents",icon:FileText},{id:"members",label:"Members",icon:Users}] as const).map(item => {const Icon=item.icon;return <button key={item.id} onClick={() => setTab(item.id)} className={classNames("flex items-center gap-2 border-b-2 px-3 py-2.5 text-[10px]",tab===item.id?"border-[#315e53] font-semibold text-[#315e53]":"border-transparent text-muted hover:text-ink")}><Icon size={13}/>{item.label}</button>;})}</div>
    {tab === "workspace" && <div className="grid gap-4 xl:grid-cols-[1fr_320px]"><Card className="p-5"><div className="mb-5"><h2 className="text-[12px] font-semibold">Workspace identity</h2><p className="mt-1 text-[10px] text-muted">The workspace name appears across the app and generated quote documents.</p></div><div className="max-w-xl space-y-4"><Field label="Workspace name"><input disabled={!isAdmin} className={inputClass} value={state.settings.workspaceName} maxLength={120} onChange={e => updateState(current => ({ ...current, settings: { ...current.settings, workspaceName: e.target.value } }))}/></Field><Field label="Base currency"><select disabled={!isAdmin} className={selectClass} value={state.settings.baseCurrency} onChange={e => updateState(current => ({ ...current, settings: { ...current.settings, baseCurrency: e.target.value as CurrencyCode } }))}>{CURRENCIES.map(currency => <option key={currency}>{currency}</option>)}</select></Field><div className="rounded-lg bg-[#f8faf8] p-3 text-[9px] leading-4 text-muted">Admins can update the workspace label. Quotes retain their own currency and saved FX rates; changing this default does not reprice existing documents.</div></div></Card><Card className="p-5"><div className="flex items-center gap-2"><ShieldCheck size={15} className="text-[#678675]"/><h2 className="text-[11px] font-semibold">Access and data</h2></div><div className="mt-4 space-y-3"><SettingInfo label="Your access" value={isAdmin?"Workspace admin":"Team member"}/><SettingInfo label="Sign-in" value="Manus OAuth"/><SettingInfo label="Database" value="Shared managed workspace"/><div className="rounded-lg border border-[#f0e5ce] bg-[#fcf8ef] p-3 text-[9px] leading-4 text-[#8b784d]">Before adding real customer information, restrict the website's deployment visibility or add appropriate team-level access.</div></div></Card></div>}
    {tab === "documents" && <div className="grid gap-4 xl:grid-cols-[1.15fr_.85fr]"><Card className="p-5"><div className="mb-5"><h2 className="text-[12px] font-semibold">Quotation design</h2><p className="mt-1 text-[10px] text-muted">Tune the fields and labels included in generated XLSX and PDF files.</p></div><div className="grid gap-4 sm:grid-cols-2"><Field label="Default design"><select disabled={!isAdmin} className={selectClass} value={state.settings.defaultDesign} onChange={e => updateState(current => ({ ...current, settings: { ...current.settings, defaultDesign: e.target.value as WorkspaceState["settings"]["defaultDesign"] } }))}><option>Slate</option><option>Paper</option><option>Bold</option></select></Field><Field label="Logo · PNG or JPG, max 1 MB"><input disabled={!isAdmin} type="file" accept="image/png,image/jpeg" onChange={uploadLogo} className="block w-full text-[10px] file:mr-2 file:rounded-md file:border-0 file:bg-[#eff4f1] file:px-2.5 file:py-2 file:text-[10px] file:font-medium file:text-[#315e53]"/></Field></div>{state.settings.quoteLogoDataUrl && <div className="mt-3 flex items-center gap-3 rounded-lg border border-line p-3"><img src={state.settings.quoteLogoDataUrl} alt="Quote logo" className="h-10 max-w-[110px] object-contain"/><span className="text-[9px] text-muted">Logo added to the PDF header.</span><button disabled={!isAdmin} onClick={() => updateState(current => ({ ...current, settings: { ...current.settings, quoteLogoDataUrl: "" } }))} className="ml-auto text-[9px] text-red-600">Remove</button></div>}<div className="mt-5 border-t border-line pt-4"><p className="mb-3 text-[10px] font-semibold">Show or hide fields</p><div className="grid gap-y-3 sm:grid-cols-2">{([{key:"showBillTo",label:"Bill To address"},{key:"showShipTo",label:"Ship To address"},{key:"showSku",label:"SKU"},{key:"showUnitCost",label:"Unit cost"},{key:"showMarkup",label:"Markup percent"},{key:"showTax",label:"Tax and tax rate"},{key:"showFxRate",label:"Exchange rate"}] as const).map(item => <label key={item.key} className="flex items-center gap-2 text-[10px] text-[#59656b]"><input disabled={!isAdmin} type="checkbox" checked={fields[item.key]} onChange={() => toggleField(item.key)}/>{item.label}</label>)}</div></div></Card><Card className="p-5"><h2 className="text-[12px] font-semibold">Field mapping</h2><p className="mt-1 text-[10px] text-muted">Choose labels for item columns in the exported workbook and PDF.</p><div className="mt-5 space-y-3">{(Object.keys(fields.mapping) as Array<keyof typeof fields.mapping>).map(key => <Field key={key} label={key}><input disabled={!isAdmin} className={inputClass} value={fields.mapping[key]} onChange={e => updateExport({ mapping: { ...fields.mapping, [key]: e.target.value } })}/></Field>)}</div><div className="mt-5 rounded-lg bg-[#f8faf8] p-3 text-[9px] leading-4 text-muted">The XLSX contains a quotation summary sheet and a separate line-items sheet. PDF exports include a styled document layout and calculated totals.</div></Card></div>}
    {tab === "members" && <div className="grid gap-4 xl:grid-cols-[1fr_320px]"><Card className="overflow-hidden"><div className="flex items-center justify-between border-b border-line p-4"><div><h2 className="text-[12px] font-semibold">Workspace members</h2><p className="mt-1 text-[10px] text-muted">Allow teammates to work on shared opportunities and quotes.</p></div><StatusPill>{state.members.length} listed</StatusPill></div><div className="divide-y divide-[#f0f1f2]">{state.members.map(member => <div key={member.id} className="flex flex-wrap items-center gap-3 px-4 py-3"><div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#edf2ee] text-[#678173]"><UserRound size={14}/></div><div className="min-w-0 flex-1"><p className="text-[10px] font-medium">{member.name || member.email}</p><p className="mt-0.5 truncate text-[9px] text-muted">{member.email || "Team member"}</p></div>{isAdmin ? <select className="h-7 rounded-md border border-line bg-white px-2 text-[9px]" value={member.role} onChange={e => updateState(current => ({ ...current, members: current.members.map(item => item.id === member.id ? { ...item, role: e.target.value as typeof item.role } : item) }))}><option>Admin</option><option>Editor</option><option>Viewer</option></select> : <StatusPill>{member.role}</StatusPill>}<select disabled={!isAdmin} className="h-7 rounded-md border border-line bg-white px-2 text-[9px]" value={member.status} onChange={e => updateState(current => ({ ...current, members: current.members.map(item => item.id === member.id ? { ...item, status: e.target.value as typeof item.status } : item) }))}><option>Active</option><option>Invited</option></select>{isAdmin && <button onClick={() => updateState(current => ({ ...current, members: current.members.filter(item => item.id !== member.id) }))} className="rounded p-1 text-muted hover:bg-red-50 hover:text-red-600" title="Remove member"><X size={13}/></button>}</div>)}</div><form onSubmit={addMember} className="flex gap-2 border-t border-line bg-[#fcfdfc] p-4"><input disabled={!isAdmin} type="email" required className={inputClass} placeholder="teammate@company.com" value={memberDraft} onChange={e => setMemberDraft(e.target.value)}/><button disabled={!isAdmin} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#315e53] px-3 text-[10px] font-medium text-white disabled:opacity-40"><Plus size={12}/>Add member</button></form></Card><Card className="p-5"><div className="flex items-center gap-2"><Users size={15} className="text-[#718b7d]"/><h2 className="text-[11px] font-semibold">Role access</h2></div><div className="mt-4 space-y-3"><RoleInfo role="Admin" detail="Manage workspace name, members, products, export design, and all CRM records."/><RoleInfo role="Editor" detail="Create and update opportunities, quotations, products-in-quotes, and timeline activity."/><RoleInfo role="Viewer" detail="Browse opportunities and quotations without changing shared records."/></div><p className="mt-4 border-t border-line pt-3 text-[9px] leading-4 text-muted">Teammates need access to this Manus project and must sign in with the invited email before workspace permissions apply.</p></Card></div>}
  </>;
}
function SettingInfo({ label, value }: { label: string; value: string }) { return <div className="flex items-center justify-between gap-3"><span className="text-[9px] text-muted">{label}</span><span className="text-right text-[9px] font-medium">{value}</span></div>; }
function RoleInfo({ role, detail }: { role: string; detail: string }) { return <div className="rounded-lg bg-[#fafbfa] p-3"><div className="flex items-center justify-between"><p className="text-[10px] font-semibold">{role}</p><ChevronRight size={12} className="text-muted"/></div><p className="mt-1 text-[9px] leading-4 text-muted">{detail}</p></div>; }
