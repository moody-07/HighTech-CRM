export type ActivityKind = "note" | "email" | "phone" | "message";
export type CurrencyCode = "USD" | "IQD" | "EUR" | "GBP";
export type ProductSource = "quickbooks" | "write_in";

export interface QuoteItem {
  id: string;
  source: ProductSource;
  productId?: string;
  sku: string;
  description: string;
  quantity: number;
  unitCost: number;
  markupPercent: number;
}

export interface QuoteActivity {
  id: string;
  kind: ActivityKind;
  title: string;
  body: string;
  author: string;
  occurredAt: string;
}

export interface Opportunity {
  id: string;
  title: string;
  company: string;
  contact: string;
  stage: "New" | "Qualified" | "Proposal" | "Negotiation" | "Won" | "Lost";
  amount: number;
  currency: CurrencyCode;
  owner: string;
  source: "manual" | "outlook";
  sourceMessageId?: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  description: string;
  unitCost: number;
  currency: CurrencyCode;
  source: ProductSource;
  selected: boolean;
}

export interface Quotation {
  id: string;
  number: string;
  opportunityId: string;
  title: string;
  customer: string;
  contact: string;
  contactEmail: string;
  billTo: string;
  shipTo: string;
  status: "Draft" | "Sent" | "Accepted" | "Expired";
  currency: CurrencyCode;
  fxRate: number;
  taxPercent: number;
  validUntil: string;
  owner: string;
  design: "Slate" | "Paper" | "Bold";
  items: QuoteItem[];
  timeline: QuoteActivity[];
  createdAt: string;
}

export interface ExportFieldOptions {
  showBillTo: boolean;
  showShipTo: boolean;
  showSku: boolean;
  showUnitCost: boolean;
  showMarkup: boolean;
  showTax: boolean;
  showFxRate: boolean;
  mapping: {
    sku: string;
    description: string;
    quantity: string;
    unitPrice: string;
    lineTotal: string;
  };
}

export interface WorkspaceState {
  settings: {
    workspaceName: string;
    baseCurrency: CurrencyCode;
    outlookSubjectKeywords: string[];
    quoteLogoDataUrl: string;
    defaultDesign: "Slate" | "Paper" | "Bold";
    exportFields: ExportFieldOptions;
  };
  members: Array<{ id: string; name: string; email: string; role: "Admin" | "Editor" | "Viewer"; status: "Active" | "Invited" }>;
  opportunities: Opportunity[];
  products: Product[];
  quotations: Quotation[];
}

export const DEFAULT_EXPORT_FIELDS: ExportFieldOptions = {
  showBillTo: true,
  showShipTo: true,
  showSku: true,
  showUnitCost: false,
  showMarkup: false,
  showTax: true,
  showFxRate: true,
  mapping: {
    sku: "SKU",
    description: "Description",
    quantity: "Qty",
    unitPrice: "Unit price",
    lineTotal: "Line total",
  },
};

