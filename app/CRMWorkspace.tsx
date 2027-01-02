"use client";

import { contentLines, isSoftware, warrantyLine, documentItem } from "@shared/documentItems";
import { deliveryDesign, deliveryTemplate, deliveryTitle } from "./deliveryStyle";
import { quotationLayout, cleanAddress, brandLayout } from "./quotationStyle";
import RdlQuotationDesigner from "./RdlQuotationDesigner";
import AdvancedPriceSearch from "./AdvancedPriceSearch";
import { searchCatalogue } from "@shared/productSearch";
import TenderingView from "./TenderingView";
import PowerBiConnection from "./PowerBiConnection";
import QuotationSyncCard from "./QuotationSyncCard";
import { createDeliveryRequestPdf, createQuotationPdf } from "./quotePdf";
import DocumentPreview, { workbookPreview, type PreviewFile, type PreviewState } from "./DocumentPreview";
import { calculateQuoteTotals, quoteLineTotal, quoteUnitPrice, quoteShippingTotal } from "@shared/quoteMath";
import {
  cloneDefaultWorkspaceState,
  DEFAULT_USD_TO_IQD_RATE,
  findClientReferenceConflict,

  HIGH_TECH_GROUP_QUOTE_LAYOUT,
  nextAvailableQuotationNumber,
  normalizeClientReference,
  normalizeWorkspaceState,
  returnShippedQuantity,
  type ActivityKind,
  type CurrencyCode,
  type FileAttachment,
  type Opportunity,
  type Product,
  type QuoteActivity,
  type QuoteItem,
  type QuoteLayoutElement,
  type Quotation,
  type WorkspaceState,
} from "@shared/quotes";
import {
  Activity, ArrowDownToLine, ArrowLeft, ArrowRight, Bell, Building2, Calculator,
  CheckCircle2, ChevronDown, ChevronRight, CircleDollarSign, ClipboardList,
  Cloud, ContactRound, Copy, Download, FileSpreadsheet, FileText, Filter, Globe2, KeyRound, LayoutDashboard,
  Link2, ListFilter, LockKeyhole, LogOut, Mail, MessageSquare, Package, Pencil,
  Phone, Plus, RefreshCw, Search, Send, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, Trash2, Truck,
  UserRound, Users, X, Zap,
} from "lucide-react";
import {useErbil} from "./useErbil";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";

type ApiEnvelope = {
  state: WorkspaceState;
  revision: number;
  persistent: boolean;
  canWrite: boolean;
  isAdmin: boolean;
  powerAutomateConfigured?: boolean;
  user: { name?: string | null; email?: string | null; role?: string | null; teamRole?: string | null; mustChangePassword?: boolean } | null;
};

type Section = "overview" | "opportunities" | "quotations" | "products" | "price-search" | "tendering" | "contacts" | "integrations" | "settings";
const NAV: Array<{ id: Section; label: string; icon: typeof LayoutDashboard }> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "opportunities", label: "Opportunities", icon: Activity },
  { id: "quotations", label: "Quotations", icon: FileText },
  { id: "products", label: "Products", icon: Package },
  { id: "price-search", label: "Advanced price search", icon: Search },
  { id: "tendering", label: "Tendering", icon: ClipboardList },
  { id: "contacts", label: "Contacts", icon: Users },
];
const CURRENCIES: CurrencyCode[] = ["USD", "IQD", "EUR", "GBP"];

const inputClass = "h-9 w-full rounded-lg border border-line bg-white px-3 text-[13px] text-ink outline-none transition focus:border-[#0f4ba3] focus:ring-2 focus:ring-[#4a86e8]/20";
const selectClass = `${inputClass} pr-8`;
const textAreaClass = "min-h-[74px] w-full resize-y rounded-lg border border-line bg-white px-3 py-2 text-[13px] leading-5 text-ink outline-none transition focus:border-[#0f4ba3] focus:ring-2 focus:ring-[#4a86e8]/20";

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
function isHttpUrl(value: string) {
  try { const url = new URL(value); return url.protocol === "http:" || url.protocol === "https:"; }
  catch { return false; }
}
function shortDate(value: string) {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric" }).format(parsed);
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
function defaultDateDaysAhead(days: number) {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

function Modal({ title, description, children, onClose, wide = false }: { title: string; description?: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#183561]/40 p-3 backdrop-blur-[2px]" onMouseDown={e => { if (e.currentTarget === e.target) onClose(); }}>
      <section role="dialog" aria-modal="true" className={classNames("max-h-[92vh] w-full overflow-y-auto rounded-2xl border border-line bg-panel shadow-2xl", wide ? "max-w-4xl" : "max-w-xl")}>
        <header className="flex items-start justify-between border-b border-line px-6 py-5">
          <div><h2 className="text-[17px] font-semibold tracking-tight text-[#183561]">{title}</h2>{description && <p className="mt-1 text-[12px] text-muted">{description}</p>}</div>
          <button onClick={onClose} className="rounded-md p-1.5 text-muted hover:bg-canvas" aria-label="Close"><X size={17} /></button>
        </header>
        <div className="px-6 py-5">{children}</div>
      </section>
    </div>
  );
}
function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="block min-w-0"><span className="mb-1.5 block text-[11px] font-medium text-[#3b4754]">{label}</span>{children}{hint && <span className="mt-1 block text-[10px] leading-4 text-muted">{hint}</span>}</label>;
}
function StatusPill({ children, tone = "gray" }: { children: ReactNode; tone?: "gray" | "green" | "amber" | "blue" | "red" | "violet" }) {
  const tones = {
    gray: "bg-[#f2f2f2] text-[#4b5563]",
    green: "bg-[#ebfcc4] text-[#183561]",
    amber: "bg-[#fdf3dc] text-[#8a6110]",
    blue: "bg-[#e8f0fe] text-[#0f4ba3]",
    red: "bg-[#fbe9e9] text-[#b33232]",
    violet: "bg-[#f1edfd] text-[#5c3ec7]",
  };
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-semibold ${tones[tone]}`}>{children}</span>;
}
function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-line bg-panel shadow-[0_1px_2px_rgba(24,53,97,0.03)] ${className}`}>{children}</section>;
}
function SectionHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: ReactNode }) {
  return <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><div>{eyebrow && <p className="mb-1.5 inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[.15em] text-[#0f4ba3]"><span className="htg-brand-node"/>{eyebrow}</p>}<h1 className="text-[24px] font-semibold tracking-[-.03em] text-[#183561]">{title}</h1>{description && <p className="mt-1 text-[12px] text-muted">{description}</p>}</div>{actions}</div>;
}
function ActionButton({ children, onClick, icon: Icon, variant = "primary", disabled = false }: { children: ReactNode; onClick?: () => void; icon?: typeof Plus; variant?: "primary" | "secondary" | "ghost"; disabled?: boolean }) {
  const classes = variant === "primary"
    ? "border-[#183561] bg-[#183561] text-white hover:bg-[#0f4ba3] hover:border-[#0f4ba3]"
    : variant === "secondary"
      ? "border-line bg-white text-[#183561] hover:bg-[#f2f2f2]"
      : "border-transparent bg-transparent text-[#4b5563] hover:bg-[#f2f2f2]";
  return <button type="button" disabled={disabled} onClick={onClick} className={`inline-flex h-9 items-center justify-center gap-2 rounded-lg border px-3.5 text-[12px] font-medium transition disabled:cursor-not-allowed disabled:opacity-45 ${classes}`}>{Icon && <Icon size={14} strokeWidth={1.8} />}{children}</button>;
}

