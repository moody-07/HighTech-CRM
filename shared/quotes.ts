import type { TenderPortal, TenderRecord } from "./tendering";

export type ActivityKind = "note" | "email" | "phone" | "message";
export type CurrencyCode = "USD" | "IQD" | "EUR" | "GBP";
export type ProductSource = "quickbooks" | "write_in";
export const DEFAULT_USD_TO_IQD_RATE = 1310;

export interface QuoteItem {
  id: string;
  source: ProductSource;
  productId?: string;
  sku: string;
  description: string;
  quantity: number;
  unit?: string;
  unitCost: number;
  markupPercent: number;
  /** If entered directly, this overrides the computed price in the quotation currency. */
  salePrice?: number;
  shipCostPerUnit?: number;
  lineDiscountPercent?: number;
  lineTaxPercent?: number;
  warranty?: string;
  productKind?: "auto" | "software" | "hardware";
  availability?: string;
  quantityToShip?: number;
  quantityShipped?: number;
  quantityReturned?: number;
  quantityInvoiced?: number;
  purchaseOrderShippingStatus?: "Pending" | "In transit" | "Arrived";
  providerId?: string;
  providerName?: string;
  providerContact?: string;
  providerPhone?: string;
  providerEmail?: string;
  providerUnitCost?: number;
  datasheetUrl?: string;
}

export function quantityToBeDelivered(item: QuoteItem): number {
  return Math.min(Math.max(0, Number(item.quantityToShip) || 0), Math.max(0, item.quantity - (item.quantityShipped ?? 0)));
}

export function returnShippedQuantity(item: QuoteItem, requestedQuantity: number): { item: QuoteItem; returnedQuantity: number } {
  const shipped = Math.max(0, item.quantityShipped ?? 0);
  const requested = Number.isFinite(requestedQuantity) ? Math.max(0, requestedQuantity) : 0;
  const returnedQuantity = Math.min(shipped, requested);
  if (returnedQuantity === 0) return { item, returnedQuantity: 0 };
  return {
    item: {
      ...item,
      quantityShipped: shipped - returnedQuantity,
      quantityReturned: (item.quantityReturned ?? 0) + returnedQuantity,
    },
    returnedQuantity,
  };
}

export interface CustomerRecord {
  id: string;
  sharePointId?: string;
  name: string;
  billTo: string;
  shipTo: string;
  note?: string;
  contacts: Array<{ id?: string; name: string; email?: string; phone?: string; position?: string }>;
  source: "sharepoint" | "sample" | "manual";
}

export interface VendorRecord {
  id: string;
  name: string;
  contact: string;
  email: string;
}

export interface QuoteActivity {
  id: string;
  kind: ActivityKind;
  title: string;
  body: string;
  url?: string;
  author: string;
  occurredAt: string;
}

export interface FileAttachment {
  id: string;
  name: string;
  contentType: string;
  size: number;
  storageKey: string;
  uploadedAt: string;
  uploadedBy: string;
}

export interface Opportunity {
  id: string;
  title: string;
  company: string;
  customerId?: string;
  contact: string;
  contactEmail?: string;
  stage: "New" | "Qualified" | "Proposal" | "Negotiation" | "Won" | "Lost";
  amount: number;
  currency: CurrencyCode;
  owner: string;
  source: "manual" | "outlook";
  sourceMessageId?: string;
  attachments?: FileAttachment[];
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
  showItemWarranty?: boolean;
  id: string;
  number: string;
  clientReference?: string;
  quickbooksQuoteNumber?: string;
  opportunityId: string;
  title: string;
  customer: string;
  contact: string;
  contactEmail: string;
  contactPhone?: string;
  paymentTerms?: string;
  quotationNote?: string;
  showQuotationNote?: boolean;
  deliveryNote?: string;
  showDeliveryNote?: boolean;
  shipmentStatus?: string;
  showShipmentStatus?: boolean;
  showAuthorization?: boolean;
  showSignature?: boolean;
  datasheetUrl?: string;
  billTo: string;
  shipTo: string;
  status: "Draft" | "Sent" | "Accepted" | "Expired";
  currency: CurrencyCode;
  fxRate: number;
  usdToIqdRate: number;
  taxPercent: number;
  validUntil: string;
  creator?: string;
  owner: string;
  design: "Slate" | "Paper" | "Bold";
  items: QuoteItem[];
  timeline: QuoteActivity[];
  attachments?: FileAttachment[];
  createdAt: string;
}

export interface QuoteNumberingSettings {
  prefix: string;
  year: string;
  nextSequence: number;
  padding: number;
}