export const DEFAULT_WORKSPACE_STATE: WorkspaceState = {
  settings: {
    workspaceName: "Slate",
    baseCurrency: "USD",
    outlookSubjectKeywords: ["quotation", "quote request", "pricing", "rfq"],
    quoteLogoDataUrl: "",
    defaultDesign: "Slate",
    exportFields: DEFAULT_EXPORT_FIELDS,
  },
  members: [
    { id: "m1", name: "Alex Morgan", email: "alex@northstar.example", role: "Admin", status: "Active" },
    { id: "m2", name: "Samira Hasan", email: "samira@northstar.example", role: "Editor", status: "Active" },
    { id: "m3", name: "Team invite", email: "", role: "Viewer", status: "Invited" },
  ],
  opportunities: [
    { id: "o1", title: "Regional network refresh", company: "Northstar Logistics", contact: "Samira Hasan", stage: "Proposal", amount: 48600, currency: "USD", owner: "Alex Morgan", source: "manual", updatedAt: "2026-12-16T10:30:00.000Z" },
    { id: "o2", title: "Warehouse access control", company: "Al Noor Distribution", contact: "Omar Khalid", stage: "Qualified", amount: 32500, currency: "USD", owner: "Samira Hasan", source: "outlook", sourceMessageId: "demo-mail-204", updatedAt: "2026-12-15T08:00:00.000Z" },
    { id: "o3", title: "Annual support renewal", company: "Cedar Health Group", contact: "Lina Faris", stage: "Negotiation", amount: 18750, currency: "USD", owner: "Alex Morgan", source: "manual", updatedAt: "2026-12-14T14:20:00.000Z" },
    { id: "o4", title: "Branch expansion phase 2", company: "Northstar Logistics", contact: "Samira Hasan", stage: "New", amount: 22900, currency: "USD", owner: "Alex Morgan", source: "manual", updatedAt: "2026-12-12T11:15:00.000Z" },
  ],
  products: [
    { id: "p1", sku: "QB-AP-48", name: "Access point · Wi-Fi 6", category: "Networking", description: "Enterprise dual-band wireless access point", unitCost: 182, currency: "USD", source: "quickbooks", selected: true },
    { id: "p2", sku: "QB-SW-24P", name: "Managed switch · 24 port", category: "Networking", description: "24-port managed PoE+ switch", unitCost: 640, currency: "USD", source: "quickbooks", selected: true },
    { id: "p3", sku: "QB-FW-1G", name: "Secure gateway · 1 Gbps", category: "Security", description: "Unified security gateway with 1 Gbps throughput", unitCost: 895, currency: "USD", source: "quickbooks", selected: false },
    { id: "p4", sku: "QB-SVC-INST", name: "On-site installation", category: "Services", description: "Network installation and commissioning, per site", unitCost: 420, currency: "USD", source: "quickbooks", selected: true },
    { id: "p5", sku: "QB-SVC-SUP", name: "Premium support · 1 year", category: "Services", description: "24×7 support coverage with next-business-day replacement", unitCost: 260, currency: "USD", source: "quickbooks", selected: false },
    { id: "p6", sku: "LOCAL-TRAVEL", name: "Travel and logistics", category: "Services", description: "Regional delivery and travel allowance", unitCost: 75, currency: "USD", source: "write_in", selected: true },
  ],
  quotations: [
    {
      id: "q1", number: "QT-2026-018", opportunityId: "o1", title: "Northstar network refresh", customer: "Northstar Logistics", contact: "Samira Hasan", contactEmail: "samira@northstar.example", billTo: "Northstar Logistics\nAccounts Payable\nBaghdad, Iraq", shipTo: "Northstar Logistics\nWarehouse 3, Erbil\nIraq", status: "Sent", currency: "USD", fxRate: 1, taxPercent: 0, validUntil: "2027-01-17", owner: "Alex Morgan", design: "Slate", createdAt: "2026-12-12T09:00:00.000Z",
      items: [
        { id: "qi1", source: "quickbooks", productId: "p1", sku: "QB-AP-48", description: "Access point · Wi-Fi 6", quantity: 24, unitCost: 182, markupPercent: 28 },
        { id: "qi2", source: "quickbooks", productId: "p2", sku: "QB-SW-24P", description: "Managed switch · 24 port", quantity: 4, unitCost: 640, markupPercent: 24 },
        { id: "qi3", source: "write_in", sku: "SITE-SURVEY", description: "Network survey and configuration", quantity: 1, unitCost: 950, markupPercent: 35 },
      ],
      timeline: [
        { id: "a1", kind: "email", title: "Quotation sent", body: "Sent QT-2026-018 to Samira for review.", author: "Alex Morgan", occurredAt: "2026-12-16T10:30:00.000Z" },
        { id: "a2", kind: "phone", title: "Scope confirmed", body: "Confirmed 24 access points across three warehouse buildings.", author: "Samira Hasan", occurredAt: "2026-12-15T14:10:00.000Z" },
        { id: "a3", kind: "note", title: "Pricing note", body: "Include commissioning and a 12-month support option in the next revision.", author: "Alex Morgan", occurredAt: "2026-12-14T08:40:00.000Z" },
      ],
    },
    {
      id: "q2", number: "QT-2026-017", opportunityId: "o3", title: "Cedar annual support", customer: "Cedar Health Group", contact: "Lina Faris", contactEmail: "lina@cedarhealth.example", billTo: "Cedar Health Group\nFinance Department\nBaghdad, Iraq", shipTo: "Cedar Health Group\nMain clinic, Baghdad\nIraq", status: "Draft", currency: "IQD", fxRate: 1310, taxPercent: 0, validUntil: "2027-01-08", owner: "Alex Morgan", design: "Paper", createdAt: "2026-12-10T11:00:00.000Z",
      items: [
        { id: "qi4", source: "quickbooks", productId: "p5", sku: "QB-SVC-SUP", description: "Premium support · 1 year", quantity: 5, unitCost: 260, markupPercent: 32 },
        { id: "qi5", source: "write_in", sku: "CEDAR-ONBOARD", description: "Remote onboarding and service review", quantity: 1, unitCost: 400, markupPercent: 30 },
      ],
      timeline: [{ id: "a4", kind: "note", title: "Draft created", body: "Preparing renewal options for five clinic locations.", author: "Alex Morgan", occurredAt: "2026-12-10T11:00:00.000Z" }],
    },
  ],
};

export function cloneDefaultWorkspaceState(): WorkspaceState {
  return JSON.parse(JSON.stringify(DEFAULT_WORKSPACE_STATE)) as WorkspaceState;
}