export default function CRMWorkspace() {
  const pathname = usePathname();
  const market=useErbil();
  const section = (pathname?.split("/").filter(Boolean)[0] as Section | undefined) ?? "overview";
  const [state, setState] = useState<WorkspaceState>(cloneDefaultWorkspaceState);
  const [revision, setRevision] = useState(0);
  const [ready, setReady] = useState(false);
  const [persistent, setPersistent] = useState(false);
  const [canWrite, setCanWrite] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [powerAutomateConfigured, setPowerAutomateConfigured] = useState(false);
  const [user, setUser] = useState<ApiEnvelope["user"]>(null);
  const [accessError, setAccessError] = useState<"unauthenticated" | "must-change-password" | "not-member" | null>("unauthenticated");
  const [saveStatus, setSaveStatus] = useState("Loading workspace…");
  const [search, setSearch] = useState("");
  const [selectedQuoteId, setSelectedQuoteId] = useState<string | null>(null);
  const [selectedOpportunityId, setSelectedOpportunityId] = useState<string | null>(null);
  const [createOpportunityOpen, setCreateOpportunityOpen] = useState(false);
  const [createQuoteOpen, setCreateQuoteOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [productOpen, setProductOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [opportunityDraft, setOpportunityDraft] = useState({ title: "", company: "", contact: "", amount: "", currency: "USD" as CurrencyCode });
  const [quoteDraft, setQuoteDraft] = useState({ opportunityId: "", customer: "", contact: "", contactEmail: "", contactPhone: "", currency: "USD" as CurrencyCode, fxRate: "1", usdToIqdRate: "", taxPercent: "0", validUntil: defaultDateDaysAhead(30), billTo: "", shipTo: "" });
  const [activityDraft, setActivityDraft] = useState({ kind: "note" as ActivityKind, title: "", body: "", url: "" });
  const [productDraft, setProductDraft] = useState({ sku: "", name: "", category: "Services", description: "", unitCost: "0" });
  const [memberDraft, setMemberDraft] = useState("");
  const [settingsTab, setSettingsTab] = useState<"workspace" | "documents" | "members">("workspace");
  const [integrationNotice, setIntegrationNotice] = useState("");
  const [exportNotice, setExportNotice] = useState("");
  const [documentPreview, setDocumentPreview] = useState<PreviewState | null>(null);
  const previewGeneration = useRef(0);
  const closeDocumentPreview = () => { previewGeneration.current += 1; setDocumentPreview(null); };
  const openDocumentPreview = async (title: string, generate: () => Promise<PreviewFile>) => {
    const generation = ++previewGeneration.current;
    setExportNotice("");
    setDocumentPreview({ kind: "loading", title });
    try {
      const file = await generate();
      if (generation === previewGeneration.current) setDocumentPreview({ kind: "ready", file });
    } catch (error) {
      if (generation === previewGeneration.current) setDocumentPreview({ kind: "error", title, message: error instanceof Error ? error.message : "Unable to prepare the document." });
    }
  };

  // Auth form states
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNext, setPwNext] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState("");
  const [pwSuccess, setPwSuccess] = useState("");

  const lastSavedRef = useRef("");
  const liveState=useRef(state);
  liveState.current=state;
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshWorkspace = useCallback(async (background=false) => {
    if(!background)setSaveStatus("Loading workspace…");
    try {
      const response = await fetch("/api/crm/state", { cache: "no-store", credentials: "include" });
      if (!response.ok) {
        if (response.status === 401) {
          setAccessError("unauthenticated");
          setUser(null);
        } else if (response.status === 403) {
          const payload = await response.json().catch(() => ({})) as { mustChangePassword?: boolean; user?: ApiEnvelope["user"] };
          if (payload.user) setUser(payload.user);
          setAccessError(payload.mustChangePassword ? "must-change-password" : "not-member");
        } else {
          setAccessError("unauthenticated");
        }
        setPersistent(false);
        setCanWrite(false);
        setIsAdmin(false);
        return;
      }
      setAccessError(null);
      const data = await response.json() as ApiEnvelope;
      if(background && JSON.stringify(liveState.current)!==lastSavedRef.current) return false;
      const normalizedState = normalizeWorkspaceState(data.state);
      setState(normalizedState);
      setRevision(data.revision);
      setPersistent(data.persistent);
      setCanWrite(data.canWrite);
      setIsAdmin(data.isAdmin);
      setPowerAutomateConfigured(Boolean(data.powerAutomateConfigured));
      setUser(data.user);
      lastSavedRef.current = JSON.stringify(normalizedState);
      setSaveStatus(data.persistent ? (data.canWrite ? "All changes saved" : "Read-only access") : "Database setup required");
      return true;
    } catch {
      if(background)return false;
      setPersistent(false);
      setCanWrite(false);
      setAccessError("unauthenticated");
      setSaveStatus("Could not reach the CRM service");
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => { void refreshWorkspace(); }, [refreshWorkspace]);

  useEffect(() => {
    if (!ready || accessError || !canWrite || !persistent) return;
    const serialized = JSON.stringify(state);
    if (serialized === lastSavedRef.current) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    setSaveStatus("Unsaved changes");
    saveTimer.current = setTimeout(async () => {
      try {
        const response = await fetch("/api/crm/state", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ revision, state }),
        });
        if (response.status === 401) {
          setAccessError("unauthenticated");
          return;
        }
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
  }, [state, revision, ready, accessError, canWrite, persistent]);

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    setLoginError("");
    setLoginBusy(true);
    try {
      const response = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email: loginEmail.trim().toLowerCase(), password: loginPassword }),
      });
      const data = await response.json().catch(() => ({})) as { message?: string; error?: { message?: string } | string };
      if (!response.ok) {
        const errText = typeof data.error === "string" ? data.error : data.error?.message || data.message || "Invalid email or password.";
        setLoginError(errText);
        return;
      }
      setLoginPassword("");
      await refreshWorkspace();
    } catch {
      setLoginError("Unable to reach the sign-in service. Please try again.");
    } finally {
      setLoginBusy(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: "{}",
      });
    } catch {
      // Clear local state regardless
    }
    setUser(null);
    setCanWrite(false);
    setIsAdmin(false);
    setSelectedQuoteId(null);
    setSelectedOpportunityId(null);
    setAccessError("unauthenticated");
  };

  const handleChangePassword = async (event: FormEvent) => {
    event.preventDefault();
    setPwError("");
    setPwSuccess("");
    if (pwNext.length < 10) {
      setPwError("New password must be at least 10 characters long.");
      return;
    }
    if (pwNext !== pwConfirm) {
      setPwError("New password and confirmation do not match.");
      return;
    }
    setPwBusy(true);
    try {
      const response = await fetch("/api/crm/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ currentPassword: pwCurrent, newPassword: pwNext }),
      });
      const payload = await response.json().catch(() => ({})) as { error?: string; ok?: boolean };
      if (!response.ok) {
        setPwError(payload.error || "Unable to update password. Check your current password.");
        return;
      }
      setPwCurrent("");
      setPwNext("");
      setPwConfirm("");
      if (accessError === "must-change-password") {
        await refreshWorkspace();
      } else {
        setPwSuccess("Password updated successfully.");
        setTimeout(() => { setChangePasswordOpen(false); setPwSuccess(""); }, 1200);
      }
    } catch {
      setPwError("Unable to reach the password update service.");
    } finally {
      setPwBusy(false);
    }
  };

  const updateState = useCallback((updater: (current: WorkspaceState) => WorkspaceState) => {
    setState(current => updater(current));
  }, []);
  const selectedQuote = state.quotations.find(quote => quote.id === selectedQuoteId) ?? null;
  const selectedOpportunity = state.opportunities.find(opportunity => opportunity.id === selectedOpportunityId) ?? null;
  const updateQuote = (quoteId: string, updater: (quote: Quotation) => Quotation) => updateState(current => ({ ...current, quotations: current.quotations.map(quote => quote.id === quoteId ? updater(quote) : quote) }));

  const [directory, setDirectory] = useState<{ kind: DirectoryKind; done?: (kind: DirectoryKind) => void } | null>(null);
  const activeDocument = createQuoteOpen ? quoteDraft : section === "quotations" ? selectedQuote : null;
  const directoryActions = (done?: (kind: DirectoryKind) => void) => <div className="flex flex-wrap gap-2">
    {(["customer", "contact"] as const).map(kind => <ActionButton key={kind} variant="secondary" icon={Plus} disabled={!canWrite || !persistent}
      onClick={() => setDirectory({ kind, done })}>Add {kind}</ActionButton>)}
  </div>;
  function saveDirectory(customer?: DirectoryCustomer, person?: ManualContact) {
    if (!directory || !canWrite || !persistent) return;
    const same = customer && activeDocument && contactKey(customer.name) === contactKey(activeDocument.customer);
    const patch = customer && activeDocument ? {
      customer: customer.name, contact: person?.name ?? "", contactEmail: person?.email ?? "", contactPhone: person?.phone ?? "",
      ...(!same ? { billTo: customer.billTo || "", shipTo: customer.shipTo || "" } : {}),
    } : null;
    updateState(current => ({
      ...current,
      customers: customer && !current.customers.some(c => c.id === customer.id) ? [...current.customers, customer] : current.customers,
      manualContacts: person ? [...(current.manualContacts ?? []), person] : current.manualContacts,
    }));
    if (patch && createQuoteOpen) setQuoteDraft(current => ({ ...current, ...patch }));
    else if (patch && selectedQuote) updateQuote(selectedQuote.id, current => ({ ...current, ...patch }));
    directory.done?.(directory.kind);
    setDirectory(null);
  }

  const findCustomerRecord = (name: string) => state.customers.find(item => item.name.trim().toLowerCase() === name.trim().toLowerCase());
  const customerAddressDefault = (name: string) => {
    const match = findCustomerRecord(name);
    if (!match) return "";
    return match.billTo || "";
  };

  const uploadReference = async (entityType: "quote" | "opportunity", entityId: string, file: File): Promise<void> => {
    if (file.size > 20 * 1024 * 1024) throw new Error("Reference files must be 20 MB or smaller.");
    const response = await fetch("/api/crm/attachments", {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-CRM-Entity-Type": entityType,
        "X-CRM-Entity-Id": entityId,
        "X-File-Name": encodeURIComponent(file.name),
        "X-File-Type": file.type || "application/octet-stream",
      },
      credentials: "include",
      body: file,
    });
    const result = await response.json().catch(() => ({})) as { attachment?: FileAttachment; error?: string };
    if (!response.ok || !result.attachment) throw new Error(result.error || "Unable to upload this reference file.");
    const attachment = result.attachment;
    if (entityType === "quote") {
      updateQuote(entityId, current => ({ ...current, attachments: [...(current.attachments ?? []), attachment] }));
    } else {
      updateState(current => ({
        ...current,
        opportunities: current.opportunities.map(item => item.id === entityId ? { ...item, attachments: [...(item.attachments ?? []), attachment] } : item),
      }));
    }
  };

  const sectionLabel = NAV.find(item => item.id === section)?.label ?? (section === "settings" ? "Workspace settings" : section === "integrations" ? "Integrations" : "Overview");
  useEffect(()=>{
    const restore=()=>{setSelectedQuoteId(null);setSelectedOpportunityId(null);};
    window.addEventListener("popstate",restore);
    return ()=>window.removeEventListener("popstate",restore);
  },[]);
  const navigate = (next: Section) => { setSelectedQuoteId(null); setSelectedOpportunityId(null); if(next!==section) window.history.pushState(null,"",next === "overview" ? "/" : `/${next}`); window.scrollTo(0,0); };
  const currentUserFullName = () => {
    const member = state.members.find(item => item.email.toLowerCase() === (user?.email || "").toLowerCase());
    return member?.fullName?.trim() || user?.name?.trim() || user?.email || "Workspace owner";
  };

  const saveOpportunity = (event: FormEvent) => {
    event.preventDefault();
    if (!opportunityDraft.title.trim()) return;
    const matchedCustomer = findCustomerRecord(opportunityDraft.company);
    const created: Opportunity = {
      id: newId(),
      title: opportunityDraft.title.trim(),
      company: opportunityDraft.company.trim(),
      customerId: matchedCustomer?.id,
      contact: opportunityDraft.contact.trim(),
      contactEmail: matchedCustomer?.contacts.find(c => c.name.toLowerCase() === opportunityDraft.contact.trim().toLowerCase())?.email,
      stage: "New",
      amount: Math.max(0, Number(opportunityDraft.amount) || 0),
      currency: opportunityDraft.currency,
      owner: currentUserFullName(),
      source: "manual",
      updatedAt: new Date().toISOString(),
    };
    updateState(current => ({ ...current, opportunities: [created, ...current.opportunities] }));
    setOpportunityDraft({ title: "", company: "", contact: "", amount: "", currency: "USD" });
    setCreateOpportunityOpen(false);
  };

  const saveQuotation = (event: FormEvent) => {
    event.preventDefault();
    const opportunity = state.opportunities.find(item => item.id === quoteDraft.opportunityId);


    const { number, sequence } = nextAvailableQuotationNumber(state.quotations, state.settings.quoteNumbering);
    const customerName = quoteDraft.customer.trim() || "To Be Selected";
    const created: Quotation = {
      id: newId(),
      number,
      opportunityId: opportunity?.id ?? "",
      title: opportunity?.title || customerName,
      customer: customerName,
      contact: quoteDraft.contact.trim(),
      contactEmail: quoteDraft.contactEmail.trim(),
      contactPhone: quoteDraft.contactPhone.trim(),
      paymentTerms: "",
      billTo: quoteDraft.billTo.trim(),
      shipTo: quoteDraft.shipTo.trim(),
      status: "Draft",
      currency: quoteDraft.currency,
      fxRate: Math.max(0.000001, Number(quoteDraft.fxRate) || 1),
      taxPercent: Math.max(0, Number(quoteDraft.taxPercent) || 0),
      validUntil: quoteDraft.validUntil,
      creator: currentUserFullName(),
      owner: currentUserFullName(),
      design: state.settings.defaultDesign,
      showAuthorization: false,
      showSignature: false,
      items: [],
      timeline: [{ id: newId(), kind: "note", title: "Quotation created", body: opportunity ? `Created from opportunity “${opportunity.title}”.` : "New quotation draft.", author: currentUserFullName(), occurredAt: new Date().toISOString() }],
      createdAt: new Date().toISOString(),
      usdToIqdRate: Math.max(0.000001, Number(quoteDraft.usdToIqdRate) || DEFAULT_USD_TO_IQD_RATE),
    };
    updateState(current => ({
      ...current,
      quotations: [created, ...current.quotations],
      settings: { ...current.settings, quoteNumbering: { ...current.settings.quoteNumbering, nextSequence: Math.max(current.settings.quoteNumbering.nextSequence, sequence + 1) } },
    }));
    if (section === "opportunities") setSelectedQuoteId(null);
    else setSelectedQuoteId(created.id);
    setCreateQuoteOpen(false);
    setQuoteDraft({ opportunityId: "", customer: "", contact: "", contactEmail: "", contactPhone: "", currency: "USD", fxRate: "1", usdToIqdRate: "", taxPercent: "0", validUntil: defaultDateDaysAhead(30), billTo: "", shipTo: "" });
  };

  const addWriteInItem = (quote: Quotation) => {
    const item: QuoteItem = { id: newId(), source: "write_in", sku: "", description: "New manual item", quantity: 1, unitCost: 0, markupPercent: 30 };
    updateQuote(quote.id, current => ({ ...current, items: [...current.items, item] }));
  };
  const addCatalogItems = (quote: Quotation, chosen: Product[]) => {
    const items: QuoteItem[] = chosen.map(product => ({ id: newId(), source: product.source, productId: product.id, sku: product.sku, description: product.description?.trim() || product.name, quantity: 1, unitCost: product.unitCost, markupPercent: 30 }));
    updateQuote(quote.id, current => ({ ...current, items: [...current.items, ...items] }));
    setCatalogOpen(false);
  };
  const addTimelineEntry = (event: FormEvent, quote: Quotation) => {
    event.preventDefault();
    if (!activityDraft.title.trim()) return;
    const entry: QuoteActivity = { id: newId(), kind: activityDraft.kind, title: activityDraft.title.trim(), body: activityDraft.body.trim(), url: isHttpUrl(activityDraft.url.trim()) ? activityDraft.url.trim() : undefined, author: user?.name || user?.email || "Workspace owner", occurredAt: new Date().toISOString() };
    updateQuote(quote.id, current => ({ ...current, timeline: [entry, ...current.timeline] }));
    setActivityDraft({ kind: "note", title: "", body: "", url: "" });
    setTimelineOpen(false);
  };

  useEffect(()=>{
    if(market.value) setQuoteDraft(current=>current.usdToIqdRate?current:({...current,usdToIqdRate:String(market.value),fxRate:current.currency==="IQD"&&!current.fxRate?String(market.value):current.fxRate}));
  },[market.value,createQuoteOpen]);
  const openQuoteForOpportunity = (opportunity: Opportunity) => {
    const customerRecord = findCustomerRecord(opportunity.company);
    const primaryContact = customerRecord?.contacts.find(c => c.name.toLowerCase() === opportunity.contact.toLowerCase()) ?? customerRecord?.contacts[0];
    const address = customerAddressDefault(opportunity.company);
    setQuoteDraft(current => ({
      ...current,
      usdToIqdRate: market.value ? String(market.value) : "",
      opportunityId: opportunity.id,
      customer: opportunity.company || customerRecord?.name || "",
      contact: opportunity.contact || primaryContact?.name || "",
      contactEmail: opportunity.contactEmail || primaryContact?.email || "",
      contactPhone: primaryContact?.phone || "",
      billTo: customerRecord?.billTo ?? address,
      shipTo: customerRecord?.shipTo ?? address,
    }));
    setCreateQuoteOpen(true);
  };

  const openNewQuote = () => {
    const opportunity = state.opportunities.find(item => !["Won", "Lost"].includes(item.stage));
    const fallbackCustomer = state.customers[0];
    const customerName = opportunity?.company || fallbackCustomer?.name || "";
    const customerRecord = findCustomerRecord(customerName);
    const primaryContact = customerRecord?.contacts[0];
    const address = customerAddressDefault(customerName);
    setQuoteDraft(current => ({
      ...current,
      usdToIqdRate: market.value ? String(market.value) : "",
      opportunityId: opportunity?.id ?? "",
      customer: customerName,
      contact: opportunity?.contact || primaryContact?.name || "",
      contactEmail: opportunity?.contactEmail || primaryContact?.email || "",
      contactPhone: primaryContact?.phone || "",
      billTo: customerRecord?.billTo ?? address,
      shipTo: customerRecord?.shipTo ?? address,
    }));
    setCreateQuoteOpen(true);
  };

  const exportExcel = (quote: Quotation) => openDocumentPreview("Quotation Excel", async () => {
    const XLSX = await import("xlsx");
    const fields = state.settings.exportFields;
    const totals = calculateQuoteTotals(quote);
    const supplierName = state.settings.documentSupplierName || state.settings.workspaceName;
    const supplierContact = [
      state.settings.documentContactName || quote.owner,
      state.settings.documentContactPhone,
      state.settings.documentContactEmail,
    ].filter(Boolean).join(" · ");
    const summary: Array<Array<string | number>> = [
      [supplierName, "QUOTATION"],
      ["Supplier / Prepared By", supplierContact || quote.owner],
    ];
    if (fields.showQuoteNumber) summary.push(["Quotation number", quote.number]);
    if (quote.clientReference?.trim()) summary.push(["Client ref. / RFQ", quote.clientReference]);
    if (quote.quickbooksQuoteNumber?.trim()) summary.push(["QuickBooks quotation no.", quote.quickbooksQuoteNumber]);
    if (fields.showTitle) summary.push(["Title", quote.title]);
    if (fields.showCustomer) summary.push(["Customer", quote.customer]);
    if (fields.showContact) summary.push(["Contact", quote.contact]);
    if (fields.showContactEmail && quote.contactEmail) summary.push(["Contact email", quote.contactEmail]);
    if (fields.showContactPhone && quote.contactPhone) summary.push(["Contact phone", quote.contactPhone]);
    if (state.settings.showPaymentDetails && quote.paymentTerms?.trim()) summary.push(["Payment terms", quote.paymentTerms]);
    if (fields.showOwner) summary.push(["Prepared by", quote.owner]);
    if (fields.showStatus) summary.push(["Status", quote.status]);
    if (fields.showValidUntil) summary.push(["Valid until", quote.validUntil]);
    if (fields.showCurrency) summary.push(["Currency", quote.currency]);
    const bill = fields.showBillTo ? cleanAddress(quote.billTo, quote.customer) : "";
    const ship = fields.showShipTo ? cleanAddress(quote.shipTo, quote.customer) : "";
    if (bill) summary.push([ship === bill ? "Address" : "Bill To", bill]);
    if (ship && ship !== bill) summary.push(["Ship To", ship]);
    if (fields.showFxRate) summary.push(["Exchange rate · 1 USD", quote.fxRate]);
    if (fields.showCostSubtotal) summary.push(["Cost subtotal", totals.costSubtotal]);
    if (fields.showMarkupAmount) summary.push(["Profit amount", totals.markupAmount]);
    if (fields.showSubtotal) summary.push(["Subtotal", totals.subtotal]);

    if (totals.discountAmount > 0) summary.push(["Discount", -totals.discountAmount]);
    if (fields.showTaxTotal) summary.push(["Tax", totals.taxAmount]);
    if (fields.showGrandTotal) summary.push(["Total", totals.total]);
    const columns = [
      ...(fields.showSku ? [{ key: "sku", label: fields.mapping.sku }] : []),
      ...(fields.showDescription ? [{ key: "description", label: fields.mapping.description }] : []),
      ...(fields.showQuantity ? [{ key: "quantity", label: fields.mapping.quantity }] : []),
      ...(fields.showQuantity ? [{ key: "unit", label: "Unit" }] : []),
      ...(fields.showUnitCost ? [{ key: "unitCost", label: fields.mapping.unitCost }] : []),
      ...(fields.showMarkup ? [{ key: "markup", label: fields.mapping.markup }] : []),
      ...(fields.showDiscount ? [{ key: "discount", label: fields.mapping.discount }] : []),

      ...(fields.showTax ? [{ key: "taxPercent", label: fields.mapping.taxPercent }, { key: "taxAmount", label: fields.mapping.taxAmount }] : []),
      { key: "availability", label: fields.mapping.availability },
      ...(fields.showSupplier ? [{ key: "supplier", label: fields.mapping.supplier }] : []),
      ...(fields.showQuantityToShip ? [{ key: "toShip", label: fields.mapping.quantityToShip }] : []),
      ...(fields.showQuantityShipped ? [{ key: "shipped", label: fields.mapping.quantityShipped }] : []),
      ...(fields.showQuantityInvoiced ? [{ key: "invoiced", label: fields.mapping.quantityInvoiced }] : []),
      ...(fields.showUnitPrice ? [{ key: "unitPrice", label: fields.mapping.unitPrice }] : []),
      ...(fields.showLineTotal ? [{ key: "lineTotal", label: fields.mapping.lineTotal }] : []),
    ];
    const items = [columns.map(column => column.label), ...quote.items.filter(documentItem).map(item => columns.map(column => {
      if (column.key === "sku") return item.sku;
      if (column.key === "description") return [contentLines(item.description), warrantyLine(quote,item,fields.showWarranty)].filter(Boolean).join("\n");
      if (column.key === "quantity") return item.quantity;
      if (column.key === "unit") return item.unit || "Each";
      if (column.key === "unitCost") return item.unitCost * quote.fxRate;
      if (column.key === "markup") return item.markupPercent;
      if (column.key === "discount") return item.lineDiscountPercent ?? 0;

      if (column.key === "taxPercent") return item.lineTaxPercent ?? quote.taxPercent;
      if (column.key === "taxAmount") return quoteLineTotal(item, quote.fxRate) * Math.max(0, item.lineTaxPercent ?? quote.taxPercent) / 100;
      if (column.key === "warranty") return item.warranty || "";
      if (column.key === "availability") return item.availability || "";
      if (column.key === "supplier") return [item.providerName, item.providerPhone].filter(Boolean).join(" · ");
      if (column.key === "toShip") return item.quantityToShip ?? 0;
      if (column.key === "shipped") return item.quantityShipped ?? 0;
      if (column.key === "invoiced") return item.quantityInvoiced ?? 0;
      if (column.key === "unitPrice") return quoteUnitPrice(item, quote.fxRate);
      return quoteLineTotal(item, quote.fxRate);
    }))];
    const workbook = XLSX.utils.book_new();
    const cover = XLSX.utils.aoa_to_sheet(summary.filter(row => String(row[1] ?? "").trim()));
    const detail = XLSX.utils.aoa_to_sheet(items);
    cover["!cols"] = [{ wch: 25 }, { wch: 58 }];
    detail["!cols"] = columns.map(column => ({ wch: Math.max(14, column.key === "description" ? 62 : column.label.length + 4) }));
    XLSX.utils.book_append_sheet(workbook, cover, "Quotation");
    XLSX.utils.book_append_sheet(workbook, detail, "Items");
    return workbookPreview(XLSX, workbook, "Quotation Excel", `${quote.number}.xlsx`);
  });

  const exportPdf = (quote: Quotation, format: "iqd" | "usd" | "technical") => {
    const title = format === "technical" ? "Technical quotation" : "Quotation " + format.toUpperCase();
    return openDocumentPreview(title, async () => ({ title, ...await createQuotationPdf(quote, format, state.settings) }));
  };

  const exportItemsExcel = (quote: Quotation) => openDocumentPreview("Quotation items", async () => {
    const XLSX = await import("xlsx");
    const headers = ["Item ID", "Source", "SKU", "Description", "Quantity", "Unit", "Cost", "Profit Margin %", "Manual Sale Unit Price", "Discount %", "Line Tax %", "Availability", "Warranty", "Supplier Information", "Qty To Be Shipped", "Qty Shipped"];
    const rows: Array<Array<string | number>> = quote.items.filter(documentItem).map(item => [
      item.id, item.source, item.sku, item.description, item.quantity, item.unit || "Each", item.unitCost, item.markupPercent,
      item.salePrice ?? "", item.lineDiscountPercent ?? "", item.lineTaxPercent ?? "", item.availability ?? "", item.warranty ?? "",
      [item.providerName ?? "", item.providerPhone ? `Phone: ${item.providerPhone}` : ""].filter(Boolean).join("\n"),
      item.quantityToShip ?? 0, item.quantityShipped ?? 0,
    ]);
    const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    sheet["!cols"] = headers.map(header => ({ wch: Math.max(14, header.length + 3) }));
    const guide = XLSX.utils.aoa_to_sheet([
      ["Quotation item spreadsheet schema"],
      ["Edit rows on the Items sheet, keeping its header names. Re-import to replace this quotation's item lines."],
      ["Manual Sale Unit Price", "Leave blank to calculate from Cost and Profit Margin %. Sale price = cost / (1 - margin)."],
      ["Unit", "Unit of measure, for example Each, Box, or Meter."],
      ["Availability", "Availability or lead time shown with the quotation item."],
      ["Warranty", "Warranty term shown with the quotation item."],
      ["Line Tax %", "Leave blank to use the quotation-level tax rate."],
      ["Supplier Information", "Supplier name on line one; optional phone on a line beginning Phone:."],
      ["Qty Shipped", "Read-only tracking value; imports cannot change shipped quantities."],
    ]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Items");
    XLSX.utils.book_append_sheet(workbook, guide, "Schema");
    return workbookPreview(XLSX, workbook, "Quotation items", `${quote.number}-items.xlsx`);
  });

  const importItemsExcel = async (quote: Quotation, file: File) => {
    if (typeof window !== "undefined" && !window.confirm("Importing this spreadsheet will replace the quotation's current item lines. Shipped quantities will remain unchanged. Continue?")) return;
    const XLSX = await import("xlsx");
    const workbook = XLSX.read(await file.arrayBuffer());
    const sheet = workbook.Sheets.Items ?? workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet) { setSaveStatus("The workbook has no Items sheet"); return; }
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
    const existing = new Map(quote.items.map(item => [item.id, item]));
    const number = (value: unknown, fallback = 0) => value === "" || value == null ? fallback : Number.isFinite(Number(value)) ? Number(value) : fallback;
    const optionalNumber = (value: unknown) => value === "" || value == null ? undefined : number(value);
    const imported: QuoteItem[] = rows.flatMap(row => {
      const description = String(row.Description ?? "").trim();
      if (!description) return [];
      const id = String(row["Item ID"] ?? "").trim();
      const previous = existing.get(id);
      const supplierText = String(row["Supplier Information"] ?? "").trim();
      const supplierParts = supplierText.split(/\r?\n/).map(part => part.trim()).filter(Boolean);
      const phoneLine = supplierParts.find(part => /^(phone|tel)\s*:/i.test(part)) ?? "";
      const providerPhone = phoneLine ? phoneLine.replace(/^(phone|tel)\s*:\s*/i, "") : (supplierParts.length > 1 ? supplierParts[1] : "");
      const providerName = supplierParts.find(part => part !== phoneLine) ?? "";
      const salePrice = optionalNumber(row["Manual Sale Unit Price"]);
      const lineTaxPercent = optionalNumber(row["Line Tax %"]);
      return [{
        ...(previous ?? {}),
        id: previous?.id ?? newId(),
        source: String(row.Source ?? "").toLowerCase() === "quickbooks" ? "quickbooks" : previous?.source ?? "write_in",
        sku: String(row.SKU ?? "").trim(),
        description,
        quantity: Math.max(0, number(row.Quantity, 1)),
        unit: String(row.Unit ?? row.UOM ?? "Each").trim() || "Each",
        unitCost: Math.max(0, number(row.Cost)),
        markupPercent: number(row["Profit Margin %"] ?? row["Markup %"], 30),
        salePrice: salePrice === undefined ? undefined : Math.max(0, salePrice),
        lineDiscountPercent: Math.min(100, Math.max(0, number(row["Discount %"], "Discount %" in row ? 0 : previous?.lineDiscountPercent ?? 0))),
        lineTaxPercent: lineTaxPercent === undefined ? undefined : Math.max(0, lineTaxPercent),
        availability: String(row.Availability ?? "").trim(),
        warranty: String(row.Warranty ?? "").trim(),
        providerName,
        providerPhone,
        quantityToShip: Math.max(0, number(row["Qty To Be Shipped"])),
        quantityShipped: previous?.quantityShipped ?? 0,
      }];
    });
    updateQuote(quote.id, current => ({ ...current, items: imported }));
    setSaveStatus(`${imported.length} item${imported.length === 1 ? "" : "s"} imported`);
  };

  const exportPurchaseOrder = (quote: Quotation) => openDocumentPreview("Purchase order", async () => {
    const XLSX = await import("xlsx");
    const groups = new Map<string, QuoteItem[]>();
    for (const item of quote.items.filter(documentItem)) {
      const key = `${(item.providerName ?? "Unassigned").trim().toLowerCase()}\u0000${(item.providerPhone ?? "").trim()}`;
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    const supplierCompany = state.settings.documentSupplierName || state.settings.workspaceName;
    const companyContact = [
      state.settings.documentContactName || quote.owner,
      state.settings.documentContactPhone,
      state.settings.documentContactEmail,
    ].filter(Boolean).join(" · ");
    const rows: Array<Array<string | number>> = [
      [supplierCompany, "PURCHASE ORDER"],
      ["Company Contact", companyContact || quote.owner],
      ["Quotation", quote.number],
      ["Customer", quote.customer],
      ["Requested by", quote.owner],
      ["Currency", "USD"],
      ["Vendor / Supplier Information", "SKU", "Item Description", "Quantity", "Unit Cost", "Line Cost", "Shipping Status"],
    ];
    for (let i=rows.length-2; i>0; i--) if (!String(rows[i][1] ?? "").trim()) rows.splice(i,1);
    const merges: Array<{ s: { r: number; c: number }; e: { r: number; c: number } }> = [];
    for (const items of groups.values()) {
      const start = rows.length;
      const first = items[0];
      const info = [first.providerName || "Unassigned", first.providerPhone ? `Phone: ${first.providerPhone}` : ""].filter(Boolean).join("\n");
      for (const item of items) {
        const cost = item.providerUnitCost ?? item.unitCost;
        rows.push([info, item.sku, contentLines(item.description), item.quantity, cost, cost * item.quantity, item.purchaseOrderShippingStatus ?? "Pending"]);
      }
      if (items.length > 1) merges.push({ s: { r: start, c: 0 }, e: { r: rows.length - 1, c: 0 } });
    }
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    sheet["!cols"] = [{ wch: 28 }, { wch: 16 }, { wch: 42 }, { wch: 12 }, { wch: 16 }, { wch: 16 }, { wch: 18 }];
    sheet["!merges"] = merges;
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Purchase Order");
    return workbookPreview(XLSX, workbook, "Purchase order", `${quote.number}-purchase-order.xlsx`);
  });

  const exportDeliveryRequest = (quote: Quotation) => {
    const requestedItems = quote.items.map(item => ({
      item,
      quantity: Math.min(Math.max(0, item.quantityToShip ?? 0), Math.max(0, item.quantity - (item.quantityShipped ?? 0))),
    })).filter(row => row.quantity > 0 && documentItem(row.item));
    if (!requestedItems.length) {
      setExportNotice("Enter a quantity to be shipped on at least one item line first.");
      return;
    }
    const snapshot = JSON.stringify(quote);
    const quantities = new Map(requestedItems.map(row => [row.item.id, row.quantity]));
    return openDocumentPreview("Delivery request", async () => ({
      title: "Delivery request",
      ...await createDeliveryRequestPdf(quote, state.settings),
      delivery: true,
      beforeDownload: () => {
        const current = liveState.current.quotations.find(item => item.id === quote.id);
        if (!current || JSON.stringify(current) !== snapshot)
          throw new Error("The quotation changed while you were reviewing it. Close this preview and generate a fresh delivery request.");
      },
      afterDownload: () => {
        const occurredAt = new Date().toISOString();
        updateQuote(quote.id, current => ({
          ...current,
          items: current.items.map(item => {
            const quantity = quantities.get(item.id);
            return quantity === undefined ? item : { ...item, quantityShipped: (item.quantityShipped ?? 0) + quantity, quantityToShip: 0 };
          }),
          timeline: [{ id: newId(), kind: "note", title: "Delivery request generated", body: `Generated a delivery request for ${requestedItems.reduce((sum, row) => sum + row.quantity, 0)} item units.`, author: user?.name || user?.email || quote.owner, occurredAt }, ...current.timeline],
        }));
      },
    }));
  };

  const returnShippedItems = (quote: Quotation, itemId: string, quantity: number) => {
    const occurredAt = new Date().toISOString();
    updateQuote(quote.id, current => {
      const target = current.items.find(item => item.id === itemId);
      if (!target) return current;
      const result = returnShippedQuantity(target, quantity);
      if (result.returnedQuantity <= 0) return current;
      return {
        ...current,
        items: current.items.map(item => item.id === itemId ? result.item : item),
        timeline: [{ id: newId(), kind: "note", title: "Shipment quantity returned/corrected", body: `${result.returnedQuantity} unit${result.returnedQuantity === 1 ? "" : "s"} removed from shipped quantity for ${target.description}.`, author: user?.name || user?.email || quote.owner, occurredAt }, ...current.timeline],
      };
    });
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

  const uploadBanner = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type) || file.size > 1024 * 1024) {
      setSaveStatus("Choose a PNG/JPG document image under 1 MB");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => updateState(current => ({ ...current, settings: { ...current.settings, quoteBannerDataUrl: String(reader.result || "") } }));
    reader.readAsDataURL(file);
    event.target.value = "";
  };

  const pageActions = section === "opportunities"
    ? <ActionButton icon={Plus} onClick={() => setCreateOpportunityOpen(true)} disabled={!canWrite || !persistent}>New opportunity</ActionButton>
    : section === "quotations" && !selectedQuote
      ? <ActionButton icon={Plus} onClick={openNewQuote} disabled={!canWrite || !persistent}>Create quotation</ActionButton>
      : section === "products"
        ? <ActionButton icon={Plus} onClick={() => setProductOpen(true)} disabled={!isAdmin || !persistent}>Add write-in product</ActionButton>
        : undefined;

  // STRICT LOGIN-ONLY GATE: render nothing of the CRM shell until authenticated and authorized
  if (!ready) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-[#f2f2f2] px-4 text-[#183561]">
        <div className="flex flex-col items-center gap-4">
          <img src="/brand/high-tech-symbol.png" alt="High Tech Group" className="h-14 w-14 rounded-2xl shadow-sm"/>
          <div className="flex items-center gap-2 text-[12px] font-medium text-[#5f6873]">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#71f05f]"/>
            Connecting to High Tech Group CRM…
          </div>
        </div>
      </main>
    );
  }

  if (accessError) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f2f2f2] px-4 py-10 text-ink">
        <div className="w-full max-w-[440px] overflow-hidden rounded-2xl border border-line bg-white shadow-xl">
          <div className="htg-navy-gradient px-8 py-7 text-white">
            <div className="flex items-center gap-3.5">
              <img src="/brand/high-tech-symbol.png" alt="High Tech Group" className="h-11 w-11 rounded-xl border border-white/20 bg-white/10 object-contain p-1"/>
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-[16px] font-semibold tracking-tight text-white">High Tech Group</p>
                  <span className="htg-brand-node"/>
                </div>
                <p className="mt-0.5 text-[10px] font-medium uppercase tracking-[.16em] text-white/75">Enterprise Sales &amp; Quotations CRM</p>
              </div>
            </div>
          </div>

          <div className="px-8 py-7">
            {accessError === "unauthenticated" && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <h1 className="text-[20px] font-semibold tracking-tight text-[#183561]">Sign in to your workspace</h1>
                  <p className="mt-1 text-[12px] leading-5 text-muted">Use your <code className="rounded bg-[#f2f2f2] px-1 py-0.5 text-[11px] text-[#183561]">@hightech.iq</code> email address and password.</p>
                </div>
                {loginError && <div role="alert" className="rounded-lg border border-[#d84a4a]/30 bg-[#fbe9e9] px-3.5 py-2.5 text-[12px] font-medium text-[#b33232]">{loginError}</div>}
                <Field label="Work email">
                  <input autoFocus required type="email" autoComplete="email" placeholder="name@hightech.iq" className={inputClass} value={loginEmail} onChange={e => setLoginEmail(e.target.value)}/>
                </Field>
                <Field label="Password">
                  <input required type="password" autoComplete="current-password" placeholder="Enter your password" className={inputClass} value={loginPassword} onChange={e => setLoginPassword(e.target.value)}/>
                </Field>
                <button type="submit" disabled={loginBusy} className="mt-2 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#183561] px-4 text-[13px] font-semibold text-white transition hover:bg-[#0f4ba3] disabled:opacity-50">
                  <LockKeyhole size={15}/>{loginBusy ? "Signing in…" : "Sign in"}
                </button>
                <div className="flex items-center justify-between border-t border-line pt-4 text-[10px] text-muted">
                  <span className="inline-flex items-center gap-1.5"><ShieldCheck size={12} className="text-[#0f4ba3]"/>Max 2 active devices</span>
                  <span>Auto sign-out after 5h idle</span>
                </div>
              </form>
            )}

            {accessError === "must-change-password" && (
              <form onSubmit={handleChangePassword} className="space-y-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ebfcc4] px-2.5 py-1 text-[10px] font-semibold text-[#183561]"><KeyRound size={11}/>First-login security step</span>
                  <h1 className="mt-3 text-[20px] font-semibold tracking-tight text-[#183561]">Set your new password</h1>
                  <p className="mt-1 text-[12px] leading-5 text-muted">Signed in as <strong className="text-[#183561]">{user?.email || "your account"}</strong>. Replace your temporary password with a personal password of at least 10 characters.</p>
                </div>
                {pwError && <div role="alert" className="rounded-lg border border-[#d84a4a]/30 bg-[#fbe9e9] px-3.5 py-2.5 text-[12px] font-medium text-[#b33232]">{pwError}</div>}
                <Field label="Current temporary password">
                  <input autoFocus required type="password" autoComplete="current-password" className={inputClass} value={pwCurrent} onChange={e => setPwCurrent(e.target.value)}/>
                </Field>
                <Field label="New password" hint="Minimum 10 characters. Use uppercase, lowercase, numbers, and symbols.">
                  <input required type="password" minLength={10} autoComplete="new-password" className={inputClass} value={pwNext} onChange={e => setPwNext(e.target.value)}/>
                </Field>
                <Field label="Confirm new password">
                  <input required type="password" minLength={10} autoComplete="new-password" className={inputClass} value={pwConfirm} onChange={e => setPwConfirm(e.target.value)}/>
                </Field>
                <button type="submit" disabled={pwBusy} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#183561] px-4 text-[13px] font-semibold text-white transition hover:bg-[#0f4ba3] disabled:opacity-50">
                  <KeyRound size={15}/>{pwBusy ? "Updating password…" : "Save new password & enter CRM"}
                </button>
                <button type="button" onClick={() => void handleSignOut()} className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-line text-[12px] font-medium text-muted hover:bg-[#f2f2f2]">
                  <LogOut size={13}/>Sign out
                </button>
              </form>
            )}

            {accessError === "not-member" && (
              <div className="space-y-4 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#fbe9e9] text-[#d84a4a]"><LockKeyhole size={20}/></div>
                <h1 className="text-[20px] font-semibold tracking-tight text-[#183561]">Workspace access required</h1>
                <p className="text-[12px] leading-5 text-muted">The account <strong className="text-[#183561]">{user?.email || "currently signed in"}</strong> is not listed as an active High Tech Group CRM member. Ask your administrator to activate it under Settings → Members.</p>
                <button type="button" onClick={() => void handleSignOut()} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#183561] px-4 text-[13px] font-semibold text-white transition hover:bg-[#0f4ba3]">
                  <LogOut size={14}/>Sign out and switch account
                </button>
              </div>
            )}
          </div>
        </div>
      </main>
    );
  }

  return (
    <div className="crm-shell mx-auto flex min-h-dvh w-full bg-canvas text-ink">
      <aside className="no-print sticky top-0 z-30 hidden h-dvh w-[clamp(210px,15vw,240px)] shrink-0 overflow-y-auto flex-col border-r border-line bg-white lg:flex">
        <div className="flex h-[66px] items-center gap-3 border-b border-line px-5">
          <img src="/brand/high-tech-symbol.png" alt="High Tech Group" className="h-9 w-9 shrink-0 rounded-lg object-contain"/>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="truncate text-[14px] font-semibold tracking-tight text-[#183561]">{state.settings.workspaceName}</p>
              <span className="htg-brand-node shrink-0"/>
            </div>
            <p className="mt-0.5 text-[9px] font-semibold uppercase tracking-[.14em] text-[#0f4ba3]">SALES WORKSPACE</p>
          </div>
          <button className="ml-auto rounded-md p-1 text-muted hover:bg-canvas" aria-label="Workspace options" onClick={() => navigate("settings")}><ChevronDown size={15}/></button>
        </div>
        <div className="px-3 pt-4"><div className="flex h-9 items-center gap-2 rounded-lg border border-line bg-[#f2f2f2]/60 px-3 text-[11px] text-muted"><Search size={13}/><input value={search} onChange={e => setSearch(e.target.value)} className="w-full bg-transparent text-ink outline-none placeholder:text-muted" placeholder="Search workspace"/><span className="rounded border border-line bg-white px-1.5 py-0.5 font-mono text-[9px]">⌘K</span></div></div>
        <nav className="flex-1 space-y-1 px-3 pt-5">
          <p className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-[.13em] text-[#7c8590]">Workspace</p>
          {NAV.map(item => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button key={item.id} onClick={() => navigate(item.id)} className={classNames("flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[12px] transition", active ? "bg-[#183561] font-medium text-white shadow-xs" : "text-[#4b5563] hover:bg-[#f2f2f2] hover:text-[#183561]")}>
                <Icon size={15} strokeWidth={1.8} className={active ? "text-[#71f05f]" : ""}/>
                {item.label}
                {item.id === "opportunities" && <span className={classNames("ml-auto text-[10px] tabular-nums", active ? "text-white/80" : "text-muted")}>{state.opportunities.length}</span>}
              </button>
            );
          })}
          <div className="my-4 border-t border-line"/>
          <p className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-[.13em] text-[#7c8590]">Manage</p>
          {[{ id: "integrations" as const, label: "Integrations", icon: Zap }, { id: "settings" as const, label: "Settings", icon: Settings2 }].map(item => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button key={item.id} onClick={() => navigate(item.id)} className={classNames("flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[12px] transition", active ? "bg-[#183561] font-medium text-white shadow-xs" : "text-[#4b5563] hover:bg-[#f2f2f2] hover:text-[#183561]")}>
                <Icon size={15} strokeWidth={1.8} className={active ? "text-[#71f05f]" : ""}/>
                {item.label}
              </button>
            );
          })}
          <div className="htg-navy-gradient mt-7 rounded-xl p-3.5 text-white shadow-sm">
            <div className="flex items-center gap-2">
              <Sparkles size={14} className="text-[#71f05f]"/>
              <span className="text-[11px] font-semibold">Quote desk</span>
            </div>
            <p className="mt-2 text-[10px] leading-4 text-white/80">Create a branded quotation, purchase order, or delivery request.</p>
            <button onClick={openNewQuote} disabled={!canWrite || !persistent} className="mt-3 flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-[#71f05f] text-[11px] font-semibold text-[#183561] transition hover:bg-[#ebfcc4] disabled:opacity-45"><Plus size={13}/>New quotation</button>
          </div>
        </nav>
        <div className="border-t border-line px-3 py-3">
          <div className="flex items-center gap-2 rounded-lg p-1.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#183561] text-white"><UserRound size={15}/></div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-semibold text-[#183561]">{user?.name || user?.email || "Team member"}</p>
              <p className="mt-0.5 truncate text-[10px] text-muted">{humanRole(user)}</p>
            </div>
            <button className="rounded-md p-1 text-muted hover:bg-canvas" title={saveStatus} onClick={() => { if (saveStatus.includes("reload")) void refreshWorkspace(); }}><Bell size={14}/></button>
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 px-1">
            <button type="button" onClick={() => { setPwError(""); setPwSuccess(""); setChangePasswordOpen(true); }} className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-line py-1 text-[10px] font-medium text-[#183561] hover:bg-[#f2f2f2]"><KeyRound size={11}/>Password</button>
            <button type="button" onClick={() => void handleSignOut()} className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-line py-1 text-[10px] font-medium text-[#d84a4a] hover:bg-[#fbe9e9]"><LogOut size={11}/>Sign out</button>
          </div>
        </div>
      </aside>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-20 flex min-h-[58px] flex-wrap gap-2 py-2 items-center justify-between border-b border-line bg-white/95 px-4 backdrop-blur md:px-[clamp(14px,1.25vw,24px)]">
          <select aria-label="Navigate CRM" className="h-10 min-w-0 max-w-[48vw] rounded border border-line px-2 text-sm lg:hidden" value={section} onChange={e => navigate(e.target.value as Section)}>
            {NAV.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
            <option value="integrations">Integrations</option><option value="settings">Settings</option>
          </select>
          <nav aria-label="Breadcrumb" className="hidden items-center gap-2 text-[11px] text-muted lg:flex">
            <button type="button" onClick={() => navigate("overview")} className="rounded-sm font-medium hover:text-[#183561] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#183561]" aria-label={`${state.settings.workspaceName} overview`}>{state.settings.workspaceName}</button>
            <ChevronRight size={13} aria-hidden="true"/>
            <button type="button" onClick={() => selectedQuote ? setSelectedQuoteId(null) : selectedOpportunity ? setSelectedOpportunityId(null) : navigate(section)} className="rounded-sm font-semibold text-[#183561] hover:text-[#0f4ba3] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#183561]" aria-current="page" title={selectedQuote ? "Back to quotations" : selectedOpportunity ? "Back to opportunities" : `Open ${sectionLabel}`}>{selectedQuote ? selectedQuote.number : selectedOpportunity ? selectedOpportunity.title : sectionLabel}</button>
          </nav>
          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-2 border-r border-line pr-3 text-[10px] text-muted sm:flex">
              <span className={`h-2 w-2 rounded-full ${saveStatus.includes("saved") ? "bg-[#71f05f]" : saveStatus.includes("Loading") ? "bg-[#e8b246]" : "bg-[#d84a4a]"}`}/>
              {saveStatus}
            </div>
            <div className="hidden lg:block">{pageActions}</div>
            <button type="button" onClick={() => void handleSignOut()} className="inline-flex h-8 items-center gap-1 rounded-lg border border-line px-2.5 text-[11px] font-medium text-[#183561] hover:bg-[#f2f2f2] lg:hidden"><LogOut size={13}/>Sign out</button>
          </div>
        </header>

        <main className="mx-auto w-full min-w-0 flex-1 p-3 md:p-[clamp(14px,1.25vw,24px)]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 lg:hidden">
            <span role="status" className="text-xs text-muted sm:hidden">{saveStatus}</span>
            <button className="rounded-lg border border-line bg-white px-3 py-2 text-xs" onClick={() => { setPwError(""); setPwSuccess(""); setChangePasswordOpen(true); }}>Password</button>
          </div>
          {canWrite && persistent && section === "quotations" && selectedQuote && <div className="mb-3 flex justify-end"><ActionButton variant="secondary" icon={Trash2} onClick={() => {
            if (!window.confirm(`Delete quotation ${selectedQuote.number}? This cannot be undone.`)) return;
            updateState(current => ({ ...current, quotations: current.quotations.filter(quote => quote.id !== selectedQuote.id) }));
            setSelectedQuoteId(null);
          }}>Delete quotation</ActionButton></div>}
          {canWrite && persistent && section === "opportunities" && selectedOpportunity && <div className="mb-3 flex justify-end"><ActionButton variant="secondary" icon={Trash2} onClick={() => {
            if (!window.confirm(`Delete opportunity ${selectedOpportunity.title}? Linked quotations will be kept.`)) return;
            updateState(current => ({ ...current, opportunities: current.opportunities.filter(item => item.id !== selectedOpportunity.id), quotations: current.quotations.map(quote => quote.opportunityId === selectedOpportunity.id ? { ...quote, opportunityId: "" } : quote) }));
            setSelectedOpportunityId(null);
          }}>Delete opportunity</ActionButton></div>}
          {section === "overview" && <OverviewView state={state} openNewQuote={openNewQuote} newOpportunity={() => setCreateOpportunityOpen(true)} navigate={navigate} canWrite={canWrite && persistent}/>}
          {section === "opportunities" && (selectedOpportunity ? <OpportunityDetailView state={state} opportunity={selectedOpportunity} canWrite={canWrite && persistent} onBack={() => setSelectedOpportunityId(null)} onCreateQuote={() => openQuoteForOpportunity(selectedOpportunity)} onOpenQuote={quote => { navigate("quotations"); setSelectedQuoteId(quote.id); }} onUploadReference={file => uploadReference("opportunity", selectedOpportunity.id, file)} onStageChange={stage => updateState(current => ({ ...current, opportunities: current.opportunities.map(item => item.id === selectedOpportunity.id ? { ...item, stage, updatedAt: new Date().toISOString() } : item) }))}/> : <OpportunitiesView state={state} search={search} canWrite={canWrite && persistent} onCreate={() => setCreateOpportunityOpen(true)} onStageChange={(id, stage) => updateState(current => ({ ...current, opportunities: current.opportunities.map(item => item.id === id ? { ...item, stage, updatedAt: new Date().toISOString() } : item) }))} onOpenOpportunity={item => setSelectedOpportunityId(item.id)} onCreateQuote={openQuoteForOpportunity} onOpenQuote={quote => { navigate("quotations"); setSelectedQuoteId(quote.id); }}/>) }
          {section === "quotations" && (selectedQuote ? <QuotationEditor directoryActions={directoryActions()} quote={selectedQuote} state={state} canWrite={canWrite && persistent} onBack={() => setSelectedQuoteId(null)} onUpdate={updater => updateQuote(selectedQuote.id, updater)} onUploadReference={file => uploadReference("quote", selectedQuote.id, file)} onRemoveItem={itemId => updateQuote(selectedQuote.id, current => ({ ...current, items: current.items.filter(item => item.id !== itemId) }))} onReturnItem={(itemId, quantity) => returnShippedItems(selectedQuote, itemId, quantity)} onCatalog={() => setCatalogOpen(true)} onWriteIn={() => addWriteInItem(selectedQuote)} onTimeline={() => setTimelineOpen(true)} onExportExcel={() => void exportExcel(selectedQuote)} onExportPdf={format => void exportPdf(selectedQuote, format)} onExportItems={() => void exportItemsExcel(selectedQuote)} onImportItems={file => void importItemsExcel(selectedQuote, file)} onPurchaseOrder={() => void exportPurchaseOrder(selectedQuote)} onDeliveryRequest={() => void exportDeliveryRequest(selectedQuote)}/>
            : <QuotationsView directoryActions={directoryActions()} state={state} userEmail={user?.email ?? ""} canWrite={canWrite && persistent} onCreate={openNewQuote} onOpen={quote => setSelectedQuoteId(quote.id)} onDelete={ids => updateState(current => ({ ...current, quotations: current.quotations.filter(quote => !ids.includes(quote.id)) }))}/>)}
          {section === "products" && <ProductsView state={state} canAdmin={isAdmin && persistent} onSelect={(id, selected) => updateState(current => ({ ...current, products: current.products.map(product => product.id === id ? { ...product, selected } : product) }))} onCreate={() => setProductOpen(true)}/>}
          {section === "price-search" && <AdvancedPriceSearch/>}
          {section === "tendering" && <TenderingView onRefresh={()=>refreshWorkspace(true)} saved={saveStatus==="All changes saved"} isAdmin={isAdmin && persistent} state={state} canWrite={canWrite && persistent} updateState={updateState}/>}
          {section === "contacts" && <ContactsView directoryActions={directoryActions} state={state} canWrite={canWrite} persistent={persistent} onSynced={async()=>{await refreshWorkspace()}}/>}
          {section === "integrations" && <IntegrationsView state={state} configured={powerAutomateConfigured} isAdmin={isAdmin && persistent} onKeywords={keywords => updateState(current => ({ ...current, settings: { ...current.settings, outlookSubjectKeywords: keywords } }))} notice={integrationNotice} setNotice={setIntegrationNotice}/>}
          {section === "settings" && <SettingsView state={state} isAdmin={isAdmin && persistent} tab={settingsTab} setTab={setSettingsTab} updateState={updateState} memberDraft={memberDraft} setMemberDraft={setMemberDraft} uploadLogo={uploadLogo} uploadBanner={uploadBanner}/>}
        </main>
        <footer className="no-print flex items-center justify-between border-t border-line bg-white px-4 py-3 text-[10px] text-[#7c8590] md:px-8">
          <span className="inline-flex items-center gap-2"><span className="htg-brand-node"/>{state.settings.workspaceName} · Sales &amp; Quotations CRM</span>
          <span className="flex items-center gap-1.5"><ShieldCheck size={12} className="text-[#0f4ba3]"/>{persistent ? "Shared production workspace" : "Workspace offline"}</span>
        </footer>
      </div>

      {/* Shared datalists backed by live SharePoint Customers & Contacts */}
      <datalist id="crm-customers-list">
        {Array.from(new Set([...state.customers.map(c => c.name), ...(state.manualContacts ?? []).map(c => c.company).filter(Boolean)])).map(name => <option key={name} value={name}/> )}
      </datalist>
      <datalist id="crm-contacts-list">
        {state.customers.flatMap(customer => customer.contacts.map((contact, idx) => <option key={`${customer.id}-${idx}`} value={contact.name}>{customer.name}</option>))}
      </datalist>

      {documentPreview && <DocumentPreview preview={documentPreview} onClose={closeDocumentPreview}/>}
      {exportNotice && <div role="status" className="no-print fixed bottom-5 right-5 z-40 flex max-w-sm items-start gap-3 rounded-xl border border-line bg-white p-4 shadow-xl"><p className="text-[11px] leading-5 text-[#183561]">{exportNotice}</p><button onClick={() => setExportNotice("")} className="text-muted" aria-label="Dismiss notification"><X size={14}/></button></div>}

      {changePasswordOpen && (
        <Modal title="Change password" description={`Update the password for ${user?.email || "your account"}.`} onClose={() => setChangePasswordOpen(false)}>
          <form onSubmit={handleChangePassword} className="space-y-4">
            {pwError && <div role="alert" className="rounded-lg border border-[#d84a4a]/30 bg-[#fbe9e9] px-3 py-2 text-[12px] text-[#b33232]">{pwError}</div>}
            {pwSuccess && <div role="status" className="rounded-lg bg-[#ebfcc4] px-3 py-2 text-[12px] font-medium text-[#183561]">{pwSuccess}</div>}
            <Field label="Current password"><input autoFocus required type="password" className={inputClass} value={pwCurrent} onChange={e => setPwCurrent(e.target.value)}/></Field>
            <Field label="New password" hint="At least 10 characters."><input required minLength={10} type="password" className={inputClass} value={pwNext} onChange={e => setPwNext(e.target.value)}/></Field>
            <Field label="Confirm new password"><input required minLength={10} type="password" className={inputClass} value={pwConfirm} onChange={e => setPwConfirm(e.target.value)}/></Field>
            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <ActionButton variant="secondary" onClick={() => setChangePasswordOpen(false)}>Cancel</ActionButton>
              <button disabled={pwBusy} className="h-9 rounded-lg bg-[#183561] px-4 text-[12px] font-medium text-white hover:bg-[#0f4ba3] disabled:opacity-50">{pwBusy ? "Saving…" : "Update password"}</button>
            </div>
          </form>
        </Modal>
      )}

      {createOpportunityOpen && (
        <Modal title="New opportunity" description="Start a customer request in your pipeline." onClose={() => setCreateOpportunityOpen(false)}>
          <form onSubmit={saveOpportunity} className="space-y-4">
            <Field label="Opportunity name"><input autoFocus required className={inputClass} placeholder="e.g. Branch network upgrade" value={opportunityDraft.title} onChange={e => setOpportunityDraft({ ...opportunityDraft, title: e.target.value })}/></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Customer"><input list="crm-customers-list" className={inputClass} placeholder="Select or type company name" value={opportunityDraft.company} onChange={e => { const match = findCustomerRecord(e.target.value); setOpportunityDraft({ ...opportunityDraft, company: e.target.value, contact: match?.contacts[0]?.name || opportunityDraft.contact }); }}/></Field>
              <Field label="Primary contact"><input list="crm-contacts-list" className={inputClass} placeholder="Select or type contact name" value={opportunityDraft.contact} onChange={e => setOpportunityDraft({ ...opportunityDraft, contact: e.target.value })}/></Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
              <Field label="Estimated amount"><input type="number" min="0" className={inputClass} placeholder="0" value={opportunityDraft.amount} onChange={e => setOpportunityDraft({ ...opportunityDraft, amount: e.target.value })}/></Field>
              <Field label="Currency"><select className={selectClass} value={opportunityDraft.currency} onChange={e => setOpportunityDraft({ ...opportunityDraft, currency: e.target.value as CurrencyCode })}>{CURRENCIES.map(currency => <option key={currency}>{currency}</option>)}</select></Field>
            </div>
            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <ActionButton variant="secondary" onClick={() => setCreateOpportunityOpen(false)}>Cancel</ActionButton>
              <button className="h-9 rounded-lg bg-[#183561] px-4 text-[12px] font-medium text-white hover:bg-[#0f4ba3]">Create opportunity</button>
            </div>
          </form>
        </Modal>
      )}

      {createQuoteOpen && (
        <Modal title="Create quotation" description="Link the quote to an opportunity, customer, and contact." onClose={() => setCreateQuoteOpen(false)} wide>
          <form onSubmit={saveQuotation} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="From opportunity">
                <select className={selectClass} value={quoteDraft.opportunityId} onChange={e => {
                  const opportunity = state.opportunities.find(item => item.id === e.target.value);
                  const customerName = opportunity?.company || quoteDraft.customer;
                  const record = findCustomerRecord(customerName);
                  const primaryContact = record?.contacts.find(c => c.name.toLowerCase() === (opportunity?.contact || "").toLowerCase()) ?? record?.contacts[0];
                  const addr = customerAddressDefault(customerName);
                  setQuoteDraft(current => ({
                    ...current,
                    opportunityId: e.target.value,
                    customer: customerName,
                    contact: opportunity?.contact || primaryContact?.name || "",
                    contactEmail: opportunity?.contactEmail || primaryContact?.email || "",
                    contactPhone: primaryContact?.phone || "",
                    billTo: record?.billTo ?? addr,
                    shipTo: record?.shipTo ?? addr,
                  }));
                }}>
                  <option value="">Create without linking</option>
                  {state.opportunities.map(item => <option value={item.id} key={item.id}>{item.title} · {item.company || "No customer"}</option>)}
                </select>
              </Field>
              <Field label="Customer / company">
                <input required list="crm-customers-list" className={inputClass} placeholder="Select a customer or type name" value={quoteDraft.customer} onChange={e => {
                  const name = e.target.value;
                  const record = findCustomerRecord(name);
                  const primary = record?.contacts[0];
                  const addr = customerAddressDefault(name);
                  setQuoteDraft(current => ({
                    ...current,
                    customer: name,
                    contact: primary?.name ?? "",
                    contactEmail: primary?.email ?? "",
                    contactPhone: primary?.phone ?? "",
                    billTo: record?.billTo ?? addr,
                    shipTo: record?.shipTo ?? addr,
                  }));
                }}/>
              </Field>
              <QuoteContactFields key={quoteDraft.customer} state={state} value={quoteDraft} disabled={!canWrite || !persistent}
                onChange={fields => setQuoteDraft(current => ({ ...current, ...fields }))} actions={directoryActions()}/>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Bill to"><textarea className={textAreaClass} value={quoteDraft.billTo} onChange={e => setQuoteDraft({ ...quoteDraft, billTo: e.target.value })}/></Field>
              <Field label="Ship to"><textarea className={textAreaClass} value={quoteDraft.shipTo} onChange={e => setQuoteDraft({ ...quoteDraft, shipTo: e.target.value })}/></Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-5">
              <Field label="Currency"><select className={selectClass} value={quoteDraft.currency} onChange={e => setQuoteDraft({ ...quoteDraft, currency: e.target.value as CurrencyCode, fxRate: e.target.value === "USD" ? "1" : e.target.value === "IQD" ? quoteDraft.usdToIqdRate : "" })}>{CURRENCIES.map(currency => <option key={currency}>{currency}</option>)}</select></Field>
              <Field label="Exchange rate · 1 USD"><input type="number" min="0.000001" step="any" className={inputClass} required value={quoteDraft.fxRate} onChange={e => setQuoteDraft({ ...quoteDraft, fxRate: e.target.value })}/></Field>
              <Field label="USD to IQD PDF rate · 1 USD"><input type="number" min="0.000001" step="any" className={inputClass} required value={quoteDraft.usdToIqdRate} onChange={e => setQuoteDraft({ ...quoteDraft, usdToIqdRate: e.target.value })}/><span className="mt-1 block text-[9px] text-muted"><a href="https://pashadollar.com/dollar/erbil" target="_blank" rel="noreferrer">{market.label}</a></span></Field>
              <Field label="Tax %"><input type="number" min="0" step="0.01" className={inputClass} value={quoteDraft.taxPercent} onChange={e => setQuoteDraft({ ...quoteDraft, taxPercent: e.target.value })}/></Field>
              <Field label="Valid until"><input type="date" className={inputClass} value={quoteDraft.validUntil} onChange={e => setQuoteDraft({ ...quoteDraft, validUntil: e.target.value })}/></Field>
            </div>
            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <ActionButton variant="secondary" onClick={() => setCreateQuoteOpen(false)}>Cancel</ActionButton>
              <button className="h-9 rounded-lg bg-[#183561] px-4 text-[12px] font-medium text-white hover:bg-[#0f4ba3]">Create draft</button>
            </div>
          </form>
        </Modal>
      )}
      {directory && <DirectoryForm kind={directory.kind} state={state} forQuote={!!activeDocument}
        initialCompany={directory.kind === "contact" && activeDocument && activeDocument.customer !== "To Be Selected" ? activeDocument.customer : ""}
        onClose={() => setDirectory(null)} onSave={saveDirectory}/>}

      {catalogOpen && selectedQuote && <CatalogPicker products={state.products} onClose={() => setCatalogOpen(false)} onAdd={products => addCatalogItems(selectedQuote, products)}/>}
      {timelineOpen && selectedQuote && <Modal title="Log activity" description={`Add to ${selectedQuote.number}'s timeline.`} onClose={() => setTimelineOpen(false)}><form onSubmit={event => addTimelineEntry(event, selectedQuote)} className="space-y-4"><Field label="Activity type"><select className={selectClass} value={activityDraft.kind} onChange={e => setActivityDraft({ ...activityDraft, kind: e.target.value as ActivityKind })}><option value="note">Note</option><option value="email">Email</option><option value="phone">Phone call</option><option value="message">Message</option></select></Field><Field label="Title"><input className={inputClass} required value={activityDraft.title} onChange={e => setActivityDraft({ ...activityDraft, title: e.target.value })} placeholder="What happened?"/></Field><Field label="Details"><textarea className={textAreaClass} value={activityDraft.body} onChange={e => setActivityDraft({ ...activityDraft, body: e.target.value })} placeholder="Add context for your team…"/></Field><Field label="Link (optional)"><input type="url" className={inputClass} value={activityDraft.url} onChange={e => setActivityDraft({ ...activityDraft, url: e.target.value })} placeholder="https://…"/></Field><div className="flex justify-end"><button className="h-9 rounded-lg bg-[#183561] px-4 text-[12px] font-medium text-white hover:bg-[#0f4ba3]">Add to timeline</button></div></form></Modal>}
      {productOpen && <Modal title="Add write-in product" description="Add an internal catalogue item that is not synced from QuickBooks." onClose={() => setProductOpen(false)}><form onSubmit={event => { event.preventDefault(); const product: Product = { id: newId(), sku: productDraft.sku, name: productDraft.name, category: productDraft.category, description: productDraft.description || productDraft.name, unitCost: Number(productDraft.unitCost) || 0, currency: "USD", source: "write_in", selected: true }; updateState(current => ({ ...current, products: [product, ...current.products] })); setProductDraft({ sku: "", name: "", category: "Services", description: "", unitCost: "0" }); setProductOpen(false); }} className="space-y-4"><div className="grid grid-cols-2 gap-3"><Field label="Product name"><input required className={inputClass} value={productDraft.name} onChange={e => setProductDraft({ ...productDraft, name: e.target.value })}/></Field><Field label="SKU"><input className={inputClass} value={productDraft.sku} onChange={e => setProductDraft({ ...productDraft, sku: e.target.value })}/></Field></div><div className="grid grid-cols-2 gap-3"><Field label="Category"><input className={inputClass} value={productDraft.category} onChange={e => setProductDraft({ ...productDraft, category: e.target.value })}/></Field><Field label="Unit cost · USD"><input type="number" min="0" step="0.01" className={inputClass} value={productDraft.unitCost} onChange={e => setProductDraft({ ...productDraft, unitCost: e.target.value })}/></Field></div><Field label="Description"><textarea className={textAreaClass} value={productDraft.description} onChange={e => setProductDraft({ ...productDraft, description: e.target.value })}/></Field><div className="flex justify-end"><button className="h-9 rounded-lg bg-[#183561] px-4 text-[12px] font-medium text-white hover:bg-[#0f4ba3]">Add product</button></div></form></Modal>}
    </div>
  );
}

function OverviewView({ state, openNewQuote, newOpportunity, navigate, canWrite }: { state: WorkspaceState; openNewQuote: () => void; newOpportunity: () => void; navigate: (section: Section) => void; canWrite: boolean }) {
  const openOpps = state.opportunities.filter(item => !["Won", "Lost"].includes(item.stage));
  const pipelineValue = openOpps.reduce((total, item) => total + item.amount, 0);
  const quoteValue = state.quotations.reduce((total, quote) => total + calculateQuoteTotals(quote).total / Math.max(0.000001, quote.fxRate), 0);
  const waiting = state.quotations.filter(quote => quote.status === "Sent").length;
  return <>
    <SectionHeader eyebrow="WORKSPACE OVERVIEW" title="Welcome back" description="High Tech Group opportunities, quotations, and customer accounts in one place." actions={<div className="flex gap-2"><ActionButton variant="secondary" icon={Plus} disabled={!canWrite} onClick={newOpportunity}>New opportunity</ActionButton><ActionButton icon={FileText} disabled={!canWrite} onClick={openNewQuote}>Create quotation</ActionButton></div>}/>
    <div className="htg-navy-gradient mb-6 flex flex-wrap items-center gap-4 rounded-xl px-5 py-4 text-white shadow-sm">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15 text-[#71f05f]"><Sparkles size={16}/></div>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold">High Tech Group Quote &amp; Logistics Desk</p>
        <p className="mt-0.5 text-[11px] text-white/80">Generate commercial quotations, technical proposals, purchase orders, and delivery notes with unified branding.</p>
      </div>
      <button className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#71f05f] px-3.5 text-[11px] font-semibold text-[#183561] transition hover:bg-[#ebfcc4]" onClick={() => navigate("quotations")}>Open quote desk <ArrowRight size={12}/></button>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Metric label="Open opportunities" value={openOpps.length.toString()} detail="Active sales pipeline" icon={Activity} accent="blue"/>
      <Metric label="Pipeline value" value={money(pipelineValue)} detail="Open opportunity estimates" icon={CircleDollarSign} accent="navy"/>
      <Metric label="Quotation value" value={money(quoteValue)} detail={`${state.quotations.length} quotations created`} icon={Calculator} accent="violet"/>
      <Metric label="SharePoint accounts" value={state.customers.length.toString()} detail={`${waiting} quotations awaiting response`} icon={Building2} accent="green"/>
    </div>
    <div className="mt-5 grid gap-4 xl:grid-cols-[1.5fr_1fr]">
      <Card><div className="flex items-center justify-between border-b border-line px-5 py-4"><div><h2 className="text-[13px] font-semibold text-[#183561]">Recent opportunities</h2><p className="mt-0.5 text-[10px] text-muted">Keep next actions moving</p></div><button onClick={() => navigate("opportunities")} className="text-[11px] font-medium text-[#0f4ba3] hover:underline">View all <ArrowRight size={12} className="ml-1 inline"/></button></div><div className="divide-y divide-line">{state.opportunities.slice(0, 4).map(item => <div key={item.id} className="flex items-center gap-3 px-5 py-3.5"><div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#eef2f8] text-[#0f4ba3]"><Building2 size={14}/></div><div className="min-w-0 flex-1"><p className="truncate text-[12px] font-medium">{item.title}</p><p className="mt-0.5 truncate text-[10px] text-muted">{item.company || "No customer"} · {item.contact || "No contact"}</p></div><StatusPill tone={item.stage === "Negotiation" ? "amber" : item.stage === "Proposal" ? "blue" : item.stage === "Won" ? "green" : "gray"}>{item.stage}</StatusPill><span className="hidden w-24 text-right font-mono text-[11px] tabular-nums sm:block">{money(item.amount, item.currency)}</span></div>)}{state.opportunities.length === 0 && <p className="px-5 py-10 text-center text-[11px] text-muted">No opportunities yet. Create one or flag an email in Outlook.</p>}</div></Card>
      <Card><div className="flex items-center justify-between border-b border-line px-5 py-4"><div><h2 className="text-[13px] font-semibold text-[#183561]">Latest quotations</h2><p className="mt-0.5 text-[10px] text-muted">Documents in progress</p></div><button onClick={() => navigate("quotations")} className="text-[11px] font-medium text-[#0f4ba3] hover:underline">All quotes <ArrowRight size={12} className="ml-1 inline"/></button></div><div className="divide-y divide-line">{state.quotations.slice(0, 4).map(quote => <button key={quote.id} onClick={() => navigate("quotations")} className="flex w-full items-center gap-3 px-5 py-3.5 text-left hover:bg-[#fafafa]"><div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#f1edfd] text-[#8a6ce8]"><FileText size={14}/></div><div className="min-w-0 flex-1"><p className="truncate text-[12px] font-medium">{quote.title}</p><p className="mt-0.5 truncate text-[10px] text-muted">{quote.number} · {quote.customer}</p></div><StatusPill tone={quote.status === "Accepted" ? "green" : quote.status === "Sent" ? "blue" : "gray"}>{quote.status}</StatusPill><span className="hidden w-24 text-right font-mono text-[11px] tabular-nums sm:block">{money(calculateQuoteTotals(quote).total, quote.currency)}</span></button>)}{state.quotations.length === 0 && <p className="px-5 py-10 text-center text-[11px] text-muted">No quotations created yet.</p>}</div></Card>
    </div>
    <div className="mt-5 grid gap-4 md:grid-cols-3"><QuickStart icon={Users} title="SharePoint directory" body="View synchronized customers and contacts or trigger a fresh sync." onClick={() => navigate("contacts")}/><QuickStart icon={Zap} title="Power Automate flows" body="Configure Outlook opportunity capture and SharePoint sync webhooks." onClick={() => navigate("integrations")}/><QuickStart icon={Settings2} title="Customize PDF documents" body="Design quotation and delivery-note layouts, terms tables, and supplier info." onClick={() => navigate("settings")}/></div>
  </>;
}
function Metric({ label, value, detail, icon: Icon, accent = "navy" }: { label: string; value: string; detail: string; icon: typeof Activity; accent?: "navy" | "blue" | "violet" | "green" }) {
  const accentColors = { navy: "text-[#183561] bg-[#eef2f8]", blue: "text-[#0f4ba3] bg-[#e8f0fe]", violet: "text-[#8a6ce8] bg-[#f1edfd]", green: "text-[#183561] bg-[#ebfcc4]" };
  return <Card className="px-4 py-4"><div className="flex items-center justify-between"><p className="text-[11px] font-medium text-[#5f6873]">{label}</p><span className={`flex h-7 w-7 items-center justify-center rounded-lg ${accentColors[accent]}`}><Icon size={14}/></span></div><p className="mt-3 text-[23px] font-semibold tracking-[-.04em] tabular-nums text-[#183561]">{value}</p><p className="mt-1 text-[10px] text-muted">{detail}</p></Card>;
}
function QuickStart({ icon: Icon, title, body, onClick }: { icon: typeof Activity; title: string; body: string; onClick: () => void }) {
  return <button onClick={onClick} className="rounded-xl border border-line bg-white p-4 text-left transition hover:border-[#0f4ba3]/40 hover:shadow-sm"><div className="flex items-center justify-between"><div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#eef2f8] text-[#183561]"><Icon size={15}/></div><ArrowRight size={14} className="text-muted"/></div><h3 className="mt-3 text-[12px] font-semibold text-[#183561]">{title}</h3><p className="mt-1 text-[10px] leading-4 text-muted">{body}</p></button>;
}

function OpportunitiesView({ state, search, canWrite, onCreate, onStageChange, onOpenOpportunity, onCreateQuote, onOpenQuote }: { state: WorkspaceState; search: string; canWrite: boolean; onCreate: () => void; onStageChange: (id: string, stage: Opportunity["stage"]) => void; onOpenOpportunity: (opportunity: Opportunity) => void; onCreateQuote: (opportunity: Opportunity) => void; onOpenQuote: (quote: Quotation) => void }) {
  const [stageFilter, setStageFilter] = useState("All stages");
  const stages: Opportunity["stage"][] = ["New", "Qualified", "Proposal", "Negotiation", "Won", "Lost"];
  const rows = state.opportunities.filter(item => (stageFilter === "All stages" || item.stage === stageFilter) && `${item.title} ${item.company} ${item.contact}`.toLowerCase().includes(search.toLowerCase()));
  return <><SectionHeader eyebrow="SALES PIPELINE" title="Opportunities" description="Track customer requests from first conversation to decision." actions={<ActionButton icon={Plus} onClick={onCreate} disabled={!canWrite}>New opportunity</ActionButton>}/>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2 text-[11px] text-muted"><ListFilter size={14}/>{rows.length} opportunities <span className="text-[#c9cacc]">·</span>{money(rows.reduce((sum, item) => sum + item.amount, 0))} total estimate</div><div className="flex items-center gap-2"><Filter size={13} className="text-muted"/><select className="h-8 rounded-lg border border-line bg-white px-2.5 text-[11px]" value={stageFilter} onChange={e => setStageFilter(e.target.value)}><option>All stages</option>{stages.map(stage => <option key={stage}>{stage}</option>)}</select></div></div>
    <Card className="overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[920px] border-collapse text-left"><thead><tr className="h-10 border-b border-line bg-[#f2f2f2]/60 text-[10px] font-semibold text-[#5f6873]"><th className="px-5">Opportunity</th><th className="px-3">Customer / contact</th><th className="px-3">Stage</th><th className="px-3 text-right">Est. amount</th><th className="px-3">Owner</th><th className="px-3">Source</th><th className="px-4">Updated</th><th className="px-4">Quotation</th></tr></thead><tbody className="divide-y divide-line">{rows.map(item => {
      const relatedQuotes = state.quotations.filter(quote => quote.opportunityId === item.id).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      const latestQuote = relatedQuotes[0];
      return <tr key={item.id} className="h-[58px] hover:bg-[#fafafa]"><td className="px-5"><div className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#eef2f8] text-[#0f4ba3]"><Building2 size={13}/></span><div className="max-w-[250px]"><button onClick={() => onOpenOpportunity(item)} className="block truncate text-left text-[11px] font-semibold text-[#183561] hover:underline">{item.title}</button><p className="mt-0.5 truncate text-[10px] text-muted">Open opportunity</p></div></div></td><td className="px-3"><p className="text-[11px]">{item.company || "—"}</p><p className="mt-0.5 text-[10px] text-muted">{item.contact || "No contact"}</p></td><td className="px-3"><select disabled={!canWrite} className="h-7 max-w-[128px] rounded-md border border-line bg-white px-2 text-[10px]" value={item.stage} onChange={e => onStageChange(item.id, e.target.value as Opportunity["stage"])}>{stages.map(stage => <option key={stage}>{stage}</option>)}</select></td><td className="px-3 text-right font-mono text-[11px] tabular-nums">{money(item.amount, item.currency)}</td><td className="px-3 text-[10px] text-[#5f6873]">{item.owner}</td><td className="px-3">{item.source === "outlook" ? <StatusPill tone="blue"><Mail size={10} className="mr-1"/>Outlook</StatusPill> : <StatusPill>Manual</StatusPill>}</td><td className="px-4 text-[10px] text-muted">{relativeTime(item.updatedAt)}</td><td className="px-4">{latestQuote ? <div className="flex items-center gap-1.5"><button onClick={() => onOpenQuote(latestQuote)} className="font-mono text-[10px] font-semibold text-[#0f4ba3] hover:underline">{latestQuote.number}</button>{relatedQuotes.length > 1 && <button onClick={() => onOpenOpportunity(item)} className="text-[9px] text-muted hover:text-[#183561]">+{relatedQuotes.length - 1} more</button>}</div> : <button disabled={!canWrite} onClick={() => onCreateQuote(item)} className="whitespace-nowrap rounded-md border border-line px-2.5 py-1.5 text-[10px] font-medium text-[#183561] hover:bg-[#eef2f8] disabled:opacity-40">Create quote</button>}</td></tr>;
    })}{rows.length === 0 && <tr><td colSpan={8} className="py-14 text-center text-[12px] text-muted">No opportunities yet.</td></tr>}</tbody></table></div></Card>
    <div className="mt-3 flex items-center gap-2 rounded-lg border border-dashed border-[#c9cacc] px-4 py-3 text-[10px] text-muted"><Mail size={13}/><span>Outlook opportunities arrive automatically when emails are flagged in your Power Automate flow.</span></div>
  </>;
}

function OpportunityDetailView({ state, opportunity, canWrite, onBack, onCreateQuote, onOpenQuote, onStageChange, onUploadReference }: { state: WorkspaceState; opportunity: Opportunity; canWrite: boolean; onBack: () => void; onCreateQuote: () => void; onOpenQuote: (quote: Quotation) => void; onStageChange: (stage: Opportunity["stage"]) => void; onUploadReference: (file: File) => Promise<void> }) {
  const quotes = state.quotations.filter(quote => quote.opportunityId === opportunity.id).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const stages: Opportunity["stage"][] = ["New", "Qualified", "Proposal", "Negotiation", "Won", "Lost"];
  return <><button onClick={onBack} className="mb-4 inline-flex items-center gap-1.5 text-[10px] text-muted hover:text-[#183561]"><ArrowLeft size={12}/>All opportunities</button><SectionHeader eyebrow="OPPORTUNITY DETAILS" title={opportunity.title} description={`${opportunity.company || "No customer"} · ${opportunity.contact || "No contact"}`} actions={<ActionButton icon={Plus} onClick={onCreateQuote} disabled={!canWrite}>Create another quotation</ActionButton>}/>
    <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]"><Card className="space-y-4 p-5"><h2 className="text-[12px] font-semibold text-[#183561]">Opportunity</h2><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1"><SummaryLine label="Customer" value={opportunity.company}/><SummaryLine label="Primary contact" value={opportunity.contact}/><SummaryLine label="Estimated amount" value={money(opportunity.amount, opportunity.currency)}/><SummaryLine label="Owner" value={opportunity.owner}/><SummaryLine label="Source" value={opportunity.source === "outlook" ? "Outlook · Power Automate" : "Manual"}/></div><Field label="Stage"><select disabled={!canWrite} className={selectClass} value={opportunity.stage} onChange={event => onStageChange(event.target.value as Opportunity["stage"])}>{stages.map(stage => <option key={stage}>{stage}</option>)}</select></Field></Card>
      <Card className="overflow-hidden"><div className="flex items-center justify-between border-b border-line px-5 py-4"><div><h2 className="text-[12px] font-semibold text-[#183561]">Linked quotations</h2><p className="mt-0.5 text-[10px] text-muted">{quotes.length} quotation{quotes.length === 1 ? "" : "s"} linked to this opportunity</p></div><ActionButton variant="secondary" icon={Plus} onClick={onCreateQuote} disabled={!canWrite}>New quotation</ActionButton></div>{quotes.length ? <div className="divide-y divide-line">{quotes.map(quote => <button key={quote.id} onClick={() => onOpenQuote(quote)} className="flex w-full items-center gap-3 px-5 py-3.5 text-left hover:bg-[#fafafa]"><FileText size={15} className="shrink-0 text-[#0f4ba3]"/><span className="min-w-0 flex-1"><span className="block truncate text-[11px] font-medium">{quote.title}</span><span className="mt-0.5 block font-mono text-[9px] text-muted">{quote.number} · {quote.customer}</span></span><StatusPill tone={quote.status === "Accepted" ? "green" : quote.status === "Sent" ? "blue" : "gray"}>{quote.status}</StatusPill><ArrowRight size={13} className="text-muted"/></button>)}</div> : <div className="px-5 py-10 text-center"><FileText size={20} className="mx-auto text-[#c9cacc]"/><p className="mt-2 text-[11px] font-medium">No quotations yet</p><p className="mt-1 text-[10px] text-muted">Create the first quote for this opportunity.</p><div className="mt-3"><ActionButton icon={Plus} onClick={onCreateQuote} disabled={!canWrite}>Create quotation</ActionButton></div></div>}</Card>
    </div>
    <div className="mt-4"><AttachmentReferences attachments={opportunity.attachments} canWrite={canWrite} onUpload={onUploadReference}/></div>
  </>;
}

type QuoteFilterField = "number" | "title" | "customer" | "contact" | "status" | "currency" | "validUntil" | "owner" | "clientReference" | "total";
type PersonalQuoteView = { name: string; field: QuoteFilterField; query: string; status: string; columns?: QuoteFilterField[] };
const quoteFilterFields: { value: QuoteFilterField; label: string }[] = [
  { value: "number", label: "Quotation number" }, { value: "title", label: "Title" },
  { value: "customer", label: "Customer" }, { value: "contact", label: "Contact" },
  { value: "status", label: "Status" }, { value: "currency", label: "Currency" },
  { value: "validUntil", label: "Valid until" }, { value: "owner", label: "Sales contact" },
  { value: "clientReference", label: "Client reference" }, { value: "total", label: "Total" }
];
function QuotationsView({ directoryActions, state, canWrite, onCreate, onOpen, onDelete, userEmail }: { directoryActions: ReactNode; state: WorkspaceState; canWrite: boolean; onCreate: () => void; onOpen: (quote: Quotation) => void; onDelete: (ids: string[]) => void; userEmail: string }) {
  const [status, setStatus] = useState("All statuses");
  const [field, setField] = useState<QuoteFilterField>("number");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [views, setViews] = useState<PersonalQuoteView[]>([]);
  const [viewName, setViewName] = useState("");
  const [activeView, setActiveView] = useState("");
  const defaultColumns: QuoteFilterField[] = ["number", "customer", "contact", "status", "total", "validUntil"];
  const [columns, setColumns] = useState<QuoteFilterField[]>(defaultColumns);
  const storageKey = "crm-quotation-views:" + userEmail.toLowerCase();
  useEffect(() => {
    if (!userEmail) return;
    try { const saved = JSON.parse(localStorage.getItem(storageKey) || "[]"); setViews(Array.isArray(saved) ? saved : []); } catch { setViews([]); }
  }, [storageKey, userEmail]);
  const saveViews = (next: PersonalQuoteView[]) => {
    setViews(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Browser storage unavailable. */ }
  };
  const rows = state.quotations.filter(quote => (status === "All statuses" || quote.status === status) && String(field === "total" ? calculateQuoteTotals(quote).total : quote[field] ?? "").toLowerCase().includes(query.trim().toLowerCase()));
  const selectedVisible = selected.filter(id => rows.some(row => row.id === id));
  const remove = (ids: string[]) => {
    if (!ids.length || !window.confirm("Delete " + ids.length + " quotation(s)? This cannot be undone.")) return;
    onDelete(ids); setSelected(current => current.filter(id => !ids.includes(id)));
  };
  return <><SectionHeader eyebrow="CUSTOMER DOCUMENTS" title="Quotations" description="Prepare, review, and send customer-ready pricing, purchase orders, and delivery notes." actions={<div className="flex flex-wrap gap-2">{directoryActions}<ActionButton icon={Plus} onClick={onCreate} disabled={!canWrite}>Create quotation</ActionButton></div>}/>
    <Card className="mb-4 space-y-3 p-4">
      <div className="grid gap-2 sm:grid-cols-3">
        <Field label="Filter by column"><select className={selectClass} value={field} onChange={e => { setField(e.target.value as QuoteFilterField); setSelected([]); }}>{quoteFilterFields.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></Field>
        <Field label="Contains"><input className={inputClass} value={query} onChange={e => { setQuery(e.target.value); setSelected([]); }} placeholder="Enter a value"/></Field>
        <Field label="Status"><select className={selectClass} value={status} onChange={e => { setStatus(e.target.value); setSelected([]); }}>{["All statuses", "Draft", "Sent", "Accepted", "Expired"].map(x => <option key={x}>{x}</option>)}</select></Field>
      </div>
      <div className="flex flex-wrap gap-3 border-t border-line pt-3">
        <span className="text-[11px] font-semibold">Visible columns</span>
        {quoteFilterFields.map(option => <label key={option.value} className="flex items-center gap-1 text-[10px]"><input type="checkbox" checked={columns.includes(option.value)} disabled={columns.length === 1 && columns.includes(option.value)} onChange={e => setColumns(current => e.target.checked ? [...current, option.value] : current.filter(c => c !== option.value))}/>{option.label}</label>)}
      </div>
      <div className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
        <Field label="Personal view"><select className={selectClass} value={activeView} onChange={e => {
          const name = e.target.value; setActiveView(name); setSelected([]);
          const view = views.find(v => v.name === name);
          if (view) { setField(view.field); setQuery(view.query); setStatus(view.status); setColumns(view.columns?.length ? view.columns : defaultColumns); }
          else { setField("number"); setQuery(""); setStatus("All statuses"); setColumns(defaultColumns); }
        }}><option value="">Default view</option>{views.map(v => <option key={v.name}>{v.name}</option>)}</select></Field>
        <input className="h-9 rounded border border-line px-2 text-[12px]" placeholder="View name" value={viewName} onChange={e => setViewName(e.target.value)}/>
        <ActionButton variant="secondary" disabled={!viewName.trim() || !userEmail} onClick={() => {
          const name = viewName.trim(); if (!name || name === "Default view") return;
          saveViews([...views.filter(v => v.name !== name), { name, field, query, status, columns }]); setActiveView(name); setViewName("");
        }}>Save view</ActionButton>
        <ActionButton variant="secondary" disabled={!activeView} onClick={() => { saveViews(views.filter(v => v.name !== activeView)); setActiveView(""); }}>Remove view</ActionButton>
      </div>
    </Card>
    <div className="mb-3 flex items-center gap-3"><span className="text-[11px] text-muted">{rows.length} quotations · {selectedVisible.length} selected</span>
      <ActionButton variant="secondary" icon={Trash2} disabled={!canWrite || !selectedVisible.length} onClick={() => remove(selectedVisible)}>Delete selected</ActionButton>
    </div>
    <Card className="overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left"><thead><tr className="h-10 border-b border-line bg-[#f2f2f2] text-[10px] font-semibold">
      <th className="px-3"><input aria-label="Select all visible quotations" type="checkbox" disabled={!canWrite} checked={rows.length > 0 && selectedVisible.length === rows.length} onChange={e => setSelected(e.target.checked ? rows.map(q => q.id) : [])}/></th>
      {columns.map(key => <th key={key} className="px-3">{quoteFilterFields.find(f => f.value === key)?.label}</th>)}<th className="px-3">Actions</th>
    </tr></thead><tbody className="divide-y divide-line">{rows.map(quote => <tr key={quote.id} className="h-14 text-[11px] hover:bg-[#fafafa]">
      <td className="px-3"><input type="checkbox" aria-label={"Select " + quote.number} disabled={!canWrite} checked={selected.includes(quote.id)} onChange={e => setSelected(current => e.target.checked ? [...current, quote.id] : current.filter(id => id !== quote.id))}/></td>
      {columns.map(key => <td key={key} className="px-3">{key === "number" ? <button className="text-left font-semibold text-[#183561]" onClick={() => onOpen(quote)}>{quote.title}<span className="block font-mono text-[9px] text-muted">{quote.number}</span></button> : key === "total" ? money(calculateQuoteTotals(quote).total, quote.currency) : key === "validUntil" ? shortDate(quote.validUntil) : String(quote[key] ?? "")}</td>)}
      <td className="px-3"><div className="flex gap-2"><button className="text-[#0f4ba3]" onClick={() => onOpen(quote)}>Open</button><button disabled={!canWrite} className="text-red-700 disabled:opacity-40" onClick={() => remove([quote.id])}>Delete</button></div></td>
    </tr>)}{!rows.length && <tr><td colSpan={8} className="py-10 text-center text-[12px] text-muted">No matching quotations.</td></tr>}</tbody></table></div></Card>
  </>;
}

type ManualContact = NonNullable<WorkspaceState["manualContacts"]>[number];
type ContactFields = { contact: string; contactEmail: string; contactPhone: string };
const contactKey = (value: string) => value.trim().toLowerCase();

type DirectoryKind = "customer" | "contact";
type DirectoryCustomer = WorkspaceState["customers"][number];

function DirectoryForm({ kind, state, initialCompany, forQuote, onClose, onSave }: {
  kind: DirectoryKind;
  state: WorkspaceState;
  initialCompany: string;
  forQuote: boolean;
  onClose: () => void;
  onSave: (customer: DirectoryCustomer | undefined, person: ManualContact | undefined) => void;
}) {
  const addingCustomer = kind === "customer";
  const [company, setCompany] = useState(initialCompany);
  const [error, setError] = useState("");
  const existing = state.customers.find(c => contactKey(c.name) === contactKey(company));
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const get = (key: string) => String(data.get(key) ?? "").trim();
    const name = get("name"), email = get("email"), phone = get("phone"), position = get("position");
    const customerName = existing?.name || company.trim();
    if ((addingCustomer || forQuote) && !customerName || contactKey(customerName) === "to be selected") return setError("Enter a customer name.");
    if (addingCustomer && existing) return setError("This customer already exists. Use Add contact to add another person.");
    if (!name && (!addingCustomer || email || phone || position)) return setError("Enter the contact’s full name.");
    const people = [...(existing?.contacts ?? []), ...(state.manualContacts ?? []).filter(c => contactKey(c.company) === contactKey(customerName))];
    if (name && people.some(c => email && c.email ? contactKey(c.email) === contactKey(email) : contactKey(c.name) === contactKey(name))) {
      return setError("This contact is already in the directory for this company.");
    }
    const person = name ? { id: newId(), name, company: customerName, email, phone, position } : undefined;
    const customer: DirectoryCustomer | undefined = existing ?? (customerName ? {
      id: newId(), name: customerName, source: "manual", contacts: [],
      billTo: get("billTo"), shipTo: get("shipTo"), note: get("note"),
    } : undefined);
    onSave(customer, person);
  }
  return <Modal title={addingCustomer ? "Add customer" : "Add contact"} onClose={onClose}
    description={forQuote ? "Save to the CRM and select on this quotation." : "Save directly to the CRM. SharePoint sync keeps manual entries."}>
    <form onSubmit={save} onChange={() => setError("")} className="space-y-4">
      <Field label={addingCustomer || forQuote ? "Customer / company *" : "Customer / company (optional)"}>
        <input autoFocus className={inputClass} list={addingCustomer ? undefined : "crm-customers-list"} required={addingCustomer || forQuote}
          value={company} onChange={e => setCompany(e.target.value)} placeholder={addingCustomer ? "Enter company name" : "Select or type a new company"}/>
      </Field>
      {!addingCustomer && company.trim() && !existing && <p className="text-xs text-muted">This will also create a new customer.</p>}
      {addingCustomer && <>
        <Field label="Billing address"><textarea name="billTo" className={textAreaClass}/></Field>
        <Field label="Shipping address"><textarea name="shipTo" placeholder="Optional" className={textAreaClass}/></Field>
        <Field label="Note"><input name="note" className={inputClass}/></Field>
      </>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={addingCustomer ? "Contact name (optional)" : "Full name *"}><input className={inputClass} name="name" required={!addingCustomer}/></Field>
        <Field label="Job title"><input className={inputClass} name="position"/></Field>
        <Field label="Email"><input type="email" className={inputClass} name="email"/></Field>
        <Field label="Phone"><input type="tel" className={inputClass} name="phone"/></Field>
      </div>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      <div className="flex justify-end gap-2"><ActionButton variant="secondary" onClick={onClose}>Cancel</ActionButton>
        <button type="submit" className="rounded-lg bg-[#183561] px-4 py-2 text-xs text-white">Save {kind}</button>
      </div>
    </form>
  </Modal>;
}

function QuoteContactFields({ state, value, disabled, onChange, actions }: {
  state: WorkspaceState;
  value: Omit<ContactFields, "contactPhone"> & { customer: string; contactPhone?: string };
  disabled: boolean;
  onChange: (fields: ContactFields) => void;
  actions: ReactNode;
}) {
  const fields = { contact: value.contact, contactPhone: value.contactPhone ?? "", contactEmail: value.contactEmail };
  const people = [
    ...(state.manualContacts ?? []).filter(c => contactKey(c.company) === contactKey(value.customer)),
    ...(state.customers.find(c => contactKey(c.name) === contactKey(value.customer))?.contacts ?? []),
  ];
  function select(person?: (typeof people)[number], name = "") {
    onChange({ contact: person?.name ?? name, contactEmail: person?.email ?? "", contactPhone: person?.phone ?? "" });
  }
  return <div className="col-span-full grid gap-3 sm:grid-cols-2">
    <div className="col-span-full flex flex-wrap items-center gap-2">
      {actions}
      {people.length > 0 && <select aria-label="Saved contacts" className={selectClass + " max-w-xs"} disabled={disabled} value="" onChange={e => select(people[Number(e.target.value)])}>
        <option value="" disabled>Select a saved contact</option>
        {people.map((person, i) => <option key={i} value={i}>{person.name} {person.email || person.phone}</option>)}
      </select>}
    </div>
    <Field label="Contact"><input className={inputClass} disabled={disabled} value={fields.contact} onChange={e => {
      const name = e.target.value;
      const matches = people.filter(c => contactKey(c.name) === contactKey(name));
      select(matches.length === 1 ? matches[0] : undefined, name);
    }}/></Field>
    <Field label="Contact email"><input type="email" className={inputClass} disabled={disabled} value={fields.contactEmail} onChange={e => onChange({ ...fields, contactEmail: e.target.value })}/></Field>
    <Field label="Contact phone"><input type="tel" className={inputClass} disabled={disabled} value={fields.contactPhone} onChange={e => onChange({ ...fields, contactPhone: e.target.value })}/></Field>
  </div>;
}

function QuotationEditor({ directoryActions, quote, state, canWrite, onBack, onUpdate, onUploadReference, onRemoveItem, onReturnItem, onCatalog, onWriteIn, onTimeline, onExportExcel, onExportPdf, onExportItems, onImportItems, onPurchaseOrder, onDeliveryRequest }: { directoryActions: ReactNode; quote: Quotation; state: WorkspaceState; canWrite: boolean; onBack: () => void; onUpdate: (updater: (quote: Quotation) => Quotation) => void; onUploadReference: (file: File) => Promise<void>; onRemoveItem: (id: string) => void; onReturnItem: (id: string, quantity: number) => void; onCatalog: () => void; onWriteIn: () => void; onTimeline: () => void; onExportExcel: () => void; onExportPdf: (format: "iqd" | "usd" | "technical") => void; onExportItems: () => void; onImportItems: (file: File) => void; onPurchaseOrder: () => void; onDeliveryRequest: () => void }) {
  const market=useErbil();
  const [horizontal, setHorizontal] = useState("");
  const [vertical, setVertical] = useState("middle");
  const itemImportRef = useRef<HTMLInputElement>(null);
  const [quoteNumberDraft, setQuoteNumberDraft] = useState(quote.number);
  const [clientReferenceDraft, setClientReferenceDraft] = useState(quote.clientReference ?? "");
  const [quoteNumberError, setQuoteNumberError] = useState("");
  const [clientReferenceError, setClientReferenceError] = useState("");
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [bulkSupplierName, setBulkSupplierName] = useState("");
  const [bulkSupplierPhone, setBulkSupplierPhone] = useState("");
  const [returnItemId, setReturnItemId] = useState<string | null>(null);
  const [returnQuantity, setReturnQuantity] = useState(1);
  const [pdfFormat, setPdfFormat] = useState<"iqd" | "usd" | "technical">("iqd");
  useEffect(() => {
    setQuoteNumberDraft(quote.number);
    setClientReferenceDraft(quote.clientReference ?? "");
    setQuoteNumberError("");
    setClientReferenceError("");
  }, [quote.id, quote.number, quote.clientReference]);
  const canGenerateDelivery = quote.items.some(item => (item.quantityToShip ?? 0) > 0);
  const hasDatasheetUrl = quote.items.some(item => isHttpUrl(item.datasheetUrl ?? ""));
  const totals = calculateQuoteTotals(quote);
  const returnItem = quote.items.find(item => item.id === returnItemId);
  const findCustomer = (name: string) => state.customers.find(item => item.name.trim().toLowerCase() === name.trim().toLowerCase());

  return <>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <button onClick={onBack} className="mb-2 inline-flex items-center gap-1.5 text-[10px] text-muted hover:text-[#183561]"><ArrowLeft size={12}/>All quotations</button>
        <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-[10px] text-[#0f4ba3]">{quote.number}</span><span className="text-[#c9cacc]">/</span><h1 className="text-[22px] font-semibold tracking-[-.03em] text-[#183561]">{quote.title}</h1><StatusPill tone={quote.status === "Sent" ? "blue" : quote.status === "Accepted" ? "green" : quote.status === "Expired" ? "red" : "gray"}>{quote.status}</StatusPill></div>
        <p className="mt-1 text-[10px] text-muted">Prepared for {quote.customer} · Created {shortDate(quote.createdAt)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ActionButton variant="secondary" icon={FileSpreadsheet} onClick={onExportExcel}>Preview Excel</ActionButton>
        <select aria-label="PDF document type" className="h-9 rounded-lg border border-line bg-white px-2.5 text-[10px] text-[#183561]" value={pdfFormat} onChange={event => setPdfFormat(event.target.value as typeof pdfFormat)}>
          <option value="iqd">Quotation IQD</option>
          <option value="usd">Quotation USD</option>
          <option value="technical">Technical Quotation</option>
        </select>
        <ActionButton variant="secondary" icon={ArrowDownToLine} disabled={pdfFormat === "technical" && !hasDatasheetUrl} onClick={() => onExportPdf(pdfFormat)}>Preview PDF</ActionButton>
        <ActionButton variant="secondary" icon={FileSpreadsheet} onClick={onPurchaseOrder}>Preview purchase order</ActionButton>
        <ActionButton icon={Truck} onClick={onDeliveryRequest} disabled={!canWrite || !canGenerateDelivery}>Preview delivery request</ActionButton>
      </div>
    </div>
    <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(270px,19%)]">
      <div className="min-w-0 space-y-3">
        <Card className="p-4">
          <div className="mb-4 flex items-center justify-between"><div><p className="text-[12px] font-semibold text-[#183561]">Customer &amp; delivery</p><p className="mt-0.5 text-[10px] text-muted">Account details shown on this quotation and its delivery requests</p></div><ContactRound size={16} className="text-[#0f4ba3]"/></div>
          <div className="mb-3 grid gap-3 sm:grid-cols-3">
            <Field label="Quotation number" hint="Generated from workspace sequence; editable here."><input required disabled={!canWrite} maxLength={100} className={inputClass} value={quoteNumberDraft} onChange={event => { const value = event.target.value; setQuoteNumberDraft(value); if (!value.trim()) { setQuoteNumberError("Quotation number is required."); return; } const duplicate = state.quotations.find(item => item.id !== quote.id && normalizeClientReference(item.number) === normalizeClientReference(value)); if (duplicate) { setQuoteNumberError(`Already used by ${duplicate.number}.`); return; } setQuoteNumberError(""); onUpdate(current => ({ ...current, number: value })); }}/>{quoteNumberError && <span role="alert" className="mt-1 block text-[9px] text-[#d84a4a]">{quoteNumberError}</span>}</Field>
            <Field label="Client ref. / RFQ"><input disabled={!canWrite} maxLength={120} className={inputClass} placeholder="Optional; must be unique across quotations" value={clientReferenceDraft} onChange={event => { const value = event.target.value; setClientReferenceDraft(value); const duplicate = findClientReferenceConflict(state.quotations, value, quote.id); if (duplicate) { setClientReferenceError(`Already used by quotation ${duplicate.number}.`); return; } setClientReferenceError(""); onUpdate(current => ({ ...current, clientReference: value })); }}/>{clientReferenceError && <span role="alert" className="mt-1 block text-[9px] text-[#d84a4a]">{clientReferenceError}</span>}</Field>
            <Field label="QuickBooks quotation no."><input disabled={!canWrite} maxLength={120} className={inputClass} value={quote.quickbooksQuoteNumber ?? ""} onChange={event => onUpdate(current => ({ ...current, quickbooksQuoteNumber: event.target.value }))} placeholder="Optional QuickBooks reference"/></Field>
          </div>
          <div className="mb-3 max-w-xl">
            <Field label="Subject / quote title"><input disabled={!canWrite} maxLength={200} className={inputClass} value={quote.title} onChange={event => onUpdate(current => ({ ...current, title: event.target.value }))} placeholder="Enter the quotation subject"/></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Customer / company">
              <input disabled={!canWrite} list="crm-customers-list" className={inputClass} value={quote.customer} onChange={e => {
                const name = e.target.value;
                const customer = findCustomer(name);
                const primary = customer?.contacts[0];
                const addr = "";
                onUpdate(current => ({
                  ...current,
                  customer: name,
                  contact: primary?.name ?? "",
                  contactEmail: primary?.email ?? "",
                  contactPhone: primary?.phone ?? "",
                  billTo: customer?.billTo ?? addr,
                  shipTo: customer?.shipTo ?? addr,
                }));
              }}/>
            </Field>
            <QuoteContactFields key={quote.id + ":" + quote.customer} state={state} value={quote} disabled={!canWrite}
              onChange={fields => onUpdate(current => ({ ...current, ...fields }))} actions={directoryActions}/>
            <Field label="Bill to"><textarea disabled={!canWrite} className={textAreaClass} value={quote.billTo} onChange={e => onUpdate(current => ({ ...current, billTo: e.target.value }))}/></Field>
            <Field label="Ship to"><textarea disabled={!canWrite} className={textAreaClass} value={quote.shipTo} onChange={e => onUpdate(current => ({ ...current, shipTo: e.target.value }))}/></Field>
          </div>
          <div className="mt-3 max-w-xl space-y-3">
            <Field label="Payment terms"><input disabled={!canWrite} list="payment-term-options" className={inputClass} maxLength={500} value={quote.paymentTerms ?? ""} onChange={e => onUpdate(current => ({ ...current, paymentTerms: e.target.value }))} placeholder="Select a term or type your own"/>
              <datalist id="payment-term-options">{Array.from(new Set(["100% advance", "50% advance, 50% on delivery", "Net 15 days", "Net 30 days", "Net 60 days", "Cash on delivery", ...state.quotations.map(q => q.paymentTerms?.trim() ?? "").filter(Boolean)])).map(term => <option key={term} value={term}/>)}</datalist>
            </Field>
            <Field label="Quotation note"><textarea disabled={!canWrite} className={textAreaClass} maxLength={2000} value={quote.quotationNote ?? ""} onChange={e => onUpdate(current => ({ ...current, quotationNote: e.target.value }))}/></Field>
            <label className="flex items-center gap-2 text-[11px]"><input disabled={!canWrite} type="checkbox" checked={quote.showQuotationNote ?? false} onChange={e => onUpdate(current => ({ ...current, showQuotationNote: e.target.checked }))}/>Show note on quotation PDF</label>
            <Field label="Delivery note"><textarea disabled={!canWrite} className={textAreaClass} maxLength={2000} value={quote.deliveryNote ?? ""} onChange={e => onUpdate(current => ({ ...current, deliveryNote: e.target.value }))}/></Field>
            <label className="flex items-center gap-2 text-[11px]"><input disabled={!canWrite} type="checkbox" checked={quote.showDeliveryNote ?? false} onChange={e => onUpdate(current => ({ ...current, showDeliveryNote: e.target.checked }))}/>Show note on delivery PDF</label>
            <Field label="Shipment status"><input disabled={!canWrite} list="shipment-status-options" className={inputClass} value={quote.shipmentStatus ?? ""} onChange={e => onUpdate(current => ({ ...current, shipmentStatus: e.target.value }))} placeholder="Select or enter shipment status"/>
              <datalist id="shipment-status-options">{["Shipped Partially", "Final Shipment", "Pending Shipment", "In Transit", "Delivered"].map(status => <option key={status} value={status}/>)}</datalist>
            </Field>
            <label className="flex items-center gap-2 text-[11px]"><input disabled={!canWrite} type="checkbox" checked={quote.showShipmentStatus ?? true} onChange={e => onUpdate(current => ({ ...current, showShipmentStatus: e.target.checked }))}/>Show shipment status on delivery PDF</label>
          </div>
          {pdfFormat === "technical" && !hasDatasheetUrl && <p className="mt-3 text-[10px] text-[#8a6110]">Add a valid HTTP(S) datasheet link to at least one item line to enable the technical PDF.</p>}
        </Card>
        <AttachmentReferences attachments={quote.attachments} canWrite={canWrite} onUpload={onUploadReference}/>
      </div>
      <aside className="grid min-w-0 gap-3 md:grid-cols-2 xl:grid-cols-1">
        <Card className="p-4">
          <div className="flex items-center justify-between"><div><p className="text-[11px] font-semibold text-[#183561]">Quote summary</p><p className="mt-0.5 text-[9px] text-muted">Current document totals</p></div><Calculator size={15} className="text-[#0f4ba3]"/></div>
          <div className="mt-4 space-y-3">
            <div className="flex items-start justify-between gap-3"><span className="text-[9px] text-muted">Customer</span><a href="/contacts" className="max-w-[170px] text-right text-[9px] font-medium text-[#0f4ba3] underline">{quote.customer || "—"}</a></div>
            <div className="flex items-start justify-between gap-3"><span className="text-[9px] text-muted">Contact</span><a href="/contacts" className="max-w-[170px] text-right text-[9px] font-medium text-[#0f4ba3] underline">{quote.contact || "—"}</a></div>
            <SummaryLine label="Creator" value={quote.creator || quote.owner}/>
            <Field label="Owner"><select disabled={!canWrite} className={selectClass} value={quote.owner} onChange={e => onUpdate(current => ({ ...current, owner: e.target.value }))}>
              {!state.members.some(member => (member.fullName?.trim() || member.name) === quote.owner) && <option value={quote.owner}>{quote.owner}</option>}
              {state.members.map(member => <option key={member.id} value={member.fullName?.trim() || member.name}>{member.fullName?.trim() || member.name}</option>)}
            </select></Field>
            <SummaryLine label="Valid until" value={shortDate(quote.validUntil)}/>
            <div className="border-t border-line pt-3"><SummaryLine label="Currency" value={quote.currency}/><SummaryLine label="1 USD =" value={`${quote.fxRate.toLocaleString()} ${quote.currency}`}/></div>
          </div>
          <div className="mt-4 rounded-lg bg-[#eef2f8] p-3"><p className="text-[9px] font-semibold uppercase tracking-[.11em] text-[#0f4ba3]">Total</p><p className="mt-1 font-mono text-[19px] font-semibold tracking-tight tabular-nums text-[#183561]">{money(totals.total, quote.currency)}</p><p className="mt-1 text-[9px] text-muted">{quote.items.length} items · line tax overrides quote default</p></div>
          <div className="mt-4"><Field label="Status"><select disabled={!canWrite} className={selectClass} value={quote.status} onChange={e => onUpdate(current => ({ ...current, status: e.target.value as Quotation["status"] }))}><option>Draft</option><option>Sent</option><option>Accepted</option><option>Expired</option></select></Field></div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between"><p className="text-[11px] font-semibold text-[#183561]">Document options</p><SlidersHorizontal size={14} className="text-[#0f4ba3]"/></div>
          <div className="mt-3 space-y-2.5">
            <label className="flex items-center gap-2 text-[10px] font-medium text-[#183561]">
              <input disabled={!canWrite} type="checkbox" checked={Boolean(quote.showAuthorization)} onChange={e => onUpdate(current => ({ ...current, showAuthorization: e.target.checked }))}/>
              Show Authorized Person block on PDF
            </label>
            <label className="flex items-center gap-2 text-[10px] font-medium text-[#183561]">
              <input disabled={!canWrite} type="checkbox" checked={Boolean(quote.showSignature)} onChange={e => onUpdate(current => ({ ...current, showSignature: e.target.checked }))}/>
              Show Signature block on PDF
            </label>
            <p className="text-[9px] leading-4 text-muted">Both blocks are hidden by default. Toggle them per quotation whenever formal sign-off is required.</p>
          </div>
          <div className="mt-4 border-t border-line pt-3">
            <Field label="Document style">
              <select disabled={!canWrite} className={selectClass} value={quote.design} onChange={e => onUpdate(current => ({ ...current, design: e.target.value as Quotation["design"] }))}><option>Slate</option><option>Paper</option><option>Bold</option></select>
            </Field>
            <button className="mt-2 text-[10px] font-medium text-[#0f4ba3] hover:underline" onClick={() => onUpdate(current => ({ ...current, design: state.settings.defaultDesign }))}>Use workspace default</button>
          </div>
        </Card>
      </aside>
    </div>
    <div className="mt-3 min-w-0 space-y-3">
        <Card className="overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4"><div><p className="text-[12px] font-semibold text-[#183561]">Items</p><p className="mt-0.5 text-[10px] text-muted">Catalog products and manual write-ins</p></div><div className="flex flex-wrap gap-2"><ActionButton variant="secondary" icon={Download} onClick={onExportItems}>Preview item export</ActionButton><ActionButton variant="secondary" icon={FileSpreadsheet} onClick={() => itemImportRef.current?.click()} disabled={!canWrite}>Import Excel</ActionButton><input ref={itemImportRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={event => { const file = event.target.files?.[0]; if (file) onImportItems(file); event.target.value = ""; }}/><ActionButton variant="secondary" icon={Package} onClick={onCatalog} disabled={!canWrite}>Browse products</ActionButton><ActionButton icon={Plus} onClick={onWriteIn} disabled={!canWrite}>Write-in item</ActionButton></div></div>
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-2 text-[11px]">
            <span className="text-muted">Screen view</span>
            <label>Horizontal <select className="rounded border border-line p-1" value={horizontal} onChange={e => setHorizontal(e.target.value)}>
              <option value="">Default</option><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
            </select></label>
            <label>Vertical <select className="rounded border border-line p-1" value={vertical} onChange={e => setVertical(e.target.value)}>
              <option value="top">Top</option><option value="middle">Middle</option><option value="bottom">Bottom</option>
            </select></label>
          </div>
          <style>{`
            .quote-lines[data-horizontal="left"] :is(th,td,input,textarea,select) { text-align:left }
            .quote-lines[data-horizontal="center"] :is(th,td,input,textarea,select) { text-align:center }
            .quote-lines[data-horizontal="right"] :is(th,td,input,textarea,select) { text-align:right }
            .quote-lines[data-vertical="top"] td { vertical-align:top }
            .quote-lines[data-vertical="middle"] td { vertical-align:middle }
            .quote-lines[data-vertical="bottom"] td { vertical-align:bottom }
          `}</style>
          <label className="flex items-center gap-2 px-5 py-2 text-xs"><input type="checkbox" checked={quote.showItemWarranty ?? state.settings.exportFields.showWarranty} disabled={!canWrite} onChange={e=>{const showItemWarranty=e.target.checked; onUpdate(current=>({...current,showItemWarranty}))}}/>Show hardware warranty below item descriptions</label>
          {quote.items.length > 0 && <div className="flex flex-wrap items-center gap-2 border-b border-line bg-[#fafafa] px-5 py-3"><ActionButton variant="secondary" icon={Trash2} disabled={!canWrite || selectedItemIds.length === 0} onClick={() => { if (!window.confirm(`Delete ${selectedItemIds.length} selected item lines?`)) return; onUpdate(current => ({ ...current, items: current.items.filter(item => !selectedItemIds.includes(item.id)) })); setSelectedItemIds([]); }}>Delete selected</ActionButton><span className="mr-1 text-[10px] text-muted">{selectedItemIds.length} selected</span><input disabled={!canWrite} value={bulkSupplierName} onChange={event => setBulkSupplierName(event.target.value)} placeholder="Supplier name" aria-label="Bulk supplier name" className="h-8 w-40 rounded-md border border-line bg-white px-2 text-[10px]"/><input disabled={!canWrite} value={bulkSupplierPhone} onChange={event => setBulkSupplierPhone(event.target.value)} placeholder="Contact phone" aria-label="Bulk supplier phone" className="h-8 w-40 rounded-md border border-line bg-white px-2 text-[10px]"/><ActionButton variant="secondary" disabled={!canWrite || selectedItemIds.length === 0} onClick={() => { onUpdate(current => ({ ...current, items: current.items.map(item => selectedItemIds.includes(item.id) ? { ...item, providerName: bulkSupplierName.trim(), providerPhone: bulkSupplierPhone.trim() } : item) })); setSelectedItemIds([]); }}>Apply to selected</ActionButton></div>}
          <div className="overflow-x-auto"><table className="quote-lines w-full min-w-[2260px] border-collapse text-left" data-horizontal={horizontal} data-vertical={vertical}><thead><tr className="h-9 border-b border-line bg-[#f2f2f2]/60 text-[9px] font-semibold text-[#5f6873]"><th className="px-4"><label className="flex items-center gap-2"><input disabled={!canWrite} type="checkbox" aria-label="Select all quotation items" checked={quote.items.length > 0 && selectedItemIds.length === quote.items.length} onChange={event => setSelectedItemIds(event.target.checked ? quote.items.map(item => item.id) : [])}/>Item / SKU</label></th>
            <th scope="col" className="min-w-[280px] px-2 sm:min-w-[320px]">Product description</th>
            <th className="w-[84px] px-2">Qty</th><th className="w-[120px] px-2">Unit of measure</th><th className="w-[140px] px-2">Availability</th><th className="w-[120px] px-2">Warranty</th><th className="w-[112px] px-2">Cost</th><th className="w-[94px] px-2">Profit margin %</th><th className="w-[130px] px-3">Sale unit price</th><th className="w-[120px] px-2">Shipping / unit</th><th className="w-[125px] px-2 text-right">Shipping total</th><th className="w-[90px] px-2">Discount %</th><th className="w-[90px] px-2">Tax %</th><th className="w-[125px] px-3 text-right">Line total</th><th className="w-[210px] px-2">Datasheet link</th><th className="w-[180px] px-2">Supplier information</th><th className="w-[120px] px-2">Qty to be shipped</th><th className="w-[100px] px-2">Qty shipped</th><th className="w-[130px] px-2">PO shipping status</th><th className="w-[86px] px-2">Return</th><th className="w-8"/></tr></thead><tbody className="divide-y divide-line">{quote.items.map(item => <tr key={item.id} className={classNames("group min-h-14", item.purchaseOrderShippingStatus === "Arrived" ? "bg-[#ebfcc4]/45 hover:bg-[#ebfcc4]/70" : "hover:bg-[#fafafa]")}><td className="px-4 py-2.5"><div className="flex items-start gap-2"><input disabled={!canWrite} type="checkbox" aria-label={`Select ${item.description} for bulk supplier assignment`} checked={selectedItemIds.includes(item.id)} onChange={event => setSelectedItemIds(ids => event.target.checked ? [...ids, item.id] : ids.filter(id => id !== item.id))}/><span className={classNames("mt-0.5 rounded px-1.5 py-0.5 text-[8px] font-semibold", item.source === "quickbooks" ? "bg-[#e8f0fe] text-[#0f4ba3]" : "bg-[#f2f2f2] text-[#4b5563]")}>{item.source === "quickbooks" ? "QB" : "WRITE-IN"}</span><input disabled={!canWrite} aria-label="Item SKU" value={item.sku} onChange={event => {
              const sku = event.currentTarget.value;
              onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, sku } : row) }));
            }} placeholder="SKU" className="w-full min-w-[120px] rounded-md border border-line bg-white px-2 py-1 font-mono text-[10px] disabled:bg-transparent"/></div></td>
            <td className="px-2 py-2">
              <textarea
                aria-label={`Product description for ${item.sku || "quotation item"}`}
                disabled={!canWrite}
                value={item.description ?? ""}
                rows={2}
                placeholder="Enter product description"
                onChange={event => {
                  const description = event.currentTarget.value;
                  onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, description } : row) }));
                }}
                className="block w-full resize-y rounded-md border border-line bg-white px-2 py-1.5 text-[11px] leading-4 focus:border-[#0f4ba3] focus:outline-none disabled:bg-transparent"
              />
            </td>
            <td className="px-2"><input disabled={!canWrite} type="number" min="0" step="any" value={item.quantity} onChange={e => onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, quantity: Number(e.target.value) || 0 } : row) }))} className="h-8 w-full rounded-md border border-line bg-white px-2 text-right font-mono text-[10px] tabular-nums disabled:bg-transparent"/></td><td className="px-2"><input disabled={!canWrite} aria-label={`Unit of measure for ${item.description}`} value={item.unit || "Each"} onChange={e => onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, unit: e.target.value } : row) }))} className="h-8 w-full min-w-[90px] rounded-md border border-line bg-white px-2 text-[10px] disabled:bg-transparent"/></td><td className="px-2"><input disabled={!canWrite} aria-label={`Availability for ${item.description}`} value={item.availability ?? ""} onChange={e => onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, availability: e.target.value } : row) }))} placeholder="Availability" className="h-8 w-full min-w-[120px] rounded-md border border-line bg-white px-2 text-[10px] disabled:bg-transparent"/></td><td className="px-2"><select aria-label={`Product type for ${item.description}`} className="w-full rounded border border-line text-xs" disabled={!canWrite} value={item.productKind ?? "auto"} onChange={e=>{const productKind=e.target.value as QuoteItem["productKind"]; onUpdate(current=>({...current,items:current.items.map(row=>row.id===item.id?{...row,productKind}:row)}))}}><option value="auto">Auto ({isSoftware(item)?"software":"hardware"})</option><option value="hardware">Hardware</option><option value="software">Software</option></select>{!isSoftware(item) && <input disabled={!canWrite} aria-label={`Warranty for ${item.description}`} value={item.warranty ?? ""} onChange={e => onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, warranty: e.target.value } : row) }))} placeholder="Warranty" className="h-8 w-full min-w-[100px] rounded-md border border-line bg-white px-2 text-[10px] disabled:bg-transparent"/>}</td><td className="px-2"><input disabled={!canWrite} type="number" min="0" step="0.01" value={item.unitCost} onChange={e => onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, unitCost: Number(e.target.value) || 0 } : row) }))} className="h-8 w-full rounded-md border border-line bg-white px-2 text-right font-mono text-[10px] tabular-nums disabled:bg-transparent"/></td><td className="px-2"><div className="relative"><input disabled={!canWrite} type="number" min="-100" step="0.1" value={typeof item.salePrice === "number" && item.unitCost * quote.fxRate > 0 ? Number((item.salePrice > 0 ? (1 - item.unitCost * quote.fxRate / item.salePrice) * 100 : 0).toFixed(3)) : item.markupPercent} onChange={e => onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, markupPercent: Number(e.target.value) || 0, salePrice: undefined } : row) }))} className="h-8 w-full rounded-md border border-line bg-white px-2 pr-5 text-right font-mono text-[10px] tabular-nums disabled:bg-transparent"/><span className="absolute right-2 top-[9px] text-[9px] text-muted">%</span></div></td><td className="px-3"><input disabled={!canWrite} aria-label={`Sale unit price for ${item.description}`} type="number" min="0" step="0.01" value={item.salePrice ?? quoteUnitPrice(item, quote.fxRate)} onChange={e => { const salePrice = Math.max(0, Number(e.target.value) || 0); const convertedCost = item.unitCost * quote.fxRate; const markupPercent = salePrice > 0 ? (1 - convertedCost / salePrice) * 100 : 0; onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, salePrice, markupPercent } : row) })); }} className="h-8 w-full rounded-md border border-line bg-white px-2 text-right font-mono text-[10px] tabular-nums disabled:bg-transparent"/></td><td className="px-2"><input disabled={!canWrite} type="number" min="0" step="0.01" aria-label={`Shipping per unit for ${item.description}`} value={item.shipCostPerUnit ?? ""} placeholder="0" onChange={e => onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, shipCostPerUnit: Math.max(0, Number(e.target.value) || 0) } : row) }))} className="h-8 w-full rounded-md border border-line bg-white px-2 text-right font-mono text-[10px] disabled:bg-transparent"/></td><td className="px-2 text-right font-mono text-[10px]">{money(quoteShippingTotal(item), quote.currency)}</td><td className="px-2"><input disabled={!canWrite} aria-label={`Discount percent for ${item.description}`} type="number" min="0" max="100" step="0.01" value={item.lineDiscountPercent ?? ""} placeholder="0" onChange={e => { const percent = Math.min(100, Math.max(0, Number(e.target.value) || 0)); onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, lineDiscountPercent: percent } : row) })); }} className="h-8 w-full rounded-md border border-line px-2 text-right text-[10px]"/></td><td className="px-2"><input disabled={!canWrite} type="number" min="0" step="0.01" aria-label={`Tax percent for ${item.description}`} value={item.lineTaxPercent ?? ""} placeholder="Default" onChange={e => { const raw = e.target.value; onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, lineTaxPercent: raw === "" ? undefined : Math.max(0, Number(raw) || 0) } : row) })); }} className="h-8 w-full rounded-md border border-line bg-white px-2 text-right font-mono text-[10px] disabled:bg-transparent"/></td><td className="px-3 text-right font-mono text-[10px] font-medium tabular-nums">{money(quoteLineTotal(item, quote.fxRate), quote.currency)}</td><td className="px-2"><input disabled={!canWrite} type="url" aria-label={`Datasheet link for ${item.description}`} value={item.datasheetUrl ?? ""} onChange={e => onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, datasheetUrl: e.target.value } : row) }))} placeholder="https://…" className="h-8 w-[190px] rounded-md border border-line bg-white px-2 text-[9px] disabled:bg-transparent"/></td><td className="px-2"><div className="space-y-1"><input disabled={!canWrite} aria-label={`Supplier name for ${item.description}`} value={item.providerName ?? ""} onChange={e => onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, providerName: e.target.value } : row) }))} placeholder="Supplier name" className="h-7 w-full min-w-[150px] rounded-md border border-line bg-white px-2 text-[10px] disabled:bg-transparent"/><input disabled={!canWrite} aria-label={`Supplier phone for ${item.description}`} type="tel" value={item.providerPhone ?? ""} onChange={e => onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, providerPhone: e.target.value } : row) }))} placeholder="Contact phone" className="h-7 w-full min-w-[150px] rounded-md border border-line bg-white px-2 text-[10px] disabled:bg-transparent"/></div></td><td className="px-2"><input disabled={!canWrite} type="number" min="0" max={Math.max(0, item.quantity - (item.quantityShipped ?? 0))} step="any" aria-label={`Quantity to be shipped for ${item.description}`} value={item.quantityToShip ?? 0} onChange={e => { const remaining = Math.max(0, item.quantity - (item.quantityShipped ?? 0)); onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, quantityToShip: Math.min(remaining, Math.max(0, Number(e.target.value) || 0)) } : row) })); }} className="h-8 w-full rounded-md border border-line bg-white px-2 text-right font-mono text-[10px] disabled:bg-transparent"/></td><td className="px-2 text-right font-mono text-[10px] tabular-nums text-muted" title={`${item.quantityReturned ?? 0} returned`}>{item.quantityShipped ?? 0}</td><td className="px-2"><select disabled={!canWrite} aria-label={`Purchase-order shipping status for ${item.description}`} value={item.purchaseOrderShippingStatus ?? "Pending"} onChange={event => onUpdate(current => ({ ...current, items: current.items.map(row => row.id === item.id ? { ...row, purchaseOrderShippingStatus: event.target.value as NonNullable<QuoteItem["purchaseOrderShippingStatus"]> } : row) }))} className="h-8 w-full rounded-md border border-line bg-white px-1.5 text-[10px] disabled:bg-transparent"><option>Pending</option><option>In transit</option><option>Arrived</option></select></td><td className="px-2">{(item.quantityShipped ?? 0) > 0 ? <button disabled={!canWrite} onClick={() => { setReturnItemId(item.id); setReturnQuantity(1); }} className="rounded-md border border-line bg-white px-2 py-1.5 text-[9px] font-medium text-[#183561] hover:bg-[#eef2f8] disabled:opacity-50">Return</button> : <span className="text-[10px] text-muted">—</span>}</td><td className="pr-3"><button disabled={!canWrite} onClick={() => onRemoveItem(item.id)} className="rounded p-1 text-muted opacity-0 hover:bg-[#fbe9e9] hover:text-[#d84a4a] group-hover:opacity-100 disabled:hidden" title="Remove item"><X size={13}/></button></td></tr>)}{quote.items.length === 0 && <tr><td colSpan={21} className="py-10 text-center"><Package size={20} className="mx-auto text-[#c9cacc]"/><p className="mt-2 text-[11px] font-medium">No line items yet</p><p className="mt-1 text-[10px] text-muted">Add products from the catalogue or write in a custom item.</p></td></tr>}</tbody></table></div>
          <div className="border-t border-line bg-[#fafafa] px-5 py-4">
            <div className="mb-4 grid gap-3 sm:grid-cols-4">
              <Field label="Quote currency"><select disabled={!canWrite} className={selectClass} value={quote.currency} onChange={e => onUpdate(current => ({ ...current, currency: e.target.value as CurrencyCode, fxRate: e.target.value === "USD" ? 1 : e.target.value === "IQD" ? market.value ?? current.usdToIqdRate : current.currency === "USD" ? 0.92 : current.fxRate }))}>{CURRENCIES.map(currency => <option key={currency}>{currency}</option>)}</select></Field>
              <Field label="FX rate · 1 USD"><input disabled={!canWrite} type="number" min="0.000001" step="any" className={inputClass} value={quote.fxRate} onChange={e => onUpdate(current => ({ ...current, fxRate: Math.max(0.000001, Number(e.target.value) || 1) }))}/></Field>
              <Field label="Tax %"><input disabled={!canWrite} type="number" min="0" step="0.01" className={inputClass} value={quote.taxPercent} onChange={e => onUpdate(current => ({ ...current, taxPercent: Math.max(0, Number(e.target.value) || 0) }))}/></Field>
              <Field label="Valid until"><input disabled={!canWrite} type="date" className={inputClass} value={quote.validUntil} onChange={e => onUpdate(current => ({ ...current, validUntil: e.target.value }))}/></Field>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <TotalRow label="Cost subtotal" value={money(totals.costSubtotal, quote.currency)}/>
              <TotalRow label="Profit amount" value={money(totals.markupAmount, quote.currency)} detail={`Across ${quote.items.length} line items`}/>
              <TotalRow label="Subtotal" value={money(totals.subtotal, quote.currency)}/>
              <TotalRow label="Shipping included in subtotal" value={money(totals.shippingTotal, quote.currency)}/>
              {totals.discountAmount > 0 && <TotalRow label="Discount" value={money(-totals.discountAmount, quote.currency)}/>}
              <TotalRow label="Tax total" value={money(totals.taxAmount, quote.currency)}/>
              <div className="mt-2 flex w-full max-w-[300px] items-center justify-between rounded-lg bg-[#183561] px-3.5 py-2.5 text-white"><span className="text-[11px] font-semibold">Quotation total</span><span className="font-mono text-[13px] font-semibold tabular-nums text-[#71f05f]">{money(totals.total, quote.currency)}</span></div>
              <p className="mt-1 text-right text-[9px] text-muted">Sale price = cost ÷ (1 − profit margin) × FX rate</p>
            </div>
          </div>
          <div className="border-t border-line bg-[#fafafa] px-5 pb-4">
            <div className="max-w-sm">
              <Field label="USD to IQD PDF rate · 1 USD">
                <input disabled={!canWrite} type="number" min="0.000001" step="any" className={inputClass} value={quote.usdToIqdRate} onChange={e => onUpdate(current => ({ ...current, usdToIqdRate: Math.max(0.000001, Number(e.target.value) || DEFAULT_USD_TO_IQD_RATE) }))}/>
                <span className="mt-1 block text-[9px] text-muted">{market.label} {market.value && canWrite && <button type="button" className="underline text-blue-800" onClick={()=>onUpdate(current=>({...current,usdToIqdRate:market.value!,fxRate:current.currency==="IQD"?market.value!:current.fxRate}))}>Apply Erbil rate{quote.currency==="IQD"?" to quote and PDF":" to PDF"}</button>}</span>
              </Field>
            </div>
          </div>
        </Card>
        <Card className="p-5"><div className="mb-4 flex items-center justify-between"><div><p className="text-[12px] font-semibold text-[#183561]">Quotation activity</p><p className="mt-0.5 text-[10px] text-muted">Emails, calls, messages, and internal notes</p></div><ActionButton variant="secondary" icon={Plus} onClick={onTimeline} disabled={!canWrite}>Log activity</ActionButton></div><Timeline timeline={quote.timeline}/></Card>
    </div>
    {returnItem && <Modal title="Return shipped items" onClose={() => setReturnItemId(null)}><div><p className="mb-4 text-[11px] text-muted">{returnItem.description} · {returnItem.quantityShipped ?? 0} currently shipped · {returnItem.quantityReturned ?? 0} previously returned</p><Field label="Quantity to return"><input autoFocus required type="number" min="0.001" max={returnItem.quantityShipped ?? 0} step="any" value={returnQuantity} onChange={event => setReturnQuantity(Number(event.target.value) || 0)} className={inputClass}/></Field><div className="mt-5 flex justify-end gap-2"><ActionButton variant="secondary" onClick={() => setReturnItemId(null)}>Cancel</ActionButton><ActionButton disabled={!canWrite || returnQuantity <= 0 || returnQuantity > (returnItem.quantityShipped ?? 0)} onClick={() => { const quantity = Math.min(returnItem.quantityShipped ?? 0, Math.max(0, Number(returnQuantity) || 0)); if (quantity > 0) { onReturnItem(returnItem.id, quantity); setReturnItemId(null); } }}>Confirm return</ActionButton></div></div></Modal>}
  </>;
}