export function normalizeClientReference(value: string | undefined): string {
  return (value ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

export function findClientReferenceConflict<T extends Pick<Quotation, "id" | "number" | "clientReference">>(quotations: T[], value: string, exceptQuoteId?: string): T | undefined {
  const normalized = normalizeClientReference(value);
  if (!normalized) return undefined;
  return quotations.find(quote => quote.id !== exceptQuoteId && normalizeClientReference(quote.clientReference) === normalized);
}

export function findDuplicateClientReference<T extends Pick<Quotation, "id" | "number" | "clientReference">>(quotations: T[]): { first: T; duplicate: T; normalizedReference: string } | undefined {
  const seen = new Map<string, T>();
  for (const quote of quotations) {
    const normalizedReference = normalizeClientReference(quote.clientReference);
    if (!normalizedReference) continue;
    const first = seen.get(normalizedReference);
    if (first) return { first, duplicate: quote, normalizedReference };
    seen.set(normalizedReference, quote);
  }
  return undefined;
}

export function buildQuotationNumber(settings: QuoteNumberingSettings, sequence = settings.nextSequence): string {
  const prefix = settings.prefix.trim().replace(/\s+/g, "-").replace(/[^a-zA-Z0-9-]/g, "").replace(/-+/g, "-") || "HTG-QTN";
  const year = settings.year.replace(/\D/g, "").slice(0, 4) || String(new Date().getFullYear());
  const padding = Math.max(1, Math.min(8, Math.floor(settings.padding) || 3));
  return `${prefix}-${year}-${Math.max(1, Math.floor(sequence) || 1).toString().padStart(padding, "0")}`;
}

export function nextAvailableQuotationNumber(quotations: Pick<Quotation, "number">[], settings: QuoteNumberingSettings): { number: string; sequence: number } {
  let sequence = Math.max(1, Math.floor(settings.nextSequence) || 1);
  const existing = new Set(quotations.map(quote => quote.number.trim().toLocaleLowerCase()));
  while (existing.has(buildQuotationNumber(settings, sequence).toLocaleLowerCase())) sequence += 1;
  return { number: buildQuotationNumber(settings, sequence), sequence };
}

export type QuoteTotalRow = "costSubtotal" | "markupAmount" | "subtotal" | "shipping" | "discount" | "tax" | "grandTotal";
export type QuoteInfoRow = "quoteNumber" | "quoteDate" | "validUntil" | "preparedBy" | "clientReference" | "quickbooksQuoteNumber" | "currency" | "exchangeRate";
export interface QuoteTermRow { id: string; label: string; text: string; binding?: string }

export function areQuotationAddressesSame(billTo: string, shipTo: string): boolean {
  const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
  return normalize(billTo) === normalize(shipTo);
}

export type QuoteLayoutElement = {
  id: string;
  kind: "text" | "field" | "table" | "image" | "shape";
  zone: "header" | "body" | "footer";
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  binding: string;
  fontFamily: string;
  fontSize: number;
  color: string;
  background: string;
  bold: boolean;
  align: "left" | "center" | "right";
  imageDataUrl?: string;
  imageUrl?: string;
  tableType?: "items" | "totals" | "quoteInfo" | "terms";
  columns?: string[];
  columnWidths?: number[];
  columnBindings?: string[];
  verticalAlign?: "top" | "middle" | "bottom";
  tableHorizontalAlign?: "left" | "center" | "right";
  tableVerticalAlign?: "top" | "middle" | "bottom";
  tableHeaderBackground?: string;
  tableHeaderColor?: string;
  tableRowBackground?: string;
  tableAlternateRowColor?: string;
  tableBorderColor?: string;
  tableBorderWidth?: number;
  tableShowOuterBorder?: boolean;
  tableAutoRowHeight?: boolean;
  dateFormat?: 'short' | 'iso' | 'day-first' | 'long' | 'month-first';
  textStyles?: { text: string; color?: string; bold?: boolean }[];
  tableShowRowBorders?: boolean;
  tableShowColumnBorders?: boolean;
  totalRows?: QuoteTotalRow[];
  totalLabels?: Partial<Record<QuoteTotalRow, string>>;
  quoteInfoRows?: QuoteInfoRow[];
  quoteInfoLabels?: Partial<Record<QuoteInfoRow, string>>;
  termsRows?: QuoteTermRow[];
  tableTotalsBackground?: string;
  tableTotalsTextColor?: string;
  shapeType?: "rectangle" | "line";
  pageNumber?: number;
  conditional?: "tax" | "discount" | "commercial" | "technical";
  technicalOnly?: boolean;
  groupId?: string;
};

export function groupQuoteLayoutElements(elements: QuoteLayoutElement[], ids: string[], groupId: string): QuoteLayoutElement[] {
  const selected = new Set(ids);
  return elements.map(element => selected.has(element.id) ? { ...element, groupId } : element);
}

export function ungroupQuoteLayoutElements(elements: QuoteLayoutElement[], ids: string[]): QuoteLayoutElement[] {
  const groupIds = new Set(elements.filter(element => ids.includes(element.id) && element.groupId).map(element => element.groupId));
  return elements.map(element => element.groupId && groupIds.has(element.groupId) ? { ...element, groupId: undefined } : element);
}

export function moveQuoteLayoutElements(elements: QuoteLayoutElement[], ids: string[], deltaX: number, deltaY: number): QuoteLayoutElement[] {
  const selected = new Set(ids);
  const groupIds = new Set(elements.filter(element => selected.has(element.id) && element.groupId).map(element => element.groupId));
  const moving = elements.filter(element => selected.has(element.id) || (element.groupId && groupIds.has(element.groupId)));
  if (moving.length === 0) return elements;
  const dx = Math.max(-Math.min(...moving.map(element => element.x)), Math.min(100 - Math.max(...moving.map(element => element.x + element.width)), deltaX));
  const dy = Math.max(-Math.min(...moving.map(element => element.y)), Math.min(100 - Math.max(...moving.map(element => element.y + element.height)), deltaY));
  const movingIds = new Set(moving.map(element => element.id));
  return elements.map(element => movingIds.has(element.id) ? { ...element, x: element.x + dx, y: element.y + dy } : element);
}

export function reorderQuoteLayoutColumns(element: QuoteLayoutElement, fromIndex: number, toIndex: number): QuoteLayoutElement {
  const columns = element.columns ?? [];
  if (element.kind !== "table" || fromIndex < 0 || toIndex < 0 || fromIndex >= columns.length || toIndex >= columns.length || fromIndex === toIndex) return element;
  const move = <T,>(values: T[] | undefined): T[] | undefined => {
    if (!values || values.length !== columns.length) return values;
    const result = [...values];
    const [value] = result.splice(fromIndex, 1);
    result.splice(toIndex, 0, value);
    return result;
  };
  return { ...element, columns: move(columns), columnBindings: move(element.columnBindings), columnWidths: move(element.columnWidths) };
}

export interface ExportFieldOptions {
  showQuoteNumber: boolean;
  showTitle: boolean;
  showCustomer: boolean;
  showContact: boolean;
  showContactEmail: boolean;
  showContactPhone: boolean;
  showOwner: boolean;
  showStatus: boolean;
  showValidUntil: boolean;
  showCurrency: boolean;
  showBillTo: boolean;
  showShipTo: boolean;
  showSku: boolean;
  showDescription: boolean;
  showQuantity: boolean;
  showUnitCost: boolean;
  showMarkup: boolean;
  showDiscount: boolean;
  showUnitPrice: boolean;
  showLineTotal: boolean;
  showShippingCost: boolean;
  showTax: boolean;
  showWarranty: boolean;
  showAvailability: boolean;
  showSupplier: boolean;
  showQuantityToShip: boolean;
  showQuantityShipped: boolean;
  showQuantityInvoiced: boolean;
  showFxRate: boolean;
  showCostSubtotal: boolean;
  showMarkupAmount: boolean;
  showSubtotal: boolean;
  showTaxTotal: boolean;
  showGrandTotal: boolean;
  mapping: {
    sku: string;
    description: string;
    quantity: string;
    unitCost: string;
    markup: string;
    discount: string;
    shippingCost: string;
    taxPercent: string;
    taxAmount: string;
    warranty: string;
    availability: string;
    supplier: string;
    quantityToShip: string;
    quantityShipped: string;
    quantityInvoiced: string;
    unitPrice: string;
    lineTotal: string;
  };
}

export interface WorkspaceState {
  tenderPortals: TenderPortal[];
  tenders: TenderRecord[];
  settings: {
    workspaceName: string;
    baseCurrency: CurrencyCode;
    tenderCheckStarted?: number;
    outlookSubjectKeywords: string[];
    quoteLogoDataUrl: string;
    quoteBannerDataUrl: string;
    quoteAccentColor: string;
    quoteFontFamily: string;
    quoteFontSize: number;
    quotePdfOrientation: "auto" | "portrait" | "landscape";
    quoteDocumentHeading: string;
    quoteTechnicalHeading: string;
    quoteFooterText: string;
    showPaymentDetails: boolean;
    documentSupplierName: string;
    documentContactName: string;
    documentContactPhone: string;
    documentContactEmail: string;
    deliveryDocumentHeading: string;
    deliveryPdfOrientation: "auto" | "portrait" | "landscape";
    deliveryHeaderHeight: number;
    deliveryFooterHeight: number;
    quoteAuthorizedPersonLabel: string;
    quoteSignatureLabel: string;
    quoteHeaderHeight: number;
    quoteFooterHeight: number;
    powerBiEmbedUrl: string;
    quoteLayout: QuoteLayoutElement[];
    classicQuotation?: boolean;
    brandedQuoteLayout?: QuoteLayoutElement[];
    brandedHeaderHeight?: number;
    brandedFooterHeight?: number;
    supplierAddress?: string;
    supplierRegistration?: string;
    deliveryLayout: QuoteLayoutElement[];
    brandedDeliveryLayout?: QuoteLayoutElement[];
    brandedDeliveryHeader?: number;
    brandedDeliveryFooter?: number;
    quoteNumbering: QuoteNumberingSettings;
    defaultDesign: "Slate" | "Paper" | "Bold";
    exportFields: ExportFieldOptions;
  };
  members: Array<{ id: string; name: string; fullName?: string; phoneNumber?: string; email: string; role: "Admin" | "Editor" | "Viewer"; status: "Active" | "Invited" }>;
  opportunities: Opportunity[];
  products: Product[];
  quotations: Quotation[];
  manualContacts?: Array<{ id: string; company: string; name: string; email: string; phone: string; position: string }>;
  customers: CustomerRecord[];
  vendors: VendorRecord[];
}

export const DEFAULT_EXPORT_FIELDS: ExportFieldOptions = {
  showQuoteNumber: true,
  showTitle: true,
  showCustomer: true,
  showContact: true,
  showContactEmail: true,
  showContactPhone: false,
  showOwner: false,
  showStatus: false,
  showValidUntil: true,
  showCurrency: true,
  showBillTo: true,
  showShipTo: true,
  showSku: true,
  showDescription: true,
  showQuantity: true,
  showUnitCost: false,
  showMarkup: false,
  showDiscount: false,
  showUnitPrice: true,
  showLineTotal: true,
  showShippingCost: false,
  showTax: true,
  showWarranty: true,
  showAvailability: true,
  showSupplier: false,
  showQuantityToShip: false,
  showQuantityShipped: false,
  showQuantityInvoiced: false,
  showFxRate: true,
  showCostSubtotal: true,
  showMarkupAmount: true,
  showSubtotal: true,
  showTaxTotal: true,
  showGrandTotal: true,
  mapping: {
    sku: "SKU",
    description: "Description",
    quantity: "Qty",
    unitCost: "Cost",
    markup: "Profit Margin %",
    discount: "Discount %",
    shippingCost: "Shipping cost",
    taxPercent: "Tax %",
    taxAmount: "Tax amount",
    warranty: "Warranty",
    availability: "Availability",
    supplier: "Supplier information",
    quantityToShip: "Qty to ship",
    quantityShipped: "Qty shipped",
    quantityInvoiced: "Qty invoiced",
    unitPrice: "Unit price",
    lineTotal: "Line total",
  },
};

const templateText = (id: string, text: string, x: number, y: number, width: number, height: number, options: Partial<QuoteLayoutElement> = {}): QuoteLayoutElement => ({
  id, kind: "text", zone: "body", x, y, width, height, text, binding: "", fontFamily: "Manrope", fontSize: 8.5, color: "#30343b", background: "transparent", bold: false, align: "left", ...options,
});
const templateField = (id: string, binding: string, x: number, y: number, width: number, height: number, options: Partial<QuoteLayoutElement> = {}): QuoteLayoutElement => ({
  ...templateText(id, binding, x, y, width, height, options), kind: "field", binding,
});

export const HIGH_TECH_GROUP_QUOTE_LAYOUT: QuoteLayoutElement[] = [
  { id: "htg-brand-strip", kind: "image", zone: "header", x: 0, y: 0, width: 100, height: 1.45, text: "High Tech Group brand strip", binding: "", fontFamily: "Manrope", fontSize: 8, color: "#183561", background: "transparent", bold: false, align: "left", imageUrl: "/brand/high-tech-header-strip.png" },
  { id: "htg-logo", kind: "image", zone: "header", x: 9.5, y: 5, width: 22, height: 5.1, text: "High Tech Group logo", binding: "", fontFamily: "Manrope", fontSize: 8, color: "#183561", background: "transparent", bold: false, align: "left", imageUrl: "/brand/high-tech-group-logo.png" },
  templateText("htg-header-quotation", "QUOTATION", 73, 6.6, 19, 2.3, { zone: "header", fontSize: 8, color: "#183561", align: "right", bold: true }),
  { ...templateText("htg-header-rule", "", 9.5, 12.35, 82, 0, { zone: "header", color: "#c9cacc" }), kind: "shape", shapeType: "line" },
  templateField("htg-title", "Document Heading", 9.5, 14.1, 72, 5.2, { fontFamily: "Manrope SemiBold", fontSize: 22, color: "#183561", bold: true }),
  templateText("htg-subject-label", "Subject:", 9.5, 19.6, 9, 2.5, { fontSize: 8.5, color: "#6b6e73" }),
  templateField("htg-subject", "Quote Title", 18, 19.6, 73, 2.5, { fontSize: 8.5, color: "#0f4ba3" }),
  { ...templateText("htg-details-panel", "", 51, 22, 41.5, 15.5, { background: "#f2f2f2" }), kind: "shape", shapeType: "rectangle" },
  templateText("htg-prepared-for", "PREPARED FOR", 9.5, 22.7, 38, 2.3, { fontSize: 8, color: "#183561", bold: true }),
  templateField("htg-customer", "Customer Name", 9.5, 25.2, 38, 3, { fontFamily: "Manrope SemiBold", fontSize: 11, color: "#0f4ba3" }),
  templateField("htg-bill-to", "Bill To", 9.5, 28.3, 18.5, 5.5, { fontSize: 8.5, color: "#0f4ba3" }),
  templateField("htg-ship-to", "Ship To", 29.3, 28.3, 18.5, 5.5, { fontSize: 8.5, color: "#0f4ba3" }),
  templateField("htg-contact", "Contact", 9.5, 34, 38, 2.3, { fontSize: 8.5, color: "#0f4ba3" }),
  templateField("htg-contact-phone", "Contact Phone", 9.5, 36.2, 38, 2.1, { fontSize: 8.5, color: "#0f4ba3" }),
  templateField("htg-contact-email", "Contact Email", 9.5, 38, 38, 2.1, { fontSize: 8.5, color: "#0f4ba3" }),
  templateText("htg-details-heading", "QUOTATION DETAILS", 52.2, 23, 38, 2.3, { fontSize: 7.8, color: "#183561", bold: true }),
  { id: "htg-quote-info", kind: "table", tableType: "quoteInfo", zone: "body", x: 53.5, y: 25.7, width: 37, height: 12, text: "Quotation details", binding: "", fontFamily: "Manrope", fontSize: 7.5, color: "#0f4ba3", background: "#ffffff", bold: false, align: "left", columns: ["Field", "Value"], columnWidths: [42, 58], columnBindings: ["label", "value"], quoteInfoRows: ["quoteNumber", "quoteDate", "validUntil", "preparedBy"], tableTotalsBackground: "#f2f2f2", tableTotalsTextColor: "#0f4ba3", tableBorderColor: "#c9cacc" },
  { id: "htg-products", kind: "table", tableType: "items", zone: "body", x: 9.5, y: 41, width: 82, height: 38, text: "Quotation items", binding: "", fontFamily: "Manrope", fontSize: 8, color: "#30343b", background: "#f2f2f2", bold: false, align: "left", columns: ["No.", "Description", "Part No.", "Quantity", "Unit", "Availability", "Warranty", "Unit Price", "Amount"], columnWidths: [5, 28, 8, 6, 5, 12, 10, 13, 13], columnBindings: ["number", "description", "partNo", "quantity", "unit", "availability", "warranty", "unitPrice", "amount"], tableHeaderBackground: "#183561", tableHeaderColor: "#ffffff", tableRowBackground: "#ffffff", tableAlternateRowColor: "#f2f2f2", tableBorderColor: "#c9cacc" },
  { id: "htg-totals", kind: "table", tableType: "totals", zone: "body", x: 54, y: 80, width: 37.5, height: 10, text: "Quotation totals", binding: "", fontFamily: "Manrope", fontSize: 8, color: "#6b6e73", background: "#ffffff", bold: false, align: "left", columns: ["Label", "Amount"], columnWidths: [70, 30], columnBindings: ["label", "value"], totalRows: ["subtotal", "shipping", "discount", "tax", "grandTotal"], tableTotalsBackground: "#ffffff", tableTotalsTextColor: "#6b6e73", tableHeaderBackground: "#183561", tableHeaderColor: "#ffffff", tableBorderColor: "#c9cacc" },
  templateText("htg-terms-heading", "TERMS & CONDITIONS", 9.5, 15, 80, 2.5, { fontSize: 8, color: "#183561", bold: true, pageNumber: 2 }),
  { id: "htg-terms-table", kind: "table", tableType: "terms", zone: "body", x: 9.5, y: 18.2, width: 82, height: 27, text: "Terms & Conditions", binding: "", fontFamily: "Manrope", fontSize: 8.2, color: "#30343b", background: "#ffffff", bold: false, align: "left", columns: ["No.", "Terms & Conditions"], columnWidths: [10, 90], columnBindings: ["label", "text"], termsRows: [
    { id: "validity", label: "1", text: "Validity: This quotation is valid through the expiry date shown on page one." },
    { id: "prices", label: "2", text: "Prices: Prices are stated in the currency shown and exclude taxes unless listed." },
    { id: "payment", label: "3", text: "Payment:", binding: "Payment Terms" },
    { id: "delivery", label: "4", text: "Delivery: Delivery timing for each item follows the availability stated in the table." },
    { id: "warranty", label: "5", text: "Warranty: Each item carries the warranty period stated in the table." },
    { id: "scope", label: "6", text: "Scope: Supply and services are limited to the items and scope described above." },
    { id: "changes", label: "7", text: "Changes: Changes to quantities, specifications, or scope may require a revised quotation." },
  ], tableHeaderBackground: "#183561", tableHeaderColor: "#ffffff", tableRowBackground: "#ffffff", tableAlternateRowColor: "#f2f2f2", tableBorderColor: "#c9cacc", tableShowOuterBorder: true, tableShowRowBorders: true, tableShowColumnBorders: true, pageNumber: 2 },
  { ...templateText("htg-payment-panel", "Commercial payment panel", 9.5, 47, 82, 7, { background: "#f2f2f2", conditional: "commercial", pageNumber: 2 }), kind: "shape", shapeType: "rectangle" },
  { ...templateText("htg-payment-accent", "Commercial payment accent", 9.5, 47, 0.45, 7, { background: "#71f05f", conditional: "commercial", pageNumber: 2 }), kind: "shape", shapeType: "rectangle" },
  templateText("htg-payment-heading", "PAYMENT DETAILS", 11.5, 48, 75, 2, { fontSize: 8, color: "#183561", bold: true, conditional: "commercial", pageNumber: 2 }),
  templateText("htg-payment-note", "Payment information can be provided with the purchase order.", 11.5, 50.4, 76, 2, { fontSize: 8.5, color: "#6b6e73", conditional: "commercial", pageNumber: 2 }),
  templateText("htg-thank-you", "Thank you for choosing High Tech Group.   More Advanced. More Possibilities.", 9.5, 62, 82, 3, { fontSize: 8.5, color: "#6b6e73", pageNumber: 2 }),
  templateText("htg-authorized-label", "AUTHORIZED PERSON", 9.5, 72, 38, 2.5, { fontSize: 8, color: "#183561", bold: true, pageNumber: 2 }),
  templateField("htg-authorized-placeholder", "Authorized Person", 9.5, 76, 38, 5, { fontSize: 8.5, color: "#183561", pageNumber: 2 }),
  templateText("htg-signature-label", "SIGNATURE", 53, 72, 38, 2.5, { fontSize: 8, color: "#183561", bold: true, pageNumber: 2 }),
  templateField("htg-signature-placeholder", "Signature", 53, 76, 38, 5, { fontSize: 8.5, color: "#183561", pageNumber: 2 }),
  { ...templateText("htg-footer-rule", "", 9.5, 92.5, 82, 0, { zone: "footer", color: "#c9cacc" }), kind: "shape", shapeType: "line" },
  templateText("htg-confidential", "Confidential", 9.5, 96.2, 30, 1.9, { zone: "footer", fontSize: 7, color: "#6b6e73" }),
  templateField("htg-page-number", "Page Number", 78, 96.2, 13.5, 1.9, { zone: "footer", fontSize: 7, color: "#183561", align: "right" }),
  templateField("htg-company-contact", "Supplier Contact Information", 9.5, 98, 82, 1.4, { zone: "footer", fontSize: 6.5, color: "#85898e" }),
];

export const HIGH_TECH_GROUP_DELIVERY_LAYOUT: QuoteLayoutElement[] = [
  { id: "delivery-brand-strip", kind: "image", zone: "header", x: 0, y: 0, width: 100, height: 1.45, text: "High Tech Group brand strip", binding: "", fontFamily: "Manrope", fontSize: 8, color: "#183561", background: "transparent", bold: false, align: "left", imageUrl: "/brand/high-tech-header-strip.png" },
  { id: "delivery-logo", kind: "image", zone: "header", x: 9.5, y: 5, width: 22, height: 5.1, text: "High Tech Group logo", binding: "", fontFamily: "Manrope", fontSize: 8, color: "#183561", background: "transparent", bold: false, align: "left", imageUrl: "/brand/high-tech-group-logo.png" },
  templateText("delivery-header-label", "DELIVERY NOTE", 70, 6.6, 22, 2.3, { zone: "header", fontSize: 8, color: "#183561", align: "right", bold: true }),
  { ...templateText("delivery-header-rule", "", 9.5, 12.35, 82, 0, { zone: "header", color: "#c9cacc" }), kind: "shape", shapeType: "line" },
  templateField("delivery-heading", "Document Heading", 9.5, 14.1, 82, 5.2, { fontFamily: "Manrope SemiBold", fontSize: 20, color: "#183561", bold: true }),
  templateField("delivery-quote-number", "Quote Number", 9.5, 21.5, 35, 3, { fontSize: 9, color: "#0f4ba3" }),
  templateField("delivery-date", "Delivery Date", 58, 21.5, 33, 3, { fontSize: 9, color: "#0f4ba3", align: "right" }),
  templateText("delivery-supplier-heading", "SUPPLIER / REQUESTED BY", 9.5, 28, 38, 2.3, { fontSize: 8, color: "#183561", bold: true }),
  templateField("delivery-supplier-name", "Supplier Name", 9.5, 31, 38, 3, { fontSize: 10, color: "#0f4ba3", bold: true }),
  templateField("delivery-contact-name", "Supplier Contact Name", 9.5, 34.2, 38, 2.5, { fontSize: 8.5, color: "#30343b" }),
  templateField("delivery-contact-phone", "Supplier Contact Phone", 9.5, 36.6, 38, 2.5, { fontSize: 8.5, color: "#30343b" }),
  templateField("delivery-contact-email", "Supplier Contact Email", 9.5, 39, 38, 2.5, { fontSize: 8.5, color: "#30343b" }),
  templateText("delivery-customer-heading", "CUSTOMER / SHIP TO", 52, 28, 40, 2.3, { fontSize: 8, color: "#183561", bold: true }),
  templateField("delivery-customer", "Customer Name", 52, 31, 40, 3, { fontSize: 10, color: "#0f4ba3", bold: true }),
  templateField("delivery-address", "Ship To", 52, 34.2, 40, 8, { fontSize: 8.5, color: "#30343b" }),
  templateField("delivery-customer-contact", "Contact", 52, 42.4, 40, 2.5, { fontSize: 8.5, color: "#30343b" }),
  { id: "delivery-items", kind: "table", tableType: "items", zone: "body", x: 9.5, y: 48, width: 82, height: 38, text: "Delivery items", binding: "", fontFamily: "Manrope", fontSize: 8.5, color: "#30343b", background: "#f2f2f2", bold: false, align: "left", columns: ["Description", "Qty to be shipped"], columnWidths: [78, 22], columnBindings: ["description", "quantityToShip"], tableHeaderBackground: "#183561", tableHeaderColor: "#ffffff", tableRowBackground: "#ffffff", tableAlternateRowColor: "#f2f2f2", tableBorderColor: "#c9cacc", tableShowOuterBorder: true, tableShowRowBorders: true, tableShowColumnBorders: true },
  { ...templateText("delivery-footer-rule", "", 9.5, 92.5, 82, 0, { zone: "footer", color: "#c9cacc" }), kind: "shape", shapeType: "line" },
  templateField("delivery-footer-contact", "Supplier Contact Information", 9.5, 96.2, 70, 2, { zone: "footer", fontSize: 7, color: "#6b6e73" }),
  templateField("delivery-footer-page", "Page Number", 78, 96.2, 13.5, 2, { zone: "footer", fontSize: 7, color: "#183561", align: "right" }),
];

export const HIGH_TECH_DEFAULT_MEMBERS: WorkspaceState["members"] = [
  { id: "m-zhilan", name: "Zhilan Mohammed", fullName: "Zhilan Mohammed", phoneNumber: "", email: "z.mohammed@hightech.iq", role: "Admin", status: "Active" },
  { id: "m-saad", name: "S. Saad", fullName: "S. Saad", phoneNumber: "", email: "s.saad@hightech.iq", role: "Editor", status: "Active" },
  { id: "m-nigah", name: "Nigah", fullName: "Nigah", phoneNumber: "", email: "nigah@hightech.iq", role: "Editor", status: "Active" },
  { id: "m-sales", name: "High Tech Sales", fullName: "High Tech Sales", phoneNumber: "", email: "sales@hightech.iq", role: "Editor", status: "Active" },
];

export const DEFAULT_WORKSPACE_STATE: WorkspaceState = {
  settings: {
    workspaceName: "High Tech Group",
    baseCurrency: "USD",
    outlookSubjectKeywords: ["quotation", "quote request", "pricing", "rfq"],
    quoteLogoDataUrl: "",
    quoteBannerDataUrl: "",
    quoteAccentColor: "#183561",
    quoteFontFamily: "Manrope",
    quoteFontSize: 8.5,
    quotePdfOrientation: "auto",
    quoteDocumentHeading: "CUSTOMER QUOTATION",
    quoteTechnicalHeading: "TECHNICAL QUOTATION",
    quoteFooterText: "Thank you for your business.",
    showPaymentDetails: true,
    documentSupplierName: "High Tech Group",
    documentContactName: "",
    documentContactPhone: "",
    documentContactEmail: "sales@hightech.iq",
    deliveryDocumentHeading: "DELIVERY / TRANSPORT REQUEST",
    deliveryPdfOrientation: "auto",
    deliveryHeaderHeight: 15,
    deliveryFooterHeight: 10,
    quoteAuthorizedPersonLabel: "Authorized person",
    quoteSignatureLabel: "Signature",
    quoteHeaderHeight: 15,
    quoteFooterHeight: 10,
    powerBiEmbedUrl: "",
    quoteLayout: HIGH_TECH_GROUP_QUOTE_LAYOUT,
    deliveryLayout: HIGH_TECH_GROUP_DELIVERY_LAYOUT,
    quoteNumbering: { prefix: "HTG-QTN", year: "2026", nextSequence: 1, padding: 3 },
    defaultDesign: "Slate",
    exportFields: DEFAULT_EXPORT_FIELDS,
  },
  members: HIGH_TECH_DEFAULT_MEMBERS,
  opportunities: [],
  products: [],
  quotations: [],
  customers: [],
  vendors: [],
  tenderPortals: [],
  tenders: [],
};

export function cloneDefaultWorkspaceState(): WorkspaceState {
  return JSON.parse(JSON.stringify(DEFAULT_WORKSPACE_STATE)) as WorkspaceState;
}

export function normalizeWorkspaceState(state: Partial<WorkspaceState>): WorkspaceState {
  const defaults = cloneDefaultWorkspaceState();
  const settings = { ...(state.settings ?? defaults.settings) } as WorkspaceState["settings"] & { quoteIqdExchangeRate?: number };
  const legacyUsdToIqdRate = Number(settings.quoteIqdExchangeRate);
  delete settings.quoteIqdExchangeRate;
  const migratedUsdToIqdRate = Number.isFinite(legacyUsdToIqdRate) && legacyUsdToIqdRate > 0 ? legacyUsdToIqdRate : DEFAULT_USD_TO_IQD_RATE;
  const exportFields = settings.exportFields ?? defaults.settings.exportFields;
  const defaultTermsTable = HIGH_TECH_GROUP_QUOTE_LAYOUT.find(element => element.id === "htg-terms-table")!;
  const legacyTermIds = new Set(["htg-term-validity", "htg-term-prices", "htg-term-payment-label", "htg-term-payment", "htg-term-delivery", "htg-term-warranty", "htg-term-scope", "htg-term-changes"]);
  const isLegacyTermElement = (element: QuoteLayoutElement) =>
    element.id !== "htg-terms-heading" &&
    element.id !== "htg-terms-table" &&
    (legacyTermIds.has(element.id) || /^htg-term-/.test(element.id));
  const authSigIds = new Set(["htg-authorized-label", "htg-authorized-placeholder", "htg-signature-label", "htg-signature-placeholder"]);
  const savedLayout = settings.quoteLayout ?? defaults.settings.quoteLayout;
  const hasHighTechTable = savedLayout.some(element => element.id === "htg-products" && element.kind === "table");
  const hasTotalsTable = savedLayout.some(element => element.kind === "table" && element.tableType === "totals");
  const hasQuoteInfoTable = savedLayout.some(element => element.kind === "table" && element.tableType === "quoteInfo");
  const hasTermsTable = savedLayout.some(element => element.kind === "table" && element.tableType === "terms");
  const hasLegacyTerms = !hasTermsTable && savedLayout.some(isLegacyTermElement);
  const legacyQuoteInfo = !hasQuoteInfoTable && savedLayout.some(element => element.id === "htg-label-number");
  const legacyQuoteInfoIds = new Set(["htg-label-number", "htg-value-number", "htg-label-date", "htg-value-date", "htg-label-valid", "htg-value-valid", "htg-label-sales", "htg-value-sales"]);
  const savedItemTable = savedLayout.find(element => element.id === "htg-products" && element.kind === "table");
  const legacyHighTechTable = hasHighTechTable && savedItemTable?.kind === "table" && savedItemTable.tableType !== "items";
  const legacyTotalRows = savedItemTable?.kind === "table" ? savedItemTable.totalRows ?? (legacyHighTechTable ? ["subtotal", "discount", "tax", "grandTotal"] as QuoteTotalRow[] : undefined) : undefined;
  const detachedHighTechTotals = new Set(["htg-total-page1-rule", "htg-subtotal-label", "htg-subtotal", "htg-discount-label", "htg-discount", "htg-tax-label-page2", "htg-tax-page2", "htg-grand-total-box", "htg-grand-total-label", "htg-grand-total"]);
  const normalizeTableElement = (element: QuoteLayoutElement): QuoteLayoutElement => {
    if (element.kind !== "table") return element;
    const tableType = element.tableType ?? "items";
    if (tableType === "totals") return { ...element, tableType, columns: element.columns ?? ["Label", "Amount"], columnWidths: element.columnWidths ?? [70, 30], columnBindings: element.columnBindings?.length === (element.columns?.length || 2) ? element.columnBindings : ["label", "value"], totalRows: element.totalRows ?? legacyTotalRows ?? ["subtotal", "discount", "tax", "grandTotal"], tableTotalsBackground: element.tableTotalsBackground ?? "#ffffff", tableTotalsTextColor: element.tableTotalsTextColor ?? "#6b6e73" };
    if (tableType === "quoteInfo") return { ...element, tableType, columns: element.columns ?? ["Field", "Value"], columnWidths: element.columnWidths ?? [42, 58], columnBindings: element.columnBindings?.length === (element.columns?.length || 2) ? element.columnBindings : ["label", "value"], quoteInfoRows: element.quoteInfoRows ?? ["quoteNumber", "quoteDate", "validUntil", "preparedBy"], tableTotalsBackground: element.tableTotalsBackground ?? "#f2f2f2", tableTotalsTextColor: element.tableTotalsTextColor ?? element.color };
    if (tableType === "terms") return { ...element, tableType, columns: element.columns ?? ["No.", "Terms & Conditions"], columnWidths: element.columnWidths ?? [10, 90], columnBindings: element.columnBindings?.length === (element.columns?.length || 2) ? element.columnBindings : ["label", "text"], termsRows: element.termsRows ?? defaultTermsTable.termsRows, tableHeaderBackground: element.tableHeaderBackground ?? "#183561", tableHeaderColor: element.tableHeaderColor ?? "#ffffff", tableRowBackground: element.tableRowBackground ?? "#ffffff", tableAlternateRowColor: element.tableAlternateRowColor ?? "#f2f2f2", tableBorderColor: element.tableBorderColor ?? "#c9cacc" };
    const inferred = (element.columns ?? []).map(column => {
      const key = column.trim().toLowerCase();
      return ({ "no.": "number", "no": "number", "#": "number", "description": "description", "part no.": "partNo", "part no": "partNo", "sku": "partNo", "quantity": "quantity", "qty": "quantity", "unit": "unit", "availability": "availability", "warranty": "warranty", "unit price": "unitPrice", "amount": "amount", "line total": "amount", "discount": "discount", "tax": "tax", "supplier": "supplier", "datasheet": "datasheet", "unit cost": "unitCost", "markup": "markup", "shipping cost": "shippingCost", "qty to ship": "quantityToShip", "qty to be shipped": "quantityToShip", "qty shipped": "quantityShipped", "qty invoiced": "quantityInvoiced" } as Record<string, string>)[key] ?? "description";
    });
    const bindings = element.columnBindings?.length === inferred.length ? element.columnBindings : inferred;
    const keep = bindings.map((key, i) => key !== "shippingCost" && inferred[i] !== "shippingCost");
    if (!keep.includes(false)) return { ...element, tableType: "items", columnBindings: bindings, totalRows: undefined };
    const widths = element.columnWidths?.filter((_, i) => keep[i]);
    const sum = widths?.reduce((total, width) => total + width, 0) ?? 0;
    return { ...element, tableType: "items", totalRows: undefined,
      columns: keep.some(Boolean) ? element.columns?.filter((_, i) => keep[i]) : ["Description"],
      columnBindings: keep.some(Boolean) ? bindings.filter((_, i) => keep[i]) : ["description"],
      columnWidths: sum > 0 ? widths?.map(width => width * 100 / sum) : undefined,
    };
  };
  const quoteLayout = savedLayout
    .filter(element => !(hasHighTechTable && detachedHighTechTotals.has(element.id)) && !(legacyQuoteInfo && legacyQuoteInfoIds.has(element.id)) && !(hasLegacyTerms && isLegacyTermElement(element)))
    .map(element => {
      if (legacyQuoteInfo && element.id === "htg-bill-to" && element.kind === "field") return { ...element, binding: "Bill To", text: "Bill To", width: 18.5, height: 5.5 };
      if (authSigIds.has(element.id) && (element.technicalOnly || element.conditional === "technical")) {
        const next = { ...element };
        delete next.technicalOnly;
        if (next.conditional === "technical") delete next.conditional;
        return next;
      }
      if (element.id === "htg-footer-rule") return { ...element, y: 92.5 };
      if (element.id === "htg-company-contact" && element.kind === "text") {
        return { ...element, kind: "field" as const, binding: "Supplier Contact Information", text: "Supplier Contact Information" };
      }
      return normalizeTableElement(element);
    });
  if (hasLegacyTerms) {
    const headingIndex = quoteLayout.findIndex(element => element.id === "htg-terms-heading");
    const termsCopy: QuoteLayoutElement = JSON.parse(JSON.stringify(defaultTermsTable)) as QuoteLayoutElement;
    if (headingIndex >= 0) quoteLayout.splice(headingIndex + 1, 0, termsCopy);
    else quoteLayout.push(termsCopy);
  }
  if (!hasTotalsTable && legacyTotalRows?.length) {
    quoteLayout.push({ id: "htg-totals", kind: "table", tableType: "totals", zone: "body", x: 54, y: 80, width: 37.5, height: 10, text: "Quotation totals", binding: "", fontFamily: "Manrope", fontSize: 8, color: "#6b6e73", background: "#ffffff", bold: false, align: "left", columns: ["Label", "Amount"], columnWidths: [70, 30], columnBindings: ["label", "value"], totalRows: legacyTotalRows, tableTotalsBackground: "#ffffff", tableTotalsTextColor: "#6b6e73", tableHeaderBackground: "#183561", tableHeaderColor: "#ffffff", tableBorderColor: "#c9cacc" });
  }
  if (legacyQuoteInfo) {
    const billToIndex = quoteLayout.findIndex(element => element.id === "htg-bill-to" && element.kind === "field");
    if (billToIndex >= 0) {
      const billTo = quoteLayout[billToIndex];
      quoteLayout[billToIndex] = { ...billTo, width: 18.5, height: 5.5 };
      const shipToIndex = quoteLayout.findIndex(element => element.id === "htg-ship-to" && element.kind === "field");
      const shipTo = { ...billTo, id: "htg-ship-to", x: billTo.x + 19.8, y: billTo.y, width: 18.5, height: 5.5, binding: "Ship To", text: "Ship To" };
      if (shipToIndex >= 0) quoteLayout[shipToIndex] = { ...quoteLayout[shipToIndex], ...shipTo };
      else quoteLayout.push(shipTo);
    }
    quoteLayout.push({ id: "htg-quote-info", kind: "table", tableType: "quoteInfo", zone: "body", x: 53.5, y: 25.7, width: 37, height: 12, text: "Quotation details", binding: "", fontFamily: "Manrope", fontSize: 7.5, color: "#0f4ba3", background: "#ffffff", bold: false, align: "left", columns: ["Field", "Value"], columnWidths: [42, 58], columnBindings: ["label", "value"], quoteInfoRows: ["quoteNumber", "quoteDate", "validUntil", "preparedBy"], tableTotalsBackground: "#f2f2f2", tableTotalsTextColor: "#0f4ba3", tableBorderColor: "#c9cacc" });
  }
  const deliveryLayout = (settings.deliveryLayout?.length ? settings.deliveryLayout : defaults.settings.deliveryLayout).map(element => element.id === "delivery-footer-rule" ? { ...element, y: 92.5 } : normalizeTableElement(element));
  const quotations = (state.quotations ?? defaults.quotations).map(quote => ({
    ...quote,
    creator: quote.creator?.trim() || quote.owner,
    showAuthorization: Boolean(quote.showAuthorization),
    showSignature: Boolean(quote.showSignature),
    usdToIqdRate: Number.isFinite(quote.usdToIqdRate) && quote.usdToIqdRate > 0
      ? quote.usdToIqdRate
      : quote.currency === "IQD" && Number.isFinite(quote.fxRate) && quote.fxRate > 0
        ? quote.fxRate
        : migratedUsdToIqdRate,
  }));
  return {
    ...defaults,
    ...state,
    settings: {
      ...defaults.settings,
      ...settings,
      quoteNumbering: { ...defaults.settings.quoteNumbering, ...(settings.quoteNumbering ?? {}) },
      quoteLayout,
      deliveryLayout,
      exportFields: {
        ...defaults.settings.exportFields,
        ...exportFields,
        mapping: { ...defaults.settings.exportFields.mapping, ...exportFields.mapping },
      },
    },
    members: (state.members ?? defaults.members).map(member => ({ ...member, fullName: member.fullName?.trim() || member.name, phoneNumber: member.phoneNumber ?? "" })),
    opportunities: state.opportunities ?? defaults.opportunities,
    products: state.products ?? defaults.products,
    quotations,
    customers: state.customers ?? defaults.customers,
    vendors: state.vendors ?? defaults.vendors,
    tenderPortals: state.tenderPortals ?? defaults.tenderPortals,
    tenders: state.tenders ?? defaults.tenders,
  };
}

export function quoteTableBorderColor(element: QuoteLayoutElement) {
  const color = element.tableBorderColor;
  return !color || color.toLowerCase() === "#c9cacc" ? "#8993a2" : color;
}
export function quoteTableBorderWidth(element: QuoteLayoutElement) {
  return Math.max(0.1, Math.min(2, element.tableBorderWidth ?? 0.25));
}