function TotalRow({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return <div className="flex w-full max-w-[300px] items-center justify-between gap-3"><span className="text-[10px] text-[#5f6873]">{label}{detail && <span className="ml-1 text-[9px]">· {detail}</span>}</span><span className="font-mono text-[10px] tabular-nums">{value}</span></div>;
}
function SummaryLine({ label, value }: { label: string; value: string }) {
  return <div className="flex items-start justify-between gap-3"><span className="text-[9px] text-muted">{label}</span><span className="max-w-[170px] text-right text-[9px] font-medium">{value || "—"}</span></div>;
}
function AttachmentReferences({ attachments = [], canWrite, onUpload, title = "Reference files" }: { attachments?: FileAttachment[]; canWrite: boolean; onUpload: (file: File) => Promise<void>; title?: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const formatSize = (size: number) => size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`;
  const chooseFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) { setError("Files must be 20 MB or smaller."); return; }
    setError("");
    setUploading(true);
    try { await onUpload(file); } catch (uploadError) { setError(uploadError instanceof Error ? uploadError.message : "Unable to upload this file."); }
    finally { setUploading(false); }
  };
  return <Card className="p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-[11px] font-semibold text-[#183561]">{title}</p><p className="mt-0.5 text-[9px] text-muted">Private files stored separately from workspace data · 20 MB max each</p></div><div><input ref={inputRef} type="file" className="hidden" onChange={event => void chooseFile(event)}/><ActionButton variant="secondary" icon={FileText} disabled={!canWrite || uploading} onClick={() => inputRef.current?.click()}>{uploading ? "Uploading…" : "Attach file"}</ActionButton></div></div>
    {error && <p role="alert" className="mt-2 text-[9px] text-[#d84a4a]">{error}</p>}
    {attachments.length ? <div className="mt-3 divide-y divide-line rounded-lg border border-line">{attachments.map(file => <div key={file.id} className="flex items-center gap-2.5 px-3 py-2.5"><FileText size={14} className="shrink-0 text-[#0f4ba3]"/><div className="min-w-0 flex-1"><p className="truncate text-[10px] font-medium">{file.name}</p><p className="mt-0.5 text-[8px] text-muted">{formatSize(file.size)} · {file.uploadedBy} · {shortDate(file.uploadedAt)}</p></div><a href={`/api/crm/attachments/${encodeURIComponent(file.id)}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-line px-2 text-[9px] font-medium text-[#183561] hover:bg-[#eef2f8]"><Download size={11}/>Download</a></div>)}</div> : <p className="mt-3 rounded-lg border border-dashed border-line px-3 py-4 text-center text-[9px] text-muted">No reference files attached yet.</p>}
  </Card>;
}
function Timeline({ timeline }: { timeline: QuoteActivity[] }) {
  const ordered = [...timeline].sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
  const icon = (kind: ActivityKind) => kind === "email" ? Mail : kind === "phone" ? Phone : kind === "message" ? MessageSquare : Pencil;
  return <div className="max-h-[420px] space-y-3 overflow-y-auto pr-2">{ordered.map(item => { const Icon = icon(item.kind); return <div className="flex gap-3" key={item.id}><div className="relative flex w-7 shrink-0 justify-center"><span className="z-10 flex h-7 w-7 items-center justify-center rounded-full border border-line bg-white text-[#0f4ba3]"><Icon size={12}/></span></div><div className="min-w-0 flex-1 rounded-lg bg-[#f2f2f2]/60 px-3 py-2.5"><div className="flex flex-wrap items-baseline justify-between gap-1"><p className="text-[10px] font-semibold text-[#183561]">{item.title}</p><time className="text-[9px] text-muted">{shortDate(item.occurredAt)}</time></div>{item.body && <p className="mt-1 whitespace-pre-wrap text-[10px] leading-4 text-[#4b5563]">{item.body}</p>}{item.url && isHttpUrl(item.url) && <a href={item.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 break-all text-[10px] text-[#0f4ba3] underline"><Link2 size={11}/>{item.url}</a>}<p className="mt-1.5 text-[9px] text-muted">{item.author} · {item.kind}</p></div></div>; })}{ordered.length === 0 && <p className="py-5 text-center text-[10px] text-muted">No activity logged yet.</p>}</div>;
}
function CatalogPicker({ products, onClose, onAdd }: { products: Product[]; onClose: () => void; onAdd: (products: Product[]) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const available = searchCatalogue(products.filter(product => product.selected), query);
  return <Modal title="Add catalogue products" description="Choose from your active product catalogue." onClose={onClose} wide><div className="mb-3 flex items-center justify-between gap-3"><div className="flex h-9 flex-1 items-center gap-2 rounded-lg border border-line px-3 text-muted"><Search size={13}/><input className="w-full bg-transparent text-[11px] outline-none" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search product or SKU"/></div><StatusPill tone="blue">{available.length} products</StatusPill></div><div className="max-h-[50vh] overflow-auto rounded-lg border border-line"><table className="w-full min-w-[600px] text-left"><thead><tr className="h-9 border-b border-line bg-[#f2f2f2]/60 text-[9px] text-muted"><th className="w-10 px-3"/><th className="px-2">Product</th><th className="px-2">SKU</th><th className="px-2">Source</th><th className="px-3 text-right">Unit cost</th></tr></thead><tbody className="divide-y divide-line">{available.map(product => <tr key={product.id} className="h-12 hover:bg-[#fafafa]"><td className="px-3"><input type="checkbox" checked={selected.includes(product.id)} onChange={e => setSelected(current => e.target.checked ? [...current, product.id] : current.filter(id => id !== product.id))}/></td><td className="px-2"><p className="text-[10px] font-medium">{product.name}</p><p className="mt-0.5 text-[9px] text-muted">{product.category}</p></td><td className="px-2 font-mono text-[9px] text-muted">{product.sku || "—"}</td><td className="px-2"><StatusPill tone={product.source === "quickbooks" ? "blue" : "gray"}>{product.source === "quickbooks" ? "QuickBooks" : "Write-in"}</StatusPill></td><td className="px-3 text-right font-mono text-[10px]">{money(product.unitCost, product.currency)}</td></tr>)}</tbody></table>{available.length === 0 && <p className="py-10 text-center text-[10px] text-muted">No selected catalogue products match.</p>}</div><div className="mt-4 flex items-center justify-between"><p className="text-[10px] text-muted">{selected.length} selected</p><div className="flex gap-2"><ActionButton variant="secondary" onClick={onClose}>Cancel</ActionButton><ActionButton icon={Plus} onClick={() => onAdd(products.filter(product => selected.includes(product.id)))} disabled={selected.length === 0}>Add selected</ActionButton></div></div></Modal>;
}

function ProductsView({ state, canAdmin, onSelect, onCreate }: { state: WorkspaceState; canAdmin: boolean; onSelect: (id: string, selected: boolean) => void; onCreate: () => void }) {
  const [query, setQuery] = useState("");
  const products = searchCatalogue(state.products, query);
  const selectedCount = state.products.filter(product => product.selected).length;
  return <><SectionHeader eyebrow="PRODUCT CATALOGUE" title="Products" description="Choose the items your team can add to quotations." actions={<div className="flex gap-2"><ActionButton variant="secondary" icon={RefreshCw} onClick={() => window.history.pushState(null,"","/integrations")} disabled={!canAdmin}>QuickBooks setup</ActionButton><ActionButton icon={Plus} onClick={onCreate} disabled={!canAdmin}>Add write-in product</ActionButton></div>}/>
    <div className="mb-4 grid gap-3 sm:grid-cols-3"><Metric label="Catalogue products" value={state.products.length.toString()} detail="Available for quotations" icon={Package} accent="navy"/><Metric label="Selected for quote entry" value={selectedCount.toString()} detail="Visible in the product picker" icon={CheckCircle2} accent="green"/><Metric label="QuickBooks catalogue" value={state.products.filter(p => p.source === "quickbooks").length.toString()} detail="Synced QuickBooks items" icon={Cloud} accent="blue"/></div>
    <Card className="overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4"><div className="flex h-9 w-full max-w-sm items-center gap-2 rounded-lg border border-line bg-white px-3 text-muted"><Search size={13}/><input className="w-full bg-transparent text-[11px] outline-none" placeholder="Search products" value={query} onChange={e => setQuery(e.target.value)}/></div><div className="flex items-center gap-2 text-[10px] text-muted"><span className="h-2 w-2 rounded-full bg-[#71f05f]"/>Selected products are available to your quote team</div></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left"><thead><tr className="h-10 border-b border-line bg-[#f2f2f2]/60 text-[9px] font-semibold text-[#5f6873]"><th className="w-12 px-4">Use</th><th className="px-2">Product</th><th className="px-2">SKU</th><th className="px-2">Category</th><th className="px-2">Source</th><th className="px-4 text-right">Unit cost</th></tr></thead><tbody className="divide-y divide-line">{products.map(product => <tr key={product.id} className="h-[58px] hover:bg-[#fafafa]"><td className="px-4"><input type="checkbox" checked={product.selected} disabled={!canAdmin} onChange={e => onSelect(product.id, e.target.checked)} aria-label={`Select ${product.name}`}/></td><td className="px-2"><div className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#eef2f8] text-[#183561]"><Package size={13}/></span><div><p className="text-[10px] font-medium">{product.name}</p><p className="mt-0.5 max-w-[350px] truncate text-[9px] text-muted">{product.description}</p></div></div></td><td className="px-2 font-mono text-[9px] text-muted">{product.sku || "—"}</td><td className="px-2 text-[10px] text-muted">{product.category}</td><td className="px-2"><StatusPill tone={product.source === "quickbooks" ? "blue" : "gray"}>{product.source === "quickbooks" ? "QuickBooks" : "Write-in"}</StatusPill></td><td className="px-4 text-right font-mono text-[10px]">{money(product.unitCost, product.currency)}</td></tr>)}{products.length === 0 && <tr><td colSpan={6} className="py-12 text-center text-[11px] text-muted">No products in catalogue yet. Add a write-in product or connect QuickBooks.</td></tr>}</tbody></table></div></Card>
  </>;
}

function ContactsView({ directoryActions, state, canWrite, persistent, onSynced }: { directoryActions: (done: (kind: DirectoryKind) => void) => ReactNode; state: WorkspaceState; canWrite: boolean; persistent: boolean; onSynced: () => Promise<void> }) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"customers" | "contacts">("customers");
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState("");
  const customerRows = state.customers.filter(customer => `${customer.name} ${customer.sharePointId ?? ""} ${customer.note ?? ""} ${customer.contacts.map(contact => `${contact.name} ${contact.email ?? ""} ${contact.position ?? ""}`).join(" ")}`.toLowerCase().includes(query.toLowerCase()));
  const allContacts = [
    ...state.customers.flatMap(customer => customer.contacts.map(contact => ({ ...contact, company: customer.name, customerId: customer.id }))),
    ...state.quotations.map(quote => ({ name: quote.contact, email: quote.contactEmail, company: quote.customer, id: undefined, phone: quote.contactPhone, position: undefined, customerId: quote.opportunityId })),
    ...state.opportunities.filter(opportunity => opportunity.contact || opportunity.contactEmail).map(opportunity => ({ name: opportunity.contact, email: opportunity.contactEmail, company: opportunity.company, id: undefined, phone: undefined, position: undefined, customerId: opportunity.customerId ?? opportunity.id })),
    ...(state.manualContacts ?? []).map(person => ({ ...person, customerId: "" })),
  ].filter(contact => contact.name || contact.email);
  const contactRows = [...new Map(allContacts.map(contact => [`${(contact.email || contact.name).trim().toLowerCase()}|${contact.company.trim().toLowerCase()}`, contact])).values()]
    .filter(contact => `${contact.name} ${contact.email ?? ""} ${contact.company} ${contact.position ?? ""}`.toLowerCase().includes(query.toLowerCase()));
  const syncCustomers = async () => {
    setSyncing(true);
    setSyncMessage("");
    try {
      const response = await fetch("/api/crm/customer-sync", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: "{}" });
      const result = await response.json().catch(() => ({})) as { count?: number; message?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "Unable to sync SharePoint customers.");
      setSyncMessage(result.message || `${result.count ?? 0} customers synchronized.`);
      await onSynced();
    } catch (error) {
      setSyncMessage(error instanceof Error ? error.message : "Unable to sync SharePoint customers.");
    } finally {
      setSyncing(false);
    }
  };
  return <>
    <SectionHeader eyebrow="CUSTOMER RELATIONSHIPS" title="Companies & contacts" description="Manage CRM customers, contacts and synced SharePoint records." actions={<div className="flex flex-wrap gap-2">{directoryActions(kind => { setQuery(""); setTab(kind === "customer" ? "customers" : "contacts"); })}<ActionButton variant="secondary" icon={RefreshCw} disabled={!canWrite || !persistent || syncing} onClick={() => void syncCustomers()}>{syncing ? "Syncing…" : "Sync SharePoint customers"}</ActionButton></div>}/>
    {(!canWrite || !persistent) && <p className="mb-3 text-xs text-amber-800">{!canWrite ? "An editor or administrator account is required to add records." : "CRM storage is unavailable. Saving is disabled."}</p>}
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
        <div className="flex gap-1 rounded-lg bg-[#f2f2f2] p-1"><button onClick={() => setTab("customers")} className={classNames("rounded-md px-3 py-1.5 text-[10px]", tab === "customers" ? "bg-white font-semibold text-[#183561] shadow-sm" : "text-muted")}>Companies <span className="ml-1 text-[9px]">{state.customers.length}</span></button><button onClick={() => setTab("contacts")} className={classNames("rounded-md px-3 py-1.5 text-[10px]", tab === "contacts" ? "bg-white font-semibold text-[#183561] shadow-sm" : "text-muted")}>Contacts <span className="ml-1 text-[9px]">{contactRows.length}</span></button></div>
        <div className="flex h-9 w-full max-w-sm items-center gap-2 rounded-lg border border-line bg-white px-3 text-muted"><Search size={14}/><input className="w-full bg-transparent text-[11px] outline-none" value={query} onChange={e => setQuery(e.target.value)} placeholder={tab === "customers" ? "Search companies" : "Search contacts"}/></div>
      </div>
      {syncMessage && <p role="status" className="border-b border-line bg-[#ebfcc4]/50 px-4 py-2.5 text-[10px] font-medium text-[#183561]">{syncMessage}</p>}
      {tab === "customers" ? <div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left"><thead><tr className="h-10 border-b border-line bg-[#f2f2f2]/60 text-[9px] font-semibold text-[#5f6873]"><th className="px-5">Company</th><th className="px-3">SharePoint ID</th><th className="px-3">Primary contact</th><th className="px-3">Business email</th><th className="px-3">Note</th><th className="px-4">Source</th></tr></thead><tbody className="divide-y divide-line">{customerRows.map(customer => { const contact = customer.contacts[0] ?? state.manualContacts?.find(c => contactKey(c.company) === contactKey(customer.name)); return <tr key={customer.id} className="h-14 hover:bg-[#fafafa]"><td className="px-5 text-[10px] font-semibold text-[#183561]">{customer.name}</td><td className="px-3 font-mono text-[9px] text-muted">{customer.sharePointId || "—"}</td><td className="px-3 text-[10px]">{contact?.name || "—"}{contact?.position && <span className="ml-1 text-[9px] text-muted">· {contact.position}</span>}</td><td className="px-3 text-[10px] text-muted">{contact?.email || "—"}</td><td className="max-w-[220px] truncate px-3 text-[9px] text-muted">{customer.note || "—"}</td><td className="px-4"><StatusPill tone={customer.source === "sharepoint" ? "green" : "gray"}>{customer.source === "sharepoint" ? "SharePoint" : "Manual"}</StatusPill></td></tr>; })}{customerRows.length === 0 && <tr><td colSpan={6} className="py-12 text-center text-[11px] text-muted">No matching companies. Choose Add customer or sync SharePoint.</td></tr>}</tbody></table></div>
      : <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left"><thead><tr className="h-10 border-b border-line bg-[#f2f2f2]/60 text-[9px] font-semibold text-[#5f6873]"><th className="px-5">Contact</th><th className="px-3">Company</th><th className="px-3">Position</th><th className="px-3">Email</th><th className="px-3">Phone</th><th className="px-4">Related quotations</th></tr></thead><tbody className="divide-y divide-line">{contactRows.map((contact, index) => <tr key={`${contact.email || contact.name}-${contact.company}-${index}`} className="h-14 hover:bg-[#fafafa]"><td className="px-5"><div className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#eef2f8] text-[#183561]"><UserRound size={13}/></span><span className="text-[10px] font-medium text-[#183561]">{contact.name || "Unnamed contact"}</span></div></td><td className="px-3 text-[10px]">{contact.company || "—"}</td><td className="px-3 text-[9px] text-muted">{contact.position || "—"}</td><td className="px-3 text-[10px] text-muted">{contact.email || "—"}</td><td className="px-3 text-[10px] text-muted">{contact.phone || "—"}</td><td className="px-4 text-[10px]">{state.quotations.filter(quote => quote.contact === contact.name || (!!contact.email && quote.contactEmail.toLowerCase() === contact.email.toLowerCase())).length}</td></tr>)}{contactRows.length === 0 && <tr><td colSpan={6} className="py-12 text-center text-[11px] text-muted">No contacts found.</td></tr>}</tbody></table></div>}
    </Card>
    <p className="mt-3 text-[9px] leading-4 text-muted">SharePoint sync loads the full customer snapshot through the configured Power Automate flow. Each successful sync replaces SharePoint-sourced records; unmatched email requests are assigned to “To Be Selected.”</p>
  </>;
}

function IntegrationsView({ state, configured, isAdmin, onKeywords, notice, setNotice }: { state: WorkspaceState; configured: boolean; isAdmin: boolean; onKeywords: (keywords: string[]) => void; notice: string; setNotice: (message: string) => void }) {
  const [keywordText, setKeywordText] = useState(state.settings.outlookSubjectKeywords.join(", "));
  useEffect(() => setKeywordText(state.settings.outlookSubjectKeywords.join(", ")), [state.settings.outlookSubjectKeywords]);
  const endpoint = "/api/power-automate/outlook/opportunities";
  const publishedCrmOrigin = "https://goodcrm-agzl2bq7.manus.space";
  const isPreviewOrigin = typeof window !== "undefined" && (window.location.hostname.endsWith(".manus.computer") || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");
  const apiBase = typeof window === "undefined" || isPreviewOrigin ? publishedCrmOrigin : window.location.origin;
  const fullEndpoint = `${apiBase}${endpoint}`;
  const exampleBody = JSON.stringify({
    messageId: "<Message Id from the Outlook trigger>",
    subject: "<Subject from the Outlook trigger>",
    from: "<From from the Outlook trigger>",
    receivedAt: "<Received Time from the Outlook trigger>",
    bodyPreview: "<Body Preview from the Outlook trigger>",
    customerName: "<optional customer/company name if extracted>",
    contactName: "<optional contact name if extracted>",
    contactEmail: "<optional contact/sender email>",
    opportunityTitle: "<optional cleaned title; otherwise Subject is used>",
    isFlagged: true,
  }, null, 2);
  const flowSetup = [
    "Power Automate action: HTTP",
    "Method: POST",
    `URI: ${fullEndpoint}`,
    "Headers:",
    "  Content-Type: application/json",
    "  Authorization: Bearer <paste the configured POWER_AUTOMATE_API_KEY securely>",
    "Body (replace placeholders with Outlook trigger dynamic content):",
    exampleBody,
    "Before use: enable Secure Inputs/Outputs for the HTTP action and keep the bearer key in protected flow configuration. Never paste the key into the body or email fields.",
  ].join("\n");
  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(`${label} copied to clipboard.`);
    } catch {
      setNotice("Clipboard access is unavailable in this browser. Copy the displayed value manually.");
    }
  };
  return <><SectionHeader eyebrow="CONNECT YOUR TOOLS" title="Integrations" description="Connect email and product workflows to the quote desk."/>
    {isAdmin && <PowerBiConnection/>}
    <QuotationSyncCard isAdmin={isAdmin}/>
    <div className="grid gap-4 xl:grid-cols-2"><IntegrationCard icon={Cloud} title="QuickBooks" badge="Setup required" description="Import QuickBooks products, SKUs, and cost data into a selectable catalogue." tone="amber"><div className="flex items-start gap-3 rounded-lg bg-[#fdf3dc]/60 p-3"><div className="mt-0.5 flex h-7 w-7 items-center justify-center rounded-md bg-white text-[#8a6110]"><Package size={13}/></div><div><p className="text-[10px] font-semibold text-[#183561]">Ready for QuickBooks OAuth</p><p className="mt-1 text-[9px] leading-4 text-muted">Connect an Intuit developer app to synchronize your live QuickBooks items.</p></div></div><button onClick={() => setNotice("QuickBooks is not connected. Configure an Intuit developer app and approve company access before syncing live products.")} className="mt-3 h-8 rounded-lg border border-line px-3 text-[10px] font-medium text-[#183561] hover:bg-canvas">Connection requirements</button></IntegrationCard>
      <IntegrationCard icon={Mail} title="Outlook · via Power Automate" badge={configured ? "API ready" : "API key needed"} description="Flag an Outlook email to create a CRM opportunity through an authenticated HTTP request." tone={configured ? "green" : "amber"}>
        <div className="space-y-3">
          <Field label="Subject filters for unflagged Outlook requests"><input disabled={!isAdmin} className={inputClass} value={keywordText} onChange={e => setKeywordText(e.target.value)} placeholder="quotation, quote request, pricing, rfq"/></Field>
          <div className="flex items-center justify-between gap-2"><p className="text-[9px] text-muted">Flagged-message requests bypass these phrases. Other requests are matched on the server.</p><ActionButton variant="secondary" disabled={!isAdmin} onClick={() => onKeywords(keywordText.split(",").map(item => item.trim()).filter(Boolean))}>Save filters</ActionButton></div>
          <div className="rounded-lg border border-line bg-[#f2f2f2]/60 p-3"><p className="text-[9px] font-semibold uppercase tracking-[.1em] text-[#5f6873]">CRM request URL</p><code className="mt-2 block break-all text-[10px] text-[#183561]">{fullEndpoint}</code><div className="mt-2 flex flex-wrap items-center gap-2"><span className="text-[9px] text-muted">POST · Bearer authentication required</span><ActionButton variant="secondary" icon={ClipboardList} onClick={() => void copy(fullEndpoint, "CRM endpoint")}>Copy URL</ActionButton></div></div>
        </div>
      </IntegrationCard>
    </div>
    {isAdmin ? <Card className="mt-4 p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div className="flex items-start gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#eef2f8] text-[#183561]"><Zap size={16}/></span><div><h2 className="text-[12px] font-semibold text-[#183561]">Connect a flagged-email flow</h2><p className="mt-1 max-w-2xl text-[10px] leading-4 text-muted">Power Automate watches the mailbox, then sends the flagged message to this CRM endpoint. Flagged messages create opportunities regardless of subject filters; repeat trigger deliveries are deduplicated by message ID. The CRM matches known SharePoint customers by customer name, contact email, or customer name found in the request text.</p></div></div><StatusPill tone={configured ? "green" : "amber"}>{configured ? "Endpoint enabled" : "API key required"}</StatusPill></div>
      <div className="mt-4 grid gap-3 md:grid-cols-3"><Step number="1" title="Create the flow" text="In Power Automate, create an Automated cloud flow. Choose Office 365 Outlook → When an email is flagged (V3), then sign in and select the mailbox."/><Step number="2" title="Add an HTTP action" text="Set Method to POST and URI to the CRM request URL above. Set Content-Type to application/json."/><Step number="3" title="Authenticate and map fields" text="Set Authorization to Bearer followed by the project secret POWER_AUTOMATE_API_KEY. Map the Outlook trigger fields into the JSON below and set isFlagged to true."/></div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-[#eef2f8]/60 px-3 py-2.5"><p className="text-[9px] leading-4 text-muted">Copy the complete HTTP action checklist with the CRM URI, headers, and sample body. It includes a credential placeholder only; the secret is never copied from or shown by the CRM.</p><ActionButton variant="secondary" icon={ClipboardList} onClick={() => void copy(flowSetup, "HTTP action setup")}>Copy HTTP setup</ActionButton></div>
      <div className="mt-4 grid gap-3 lg:grid-cols-2"><div className="rounded-lg border border-line bg-[#f2f2f2]/60 p-3"><div className="flex items-center justify-between gap-2"><p className="text-[9px] font-semibold uppercase tracking-[.1em] text-[#5f6873]">HTTP request body</p><ActionButton variant="secondary" icon={ClipboardList} onClick={() => void copy(exampleBody, "Request body example")}>Copy example</ActionButton></div><pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words text-[9px] leading-4 text-[#183561]">{exampleBody}</pre><p className="mt-2 text-[9px] leading-4 text-muted">Replace each angle-bracket value with its matching Outlook dynamic-content token; keep <code>isFlagged</code> set to <code>true</code>.</p></div><div className="rounded-lg border border-line bg-[#fafafa] p-3"><p className="text-[9px] font-semibold uppercase tracking-[.1em] text-[#0f4ba3]">Credential handling</p><p className="mt-2 text-[10px] leading-4 text-muted">The CRM never displays or copies the saved API key. Use the configured <code>POWER_AUTOMATE_API_KEY</code> project secret as the HTTP action Bearer token. Turn on Secure Inputs/Outputs for the HTTP action and never put the key in CRM notes, the request body, or email content.</p><a className="mt-2 inline-block text-[9px] font-medium text-[#0f4ba3] underline" href="https://learn.microsoft.com/en-us/connectors/office365/" target="_blank" rel="noreferrer">Microsoft Office 365 Outlook trigger reference</a></div></div>
    </Card> : <div className="mt-4 rounded-lg border border-line bg-white p-4 text-[10px] text-muted">Workspace administrator access is required to configure the flagged-email flow or change Outlook subject filters.</div>}
    <Card className="mt-4 p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-[12px] font-semibold text-[#183561]">Power Automate API</h2><p className="mt-1 max-w-2xl text-[10px] leading-4 text-muted">The authenticated API receives flagged Outlook messages, deduplicates retries, and creates opportunities in this workspace. Customer records are synced from your SharePoint flow.</p></div><StatusPill tone={configured ? "green" : "amber"}>{configured ? "Ready for API requests" : "Configure API key to activate"}</StatusPill></div><div className="mt-4 grid gap-3 lg:grid-cols-2"><ApiCard method="POST" route="/api/power-automate/outlook/opportunities" note="Flagged Outlook message → opportunity"/><ApiCard method="POST" route="/api/v1/opportunities" note="Create opportunity directly"/><ApiCard method="POST" route="/api/power-automate/sharepoint/customers" note="Push SharePoint customer snapshot"/><ApiCard method="GET" route="/api/v1/customers" note="Read CRM customers and contacts"/><ApiCard method="GET" route="/api/v1/opportunities" note="List opportunities"/><ApiCard method="GET" route="/api/power-automate/docs" note="Request and payload documentation"/></div></Card>
    {notice && <div className="fixed bottom-5 right-5 z-40 max-w-sm rounded-xl border border-line bg-white p-4 shadow-xl"><div className="flex items-start gap-3"><p className="text-[11px] leading-5">{notice}</p><button onClick={() => setNotice("")} className="text-muted"><X size={14}/></button></div></div>}
  </>;
}
function IntegrationCard({ icon: Icon, title, badge, description, tone, children }: { icon: typeof Activity; title: string; badge: string; description: string; tone: "green" | "amber"; children: ReactNode }) {
  return <Card className="p-5"><div className="flex items-start justify-between gap-3"><div className="flex items-start gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#eef2f8] text-[#183561]"><Icon size={16}/></span><div><h2 className="text-[12px] font-semibold text-[#183561]">{title}</h2><p className="mt-1 max-w-sm text-[10px] leading-4 text-muted">{description}</p></div></div><StatusPill tone={tone}>{badge}</StatusPill></div><div className="mt-5">{children}</div></Card>;
}
function ApiCard({ method, route, note }: { method: string; route: string; note: string }) {
  return <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white px-3 py-2.5"><span className={classNames("rounded px-1.5 py-1 font-mono text-[8px] font-bold", method === "GET" ? "bg-[#e8f0fe] text-[#0f4ba3]" : "bg-[#ebfcc4] text-[#183561]")}>{method}</span><code className="text-[9px] font-medium text-[#183561]">{route}</code><span className="ml-auto text-[9px] text-muted">{note}</span></div>;
}
function Step({ number, title, text }: { number: string; title: string; text: string }) {
  return <div className="flex min-w-[180px] flex-1 gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#183561] text-[9px] font-semibold text-[#71f05f]">{number}</span><div><p className="text-[9px] font-semibold text-[#183561]">{title}</p><p className="mt-0.5 text-[9px] leading-4 text-muted">{text}</p></div></div>;
}

function SettingsView({ state, isAdmin, tab, setTab, updateState, memberDraft, setMemberDraft, uploadLogo, uploadBanner }: { state: WorkspaceState; isAdmin: boolean; tab: "workspace" | "documents" | "members"; setTab: (tab: "workspace" | "documents" | "members") => void; updateState: (updater: (state: WorkspaceState) => WorkspaceState) => void; memberDraft: string; setMemberDraft: (value: string) => void; uploadLogo: (event: ChangeEvent<HTMLInputElement>) => void; uploadBanner: (event: ChangeEvent<HTMLInputElement>) => void }) {
  const [docSubTab, setDocSubTab] = useState<"quotation" | "delivery">("quotation");
  const [provisionBusyEmail, setProvisionBusyEmail] = useState<string | null>(null);
  const [provisionResult, setProvisionResult] = useState<{ email: string; temporaryPassword: string; created: boolean } | null>(null);
  const [provisionError, setProvisionError] = useState("");
  const [copiedPw, setCopiedPw] = useState(false);

  const activeLayout = quotationLayout(state.settings);
  const applyHighTechQuoteTemplate = () => updateState(current => ({
    ...current,
    settings: current.settings.classicQuotation ? { ...current.settings, quoteLayout: structuredClone(HIGH_TECH_GROUP_QUOTE_LAYOUT), quoteHeaderHeight:15, quoteFooterHeight:10 } :
      { ...current.settings, brandedQuoteLayout: structuredClone(brandLayout), brandedHeaderHeight:15.85, brandedFooterHeight:5, quotePdfOrientation:"portrait" },
  }));

  const delivery = deliveryDesign(state.settings);
  const applyHighTechDeliveryTemplate = () => updateState(current => ({
    ...current,
    settings: {
      ...current.settings,
      brandedDeliveryLayout: deliveryTemplate(), brandedDeliveryHeader: 15.85, brandedDeliveryFooter: 5,
      deliveryDocumentHeading: "DELIVERY NOTE",
    },
  }));

  const copyQuoteLayoutToDelivery = () => updateState(current => ({
    ...current,
    settings: {
      ...current.settings,
      brandedDeliveryLayout: deliveryTemplate(current.settings.brandedQuoteLayout),
      brandedDeliveryHeader: current.settings.brandedHeaderHeight ?? 15.85,
      brandedDeliveryFooter: 5,
    },
  }));

  const fields = state.settings.exportFields;
  const updateExport = (patch: Partial<typeof fields>) => updateState(current => ({ ...current, settings: { ...current.settings, exportFields: { ...current.settings.exportFields, ...patch } } }));
  const toggleField = (key: keyof Omit<typeof fields, "mapping">) => updateExport({ [key]: !fields[key] } as Partial<typeof fields>);

  const provisionMemberPassword = async (email: string, name: string, role: "Admin" | "Editor" | "Viewer") => {
    setProvisionBusyEmail(email);
    setProvisionError("");
    setProvisionResult(null);
    setCopiedPw(false);
    try {
      const response = await fetch("/api/crm/admin/members/provision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email, name, role }),
      });
      const payload = await response.json().catch(() => ({})) as { ok?: boolean; created?: boolean; email?: string; temporaryPassword?: string; error?: string };
      if (!response.ok || !payload.temporaryPassword) {
        setProvisionError(payload.error || "Unable to create or reset this user's password.");
        return;
      }
      setProvisionResult({ email: payload.email || email, temporaryPassword: payload.temporaryPassword, created: Boolean(payload.created) });
    } catch {
      setProvisionError("Unable to reach the password provisioning endpoint.");
    } finally {
      setProvisionBusyEmail(null);
    }
  };

  const addMember = (event: FormEvent) => {
    event.preventDefault();
    const email = memberDraft.trim().toLowerCase();
    if (!email || state.members.some(member => member.email.toLowerCase() === email)) return;
    const name = email.split("@")[0];
    updateState(current => ({ ...current, members: [...current.members, { id: newId(), name, fullName: "", phoneNumber: "", email, role: "Editor", status: "Active" }] }));
    setMemberDraft("");
    void provisionMemberPassword(email, name, "Editor");
  };

  return <>
    <SectionHeader eyebrow="WORKSPACE CONTROL" title="Settings" description="Manage High Tech Group identity, document layouts, supplier contact info, and team login credentials."/>
    <div className="mb-5 flex gap-1 border-b border-line">
      {([{ id: "workspace", label: "Workspace", icon: Settings2 }, { id: "documents", label: "Documents & Delivery", icon: FileText }, { id: "members", label: "Members & Passwords", icon: Users }] as const).map(item => {
        const Icon = item.icon;
        return <button key={item.id} onClick={() => setTab(item.id)} className={classNames("flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-[11px]", tab === item.id ? "border-[#183561] font-semibold text-[#183561]" : "border-transparent text-muted hover:text-[#183561]")}><Icon size={13}/>{item.label}</button>;
      })}
    </div>

    {tab === "workspace" && <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
      <Card className="p-5"><div className="mb-5"><h2 className="text-[12px] font-semibold text-[#183561]">Workspace identity</h2><p className="mt-1 text-[10px] text-muted">The workspace name appears across the app and generated quote/delivery documents.</p></div>
        <div className="max-w-xl space-y-4">
          <Field label="Workspace name"><input disabled={!isAdmin} className={inputClass} value={state.settings.workspaceName} maxLength={120} onChange={e => updateState(current => ({ ...current, settings: { ...current.settings, workspaceName: e.target.value } }))}/></Field>
          <Field label="Base currency"><select disabled={!isAdmin} className={selectClass} value={state.settings.baseCurrency} onChange={e => updateState(current => ({ ...current, settings: { ...current.settings, baseCurrency: e.target.value as CurrencyCode } }))}>{CURRENCIES.map(currency => <option key={currency}>{currency}</option>)}</select></Field>
          <div className="border-t border-line pt-4"><h3 className="text-[11px] font-semibold text-[#183561]">Quotation numbering</h3><p className="mt-1 text-[9px] leading-4 text-muted">New quotations use the next available number. Existing numbers are kept as-is and can be edited on each quotation.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label="Prefix"><input disabled={!isAdmin} maxLength={32} className={inputClass} value={state.settings.quoteNumbering.prefix} onChange={e => updateState(current => ({ ...current, settings: { ...current.settings, quoteNumbering: { ...current.settings.quoteNumbering, prefix: e.target.value } } }))}/></Field>
              <Field label="Year"><input disabled={!isAdmin} type="number" min="2000" max="9999" className={inputClass} value={state.settings.quoteNumbering.year} onChange={e => updateState(current => ({ ...current, settings: { ...current.settings, quoteNumbering: { ...current.settings.quoteNumbering, year: e.target.value } } }))}/></Field>
              <Field label="Next sequence number"><input disabled={!isAdmin} type="number" min="1" step="1" className={inputClass} value={state.settings.quoteNumbering.nextSequence} onChange={e => updateState(current => ({ ...current, settings: { ...current.settings, quoteNumbering: { ...current.settings.quoteNumbering, nextSequence: Math.max(1, Math.floor(Number(e.target.value) || 1)) } } }))}/></Field>
              <Field label="Sequence digits"><input disabled={!isAdmin} type="number" min="1" max="8" step="1" className={inputClass} value={state.settings.quoteNumbering.padding} onChange={e => updateState(current => ({ ...current, settings: { ...current.settings, quoteNumbering: { ...current.settings.quoteNumbering, padding: Math.max(1, Math.min(8, Math.floor(Number(e.target.value) || 3))) } } }))}/></Field>
            </div>
            <p className="mt-2 text-[9px] text-muted">Next number: <span className="font-mono font-semibold text-[#183561]">{nextAvailableQuotationNumber(state.quotations, state.settings.quoteNumbering).number}</span></p>
          </div>
        </div>
      </Card>
      <Card className="p-5">
        <div className="flex items-center gap-2"><ShieldCheck size={15} className="text-[#0f4ba3]"/><h2 className="text-[11px] font-semibold text-[#183561]">Access and security</h2></div>
        <div className="mt-4 space-y-3">
          <SettingInfo label="Your access" value={isAdmin ? "Workspace admin" : "Team member"}/>
          <SettingInfo label="Sign-in" value="Email + Password (Better Auth)"/>
          <SettingInfo label="Concurrent devices" value="Max 2 per user"/>
          <SettingInfo label="Idle timeout" value="5 hours inactivity"/>
          <SettingInfo label="Database" value="Shared managed MySQL"/>
          <div className="rounded-lg border border-line bg-[#eef2f8]/60 p-3 text-[9px] leading-4 text-[#183561]">Unauthenticated visitors see only the sign-in screen. Manage member credentials and reset temporary passwords under Settings → Members &amp; Passwords.</div>
        </div>
      </Card>
    </div>}

    {tab === "documents" && <div className="space-y-4">
      <Card className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[12px] font-semibold text-[#183561]">Supplier &amp; company contact information (all documents)</h2>
            <p className="mt-0.5 text-[10px] text-muted">Displayed on generated PDF quotations, technical proposals, delivery requests, Excel quotations, and purchase orders.</p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Supplier / company name"><input disabled={!isAdmin} className={inputClass} value={state.settings.documentSupplierName} onChange={e => updateState(current => ({ ...current, settings: { ...current.settings, documentSupplierName: e.target.value } }))} placeholder="High Tech Group"/></Field>
          <Field label="Contact person name"><input disabled={!isAdmin} className={inputClass} value={state.settings.documentContactName} onChange={e => updateState(current => ({ ...current, settings: { ...current.settings, documentContactName: e.target.value } }))} placeholder="e.g. Sales Team or user name"/></Field>
          <Field label="Contact phone number"><input disabled={!isAdmin} className={inputClass} value={state.settings.documentContactPhone} onChange={e => updateState(current => ({ ...current, settings: { ...current.settings, documentContactPhone: e.target.value } }))} placeholder="+964 750 000 0000"/></Field>
          <Field label="Contact email"><input disabled={!isAdmin} type="email" className={inputClass} value={state.settings.documentContactEmail} onChange={e => updateState(current => ({ ...current, settings: { ...current.settings, documentContactEmail: e.target.value } }))} placeholder="sales@hightech.iq"/></Field>
        </div>
      </Card>

      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setDocSubTab("quotation")} className={classNames("inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-[11px] font-semibold transition", docSubTab === "quotation" ? "border-[#183561] bg-[#183561] text-white" : "border-line bg-white text-[#183561] hover:bg-[#f2f2f2]")}><FileText size={13}/>Quotation layout &amp; options</button>
        <button type="button" onClick={() => setDocSubTab("delivery")} className={classNames("inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-[11px] font-semibold transition", docSubTab === "delivery" ? "border-[#183561] bg-[#183561] text-white" : "border-line bg-white text-[#183561] hover:bg-[#f2f2f2]")}><Truck size={13}/>Delivery note layout &amp; options</button>
      </div>

      {docSubTab === "quotation" ? (
        <div className="grid gap-4 xl:grid-cols-[1.15fr_.85fr]">
          <div className="min-w-0 xl:col-span-2">
            <label className="mb-3 flex flex-wrap items-center gap-3 text-xs font-semibold">Quotation template
              <select className={selectClass + " max-w-xs"} disabled={!isAdmin} value={state.settings.classicQuotation ? "classic" : "brand"} onChange={e => {
                const classicQuotation=e.target.value === "classic";
                updateState(current => ({ ...current, settings: { ...current.settings, classicQuotation } }));
              }}>
                <option value="brand">High Tech v1.4 · page 58</option><option value="classic">Previous layout</option>
              </select>
            </label>
            <RdlQuotationDesigner key={state.settings.classicQuotation ? "classic" : "brand"}
              mode="quotation"
              elements={activeLayout.layout}
              orientation={state.settings.quotePdfOrientation}
              headerHeight={activeLayout.header}
              footerHeight={activeLayout.footer}
              onBandHeightsChangeAction={(header, footer) => updateState(current => ({ ...current, settings: { ...current.settings, ...(current.settings.classicQuotation ? {quoteHeaderHeight:header, quoteFooterHeight:footer} : {brandedHeaderHeight:header, brandedFooterHeight:footer}) } }))}
              disabled={!isAdmin}
              onChangeAction={layout => updateState(current => ({ ...current, settings: { ...current.settings, ...(current.settings.classicQuotation ? {quoteLayout:layout} : {brandedQuoteLayout:layout}) } }))}
              onApplyHighTechTemplateAction={applyHighTechQuoteTemplate}
            />
          </div>
          <Card className="space-y-5 p-5">
            <div><h2 className="text-[12px] font-semibold text-[#183561]">Quotation data and document options</h2><p className="mt-1 text-[10px] text-muted">Place and style PDF content in the freeform canvas above. These controls manage document metadata and spreadsheet defaults.</p></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Supplier address"><input className={inputClass} disabled={!isAdmin} value={state.settings.supplierAddress ?? ""} onChange={e=>{const supplierAddress=e.target.value; updateState(c=>({...c,settings:{...c.settings,supplierAddress}}));}}/></Field>
              <Field label="Tax / registration number"><input className={inputClass} disabled={!isAdmin} value={state.settings.supplierRegistration ?? ""} onChange={e=>{const supplierRegistration=e.target.value; updateState(c=>({...c,settings:{...c.settings,supplierRegistration}}));}}/></Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2"><Field label="PDF page orientation"><select disabled={!isAdmin} className={selectClass} value={state.settings.quotePdfOrientation} onChange={e => updateState(current => ({ ...current, settings: { ...current.settings, quotePdfOrientation: e.target.value as WorkspaceState["settings"]["quotePdfOrientation"] } }))}><option value="auto">Auto-fit columns</option><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></Field></div>
            <label className="flex items-center gap-2 text-[10px] text-[#3b4754]"><input disabled={!isAdmin} type="checkbox" checked={state.settings.showPaymentDetails} onChange={event => updateState(current => ({ ...current, settings: { ...current.settings, showPaymentDetails: event.target.checked } }))}/>Show payment details and terms in commercial quotations</label>
            <div className="space-y-3 border-t border-line pt-4">
              <div><p className="text-[10px] font-semibold text-[#183561]">Document wording</p></div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Commercial PDF heading"><input disabled={!isAdmin} className={inputClass} value={state.settings.quoteDocumentHeading} onChange={e => updateState(current => ({ ...current, settings: { ...current.settings, quoteDocumentHeading: e.target.value } }))}/></Field>
                <Field label="Technical PDF heading"><input disabled={!isAdmin} className={inputClass} value={state.settings.quoteTechnicalHeading} onChange={e => updateState(current => ({ ...current, settings: { ...current.settings, quoteTechnicalHeading: e.target.value } }))}/></Field>
                <Field label="Authorized person label"><input disabled={!isAdmin} className={inputClass} value={state.settings.quoteAuthorizedPersonLabel} onChange={e => updateState(current => ({ ...current, settings: { ...current.settings, quoteAuthorizedPersonLabel: e.target.value } }))}/></Field>
                <Field label="Signature label"><input disabled={!isAdmin} className={inputClass} value={state.settings.quoteSignatureLabel} onChange={e => updateState(current => ({ ...current, settings: { ...current.settings, quoteSignatureLabel: e.target.value } }))}/></Field>
                <Field label="Commercial PDF footer note"><textarea disabled={!isAdmin} className={textAreaClass} value={state.settings.quoteFooterText} onChange={e => updateState(current => ({ ...current, settings: { ...current.settings, quoteFooterText: e.target.value } }))}/></Field>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2"><Field label="Logo image · PNG/JPG, max 1 MB"><input disabled={!isAdmin} type="file" accept="image/png,image/jpeg" onChange={uploadLogo} className="block w-full text-[10px] file:mr-2 file:rounded-md file:border-0 file:bg-[#eef2f8] file:px-2.5 file:py-2 file:text-[10px] file:font-medium file:text-[#183561]"/></Field><Field label="Document banner image · PNG/JPG, max 1 MB"><input disabled={!isAdmin} type="file" accept="image/png,image/jpeg" onChange={uploadBanner} className="block w-full text-[10px] file:mr-2 file:rounded-md file:border-0 file:bg-[#eef2f8] file:px-2.5 file:py-2 file:text-[10px] file:font-medium file:text-[#183561]"/></Field></div>
            {(state.settings.quoteLogoDataUrl || state.settings.quoteBannerDataUrl) && <div className="flex flex-wrap gap-4 rounded-lg border border-line p-3">{state.settings.quoteLogoDataUrl && <div className="flex items-center gap-2"><img src={state.settings.quoteLogoDataUrl} alt="Quotation logo preview" className="h-10 max-w-[110px] object-contain"/><span className="text-[9px] text-muted">PDF logo</span><button disabled={!isAdmin} onClick={() => updateState(current => ({ ...current, settings: { ...current.settings, quoteLogoDataUrl: "" } }))} className="text-[9px] text-[#d84a4a]">Remove</button></div>}{state.settings.quoteBannerDataUrl && <div className="flex items-center gap-2"><img src={state.settings.quoteBannerDataUrl} alt="Quotation banner preview" className="h-10 max-w-[170px] object-cover"/><span className="text-[9px] text-muted">PDF banner</span><button disabled={!isAdmin} onClick={() => updateState(current => ({ ...current, settings: { ...current.settings, quoteBannerDataUrl: "" } }))} className="text-[9px] text-[#d84a4a]">Remove</button></div>}</div>}
            <div className="border-t border-line pt-4"><p className="mb-3 text-[10px] font-semibold text-[#183561]">Show or hide quotation fields (Excel)</p>{[
              { title: "Quote details", fields: [{key:"showQuoteNumber",label:"Quotation number"},{key:"showTitle",label:"Title"},{key:"showCustomer",label:"Customer"},{key:"showContact",label:"Contact name"},{key:"showContactEmail",label:"Contact email"},{key:"showContactPhone",label:"Contact phone"},{key:"showOwner",label:"Prepared by / owner"},{key:"showStatus",label:"Status"},{key:"showValidUntil",label:"Valid until"},{key:"showCurrency",label:"Currency"},{key:"showBillTo",label:"Bill To address"},{key:"showShipTo",label:"Ship To address"},{key:"showFxRate",label:"Exchange rate"}] },
              { title: "Item table columns", fields: [{key:"showSku",label:"SKU"},{key:"showDescription",label:"Description"},{key:"showQuantity",label:"Quantity"},{key:"showUnitCost",label:"Unit cost"},{key:"showMarkup",label:"Profit margin %"},{key:"showDiscount",label:"Discount %"},{key:"showTax",label:"Tax rate and amount"},{key:"showWarranty",label:"Warranty"},{key:"showAvailability",label:"Availability"},{key:"showSupplier",label:"Supplier information"},{key:"showQuantityToShip",label:"Quantity to ship"},{key:"showQuantityShipped",label:"Quantity shipped"},{key:"showQuantityInvoiced",label:"Quantity invoiced"}] },
              { title: "Totals", fields: [{key:"showCostSubtotal",label:"Cost subtotal"},{key:"showMarkupAmount",label:"Profit amount"},{key:"showSubtotal",label:"Subtotal"},{key:"showTaxTotal",label:"Tax total"},{key:"showGrandTotal",label:"Grand total"}] },
            ].map(group => <div key={group.title} className="mb-4"><p className="mb-2 text-[9px] font-semibold text-[#0f4ba3]">{group.title}</p><div className="grid gap-y-2 sm:grid-cols-2">{group.fields.map(item => <label key={item.key} className="flex items-center gap-2 text-[10px] text-[#3b4754]"><input disabled={!isAdmin} type="checkbox" checked={fields[item.key as keyof Omit<typeof fields, "mapping">]} onChange={() => toggleField(item.key as keyof Omit<typeof fields, "mapping">)}/>{item.label}</label>)}</div></div>)}</div>
          </Card>
          <div className="space-y-4"><Card className="p-5"><h2 className="text-[12px] font-semibold text-[#183561]">Rename table headers (Excel)</h2><p className="mt-1 text-[10px] text-muted">These labels are used for visible line-item columns in the quotation Excel exports.</p><div className="mt-4 grid gap-3 sm:grid-cols-2">{(Object.keys(fields.mapping) as Array<keyof typeof fields.mapping>).filter(key => key !== "shippingCost").map(key => <Field key={key} label={key}><input disabled={!isAdmin} className={inputClass} value={fields.mapping[key]} onChange={e => updateExport({ mapping: { ...fields.mapping, [key]: e.target.value } })}/></Field>)}</div></Card></div>
        </div>
      ) : (
        <div className="space-y-4">
          <RdlQuotationDesigner
            mode="delivery"
            deliveryHeading={deliveryTitle(state.settings)}
            elements={delivery.layout}
            orientation={state.settings.deliveryPdfOrientation}
            headerHeight={delivery.header}
            footerHeight={delivery.footer}
            onBandHeightsChangeAction={(brandedDeliveryHeader, brandedDeliveryFooter) => updateState(current => ({ ...current, settings: { ...current.settings, brandedDeliveryHeader, brandedDeliveryFooter } }))}
            disabled={!isAdmin}
            onChangeAction={brandedDeliveryLayout => updateState(current => ({ ...current, settings: { ...current.settings, brandedDeliveryLayout } }))}
            onApplyHighTechTemplateAction={applyHighTechDeliveryTemplate}
            onCopyFromQuotationAction={copyQuoteLayoutToDelivery}
          />
          <Card className="space-y-4 p-5">
            <div>
              <h2 className="text-[12px] font-semibold text-[#183561]">Delivery note document options</h2>
              <p className="mt-1 text-[10px] text-muted">Customize the heading and page orientation for generated delivery / transport request PDFs. Pricing columns and totals are automatically excluded.</p>
            </div>
            <div className="grid max-w-2xl gap-3 sm:grid-cols-2">
              <Field label="Delivery PDF heading"><input disabled={!isAdmin} className={inputClass} value={state.settings.deliveryDocumentHeading === "DELIVERY / TRANSPORT REQUEST" ? "DELIVERY NOTE" : state.settings.deliveryDocumentHeading} onChange={e => updateState(current => ({ ...current, settings: { ...current.settings, deliveryDocumentHeading: e.target.value } }))}/></Field>
              <Field label="Delivery PDF page orientation">
                <select disabled={!isAdmin} className={selectClass} value={state.settings.deliveryPdfOrientation} onChange={e => updateState(current => ({ ...current, settings: { ...current.settings, deliveryPdfOrientation: e.target.value as WorkspaceState["settings"]["deliveryPdfOrientation"] } }))}>
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                  <option value="auto">Auto-fit columns</option>
                </select>
              </Field>
            </div>
          </Card>
        </div>
      )}
    </div>}

    {tab === "members" && <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-line p-4">
          <div><h2 className="text-[12px] font-semibold text-[#183561]">Workspace members</h2><p className="mt-1 text-[10px] text-muted">Manage active High Tech Group users and generate or reset their temporary sign-in passwords.</p></div>
          <StatusPill tone="blue">{state.members.length} listed</StatusPill>
        </div>
        {provisionError && <div role="alert" className="border-b border-line bg-[#fbe9e9] px-4 py-3 text-[11px] font-medium text-[#b33232]">{provisionError}</div>}
        {provisionResult && (
          <div role="status" className="border-b border-line bg-[#ebfcc4]/70 px-4 py-3 text-[11px] text-[#183561]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold">{provisionResult.created ? "Account created" : "Temporary password reset"} for {provisionResult.email}</p>
                <p className="mt-1 text-[10px]">Temporary password (forced change on next sign-in): <code className="rounded bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-[#183561]">{provisionResult.temporaryPassword}</code></p>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => { void navigator.clipboard.writeText(provisionResult.temporaryPassword); setCopiedPw(true); }} className="inline-flex h-7 items-center gap-1 rounded-md bg-[#183561] px-2.5 text-[10px] font-medium text-white"><Copy size={11}/>{copiedPw ? "Copied" : "Copy password"}</button>
                <button type="button" onClick={() => setProvisionResult(null)} className="text-[#183561]"><X size={14}/></button>
              </div>
            </div>
          </div>
        )}
        <div className="divide-y divide-line">
          {state.members.map(member => (
            <div key={member.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#eef2f8] text-[#183561]"><UserRound size={14}/></div>
              <div className="min-w-0 flex-1"><p className="text-[10px] font-semibold text-[#183561]">{member.fullName?.trim() || member.name || member.email}</p><p className="mt-0.5 truncate text-[9px] text-muted">{member.email || "Team member"}</p></div>
              <div className="grid w-full gap-2 sm:w-auto sm:grid-cols-2">
                <input disabled={!isAdmin} aria-label={`Full name for ${member.email}`} className="h-7 w-full rounded-md border border-line bg-white px-2 text-[9px] sm:w-36" placeholder="Full name" value={member.fullName ?? member.name} onChange={e => updateState(current => ({ ...current, members: current.members.map(item => item.id === member.id ? { ...item, fullName: e.target.value } : item) }))}/>
                <input disabled={!isAdmin} type="tel" aria-label={`Phone number for ${member.email}`} className="h-7 w-full rounded-md border border-line bg-white px-2 text-[9px] sm:w-36" placeholder="Phone number" value={member.phoneNumber ?? ""} onChange={e => updateState(current => ({ ...current, members: current.members.map(item => item.id === member.id ? { ...item, phoneNumber: e.target.value } : item) }))}/>
              </div>
              {isAdmin ? <select className="h-7 rounded-md border border-line bg-white px-2 text-[9px]" value={member.role} onChange={e => updateState(current => ({ ...current, members: current.members.map(item => item.id === member.id ? { ...item, role: e.target.value as typeof item.role } : item) }))}><option>Admin</option><option>Editor</option><option>Viewer</option></select> : <StatusPill>{member.role}</StatusPill>}
              <select disabled={!isAdmin} className="h-7 rounded-md border border-line bg-white px-2 text-[9px]" value={member.status} onChange={e => updateState(current => ({ ...current, members: current.members.map(item => item.id === member.id ? { ...item, status: e.target.value as typeof item.status } : item) }))}><option>Active</option><option>Invited</option></select>
              {isAdmin && (
                <button type="button" disabled={provisionBusyEmail === member.email} onClick={() => void provisionMemberPassword(member.email, member.fullName?.trim() || member.name, member.role)} className="inline-flex h-7 items-center gap-1 rounded-md border border-line bg-white px-2 text-[9px] font-medium text-[#183561] hover:bg-[#eef2f8] disabled:opacity-40">
                  <KeyRound size={11}/>{provisionBusyEmail === member.email ? "Working…" : "Reset password"}
                </button>
              )}
              {isAdmin && <button onClick={() => updateState(current => ({ ...current, members: current.members.filter(item => item.id !== member.id) }))} className="rounded p-1 text-muted hover:bg-[#fbe9e9] hover:text-[#d84a4a]" title="Remove member"><X size={13}/></button>}
            </div>
          ))}
        </div>
        <form onSubmit={addMember} className="flex gap-2 border-t border-line bg-[#fafafa] p-4">
          <input disabled={!isAdmin} type="email" required className={inputClass} placeholder="teammate@hightech.iq" value={memberDraft} onChange={e => setMemberDraft(e.target.value)}/>
          <button disabled={!isAdmin} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#183561] px-3 text-[10px] font-medium text-white hover:bg-[#0f4ba3] disabled:opacity-40"><Plus size={12}/>Add &amp; create password</button>
        </form>
      </Card>
      <Card className="p-5">
        <div className="flex items-center gap-2"><Users size={15} className="text-[#0f4ba3]"/><h2 className="text-[11px] font-semibold text-[#183561]">Role access &amp; sign-in policy</h2></div>
        <div className="mt-4 space-y-3">
          <RoleInfo role="Admin" detail="Manage workspace name, members & temporary passwords, products, document layouts, and all CRM records."/>
          <RoleInfo role="Editor" detail="Create and update opportunities, quotations, delivery requests, products-in-quotes, and timeline activity."/>
          <RoleInfo role="Viewer" detail="Browse opportunities, quotations, and SharePoint accounts without changing shared records."/>
        </div>
        <p className="mt-4 border-t border-line pt-3 text-[9px] leading-4 text-muted">Each account uses Email + Password sign-in (Better Auth), requires a password change on first login, allows up to 2 concurrent devices, and automatically expires after 5 hours of inactivity.</p>
      </Card>
    </div>}
  </>;
}
function SettingInfo({ label, value }: { label: string; value: string }) { return <div className="flex items-center justify-between gap-3"><span className="text-[9px] text-muted">{label}</span><span className="text-right text-[9px] font-semibold text-[#183561]">{value}</span></div>; }
function RoleInfo({ role, detail }: { role: string; detail: string }) { return <div className="rounded-lg bg-[#f2f2f2]/70 p-3"><div className="flex items-center justify-between"><p className="text-[10px] font-semibold text-[#183561]">{role}</p><ChevronRight size={12} className="text-muted"/></div><p className="mt-1 text-[9px] leading-4 text-muted">{detail}</p></div>; }
