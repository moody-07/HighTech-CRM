import { contentLines, documentItem, warrantyLine } from "@shared/documentItems";
import { deliveryColumns, deliveryDesign, deliveryTitle, deliveryValues } from "./deliveryStyle";
import { quotationLayout, cleanAddress, flowRecipient } from "./quotationStyle";
import { calculateQuoteTotals, quoteCurrencyConversionFactor, quotePdfVisibility, quoteLineTotal, quoteUnitPrice } from "@shared/quoteMath";
import {
  areQuotationAddressesSame,

  quantityToBeDelivered,
  quoteTableBorderColor,
  quoteTableBorderWidth,
  type CurrencyCode,
  type QuoteItem,
  type QuoteLayoutElement,
  type Quotation,
  type WorkspaceState,
} from "@shared/quotes";

type PdfFormat = "iqd" | "usd" | "technical";

const formatDocumentDate = (value: string, format: QuoteLayoutElement["dateFormat"] = "short") => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const year = date.getUTCFullYear(), month = String(date.getUTCMonth() + 1).padStart(2, "0"), day = String(date.getUTCDate()).padStart(2, "0");
  if (format === "iso") return `${year}-${month}-${day}`;
  if (format === "day-first") return `${day}/${month}/${year}`;
  if (format === "month-first") return `${month}/${day}/${year}`;
  return new Intl.DateTimeFormat("en-US", { day: "2-digit", month: format === "long" ? "long" : "short", year: "numeric", timeZone: "UTC" }).format(date);
};

function drawDocumentNotes(doc: import("jspdf").jsPDF, blocks: { label: string; text: string }[], startY: number, footerPercent: number) {
  if (!blocks.length) return;
  const width = doc.internal.pageSize.getWidth(), height = doc.internal.pageSize.getHeight();
  const left = width * 0.095, right = width * 0.095, limit = height * (100 - footerPercent) / 100 - 2;
  let y = startY + 4;
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor("#30343b");
  const lineHeight = 4.2;
  for (const block of blocks) {
    if (!block.text.trim()) continue;
    if (y + lineHeight * 2 > limit) { doc.addPage(); y = height * 0.16; }
    doc.setFont("helvetica", "bold"); doc.text(block.label, left, y); y += lineHeight;
    doc.setFont("helvetica", "normal");
    const lines: string[] = doc.splitTextToSize(block.text.trim(), width - left - right);
    for (const line of lines) {
      if (y + lineHeight > limit) { doc.addPage(); y = height * 0.16; }
      doc.text(line, left, y); y += lineHeight;
    }
    y += 2;
  }
}

function cellPosition(doc: import("jspdf").jsPDF, element: QuoteLayoutElement, x: number, y: number,
  width: number, height: number, count: number, fallbackY: number, fallbackAlign: QuoteLayoutElement["align"] = "left", padding = 1) {
  const align = element.kind === "table" ? element.tableHorizontalAlign ?? fallbackAlign : element.align;
  const vertical = element.kind === "table" ? element.tableVerticalAlign : element.verticalAlign;
  const textX = align === "center" ? x + width / 2 : align === "right" ? x + width - padding : x + padding;
  const em = doc.getFontSize() / doc.internal.scaleFactor;
  const blockHeight = em + Math.max(0, count - 1) * em * doc.getLineHeightFactor();
  const slack = Math.max(0, height - blockHeight);
  const inset = Math.min(1, slack / 2);
  const offset = vertical === "bottom" ? slack - inset : vertical === "middle" ? slack / 2 : inset;
  const textY = y + (vertical ? offset + em * 0.8 : fallbackY);
  return { textX, textY, align };
}

function drawCell(doc: import("jspdf").jsPDF, element: QuoteLayoutElement, lines: string[], x: number, y: number,
  width: number, height: number, fallbackY: number, fallbackAlign: QuoteLayoutElement["align"] = "left", padding = 1) {
  const { textX, textY, align } = cellPosition(doc, element, x, y, width, height, lines.length, fallbackY, fallbackAlign, padding);
  drawStyledLines(doc, lines, textX, textY, element, align);
}

function drawStyledLines(doc: import("jspdf").jsPDF, lines: string[], x: number, y: number, element: QuoteLayoutElement, align: "left" | "right" | "center" = "left") {
  const styles = (element.textStyles ?? []).filter(style => style.text);
  if (!styles.length) { doc.text(lines, x, y, { align }); return; }
  const baseFont = doc.getFont(), baseColor = doc.getTextColor();
  const lineHeight = doc.getFontSize() * doc.getLineHeightFactor() / doc.internal.scaleFactor;
  const setStyle = (style?: typeof styles[number]) => {
    const bold = style?.bold ?? (baseFont.fontStyle.includes("bold"));
    doc.setFont(baseFont.fontName, bold ? "bold" : "normal");
    doc.setTextColor(style?.color ?? baseColor);
  };
  const joined = lines.join(" ");
  const marks: (typeof styles[number] | undefined)[] = Array(joined.length);
  for (const style of styles) {
    let at = joined.indexOf(style.text);
    while (at >= 0) {
      for (let i = at; i < at + style.text.length; i++) if (!marks[i]) marks[i] = style;
      at = joined.indexOf(style.text, at + style.text.length);
    }
  }
  let offset = 0;
  lines.forEach((line, lineIndex) => {
    const runs: { text: string; style?: typeof styles[number] }[] = [];
    for (let i = 0; i < line.length; i++) {
      const style = marks[offset + i];
      const last = runs[runs.length - 1];
      if (last && last.style === style) last.text += line[i];
      else runs.push({ text: line[i], style });
    }
    offset += line.length + 1;
    let width = 0;
    for (const run of runs) { setStyle(run.style); width += doc.getTextWidth(run.text); }
    let px = x - (align === "right" ? width : align === "center" ? width / 2 : 0);
    for (const run of runs) { setStyle(run.style); doc.text(run.text, px, y + lineIndex * lineHeight); px += doc.getTextWidth(run.text); }
  });
  doc.setFont(baseFont.fontName, baseFont.fontStyle); doc.setTextColor(baseColor);
}

const MANROPE_FONTS = [
  ["Manrope-Regular.ttf", "Manrope", "normal"],
  ["Manrope-Bold.ttf", "Manrope", "bold"],
  ["Manrope-SemiBold.ttf", "Manrope SemiBold", "normal"],
  ["Manrope-Medium.ttf", "Manrope Medium", "normal"],
  ["Manrope-Light.ttf", "Manrope Light", "normal"],
  ["manrope-attached/Manrope-Attached-Regular.ttf", "Manrope Attached", "normal"],
  ["manrope-attached/Manrope-Attached-Bold.ttf", "Manrope Attached", "bold"],
  ["manrope-attached/Manrope-Attached-Medium.ttf", "Manrope Attached Medium", "normal"],
  ["manrope-attached/Manrope-Attached-SemiBold.ttf", "Manrope Attached SemiBold", "normal"],
  ["manrope-attached/Manrope-Attached-Light.ttf", "Manrope Attached Light", "normal"],
] as const;

const TECHNICAL_RESTRICTED = /\b(prices?|unit price|line totals?|amounts?|grand total|subtotal|tax(?:es)?|discounts?|costs?|markup|currency|exchange rate|usd|iqd|eur|gbp|payment)\b|[$€£]/i;

const MONEY = (value: number, currency: CurrencyCode) => {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: currency === "IQD" ? 0 : 2 }).format(Number.isFinite(value) ? value : 0);
  } catch {
    return `${currency} ${Number(value || 0).toLocaleString()}`;
  }
};
const NUMBER = (value: number, currency: CurrencyCode) => new Intl.NumberFormat("en-US", {
  maximumFractionDigits: currency === "IQD" ? 0 : 2,
}).format(Number.isFinite(value) ? value : 0);

const isHttpUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
};

const bytesToBase64 = (bytes: Uint8Array) => {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  return btoa(binary);
};

async function fetchDataUrl(url: string): Promise<string> {
  if (url.startsWith("data:")) return url;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Unable to load document image: ${url}`);
  const blob = await response.blob();
  if (url.endsWith(".webp") || blob.type === "image/webp") {
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Cannot prepare quotation header");
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    return canvas.toDataURL("image/png");
  }
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Unable to read document image"));
    reader.readAsDataURL(blob);
  });
}

function resolveSupplierInfo(settings: WorkspaceState["settings"], quote: Quotation) {
  const supplierName = settings.documentSupplierName?.trim() || settings.workspaceName?.trim() || "High Tech Group";
  const contactName = settings.documentContactName?.trim() || quote.owner?.trim() || "";
  const contactPhone = settings.documentContactPhone?.trim() || "";
  const contactEmail = settings.documentContactEmail?.trim() || "";
  const contactSummary = [supplierName, contactName, contactPhone, contactEmail].filter(Boolean).join(" · ");
  return { supplierName, contactName, contactPhone, contactEmail, contactSummary };
}

function inferColumnBinding(label: string): string {
  const key = label.trim().toLowerCase();
  const aliases: Record<string, string> = {
    "no.": "number",
    "no": "number",
    "#": "number",
    "description": "description",
    "part no.": "partNo",
    "part no": "partNo",
    "sku": "partNo",
    "quantity": "quantity",
    "qty": "quantity",
    "unit": "unit",
    "availability": "availability",
    "warranty": "warranty",
    "unit price": "unitPrice",
    "amount": "amount",
    "line total": "amount",
    "discount": "discount",
    "tax": "tax",
    "supplier": "supplier",
    "datasheet": "datasheet",
    "unit cost": "unitCost",
    "cost": "unitCost",
    "markup": "markup",
    "shipping cost": "shippingCost",
    "qty to ship": "quantityToShip",
    "qty to be shipped": "quantityToShip",
    "quantity to ship": "quantityToShip",
    "quantity to be shipped": "quantityToShip",
    "qty shipped": "quantityShipped",
    "quantity shipped": "quantityShipped",
    "qty invoiced": "quantityInvoiced",
    "quantity invoiced": "quantityInvoiced",
  };
  return aliases[key] ?? "description";
}

function isAuthorizationElement(element: QuoteLayoutElement): boolean {
  const binding = element.kind === "field" ? element.binding.trim().toLowerCase() : "";
  return element.id.includes("authorized") || binding === "authorized person" || /\bauthorized person\b/i.test(element.text);
}

function isSignatureElement(element: QuoteLayoutElement): boolean {
  const binding = element.kind === "field" ? element.binding.trim().toLowerCase() : "";
  return element.id.includes("signature") || binding === "signature" || /\bsignature\b/i.test(element.text);
}

function fontName(family: string): string {
  if (family === "Manrope SemiBold" || family === "Manrope Medium" || family === "Manrope Light") return family;
  if (family === "Manrope Attached SemiBold" || family === "Manrope Attached Medium" || family === "Manrope Attached Light") return family;
  if (family === "times" || family === "courier") return family;
  return family === "Manrope" || family === "Manrope Attached" ? family : "helvetica";
}

async function loadAssetsIntoPdf(doc: import("jspdf").jsPDF, layout: QuoteLayoutElement[], logoDataUrl: string) {
  const imageCache = new Map<string, string>();
  for (const element of layout) {
    const url = element.imageDataUrl || element.imageUrl || (element.kind === "image" && element.text.toLowerCase().includes("logo") ? logoDataUrl : "");
    if (element.kind === "image" && url && !imageCache.has(url)) {
      try {
        imageCache.set(url, await fetchDataUrl(url));
      } catch (error) {
        if (element.id === "v14-banner") throw error;
        /* Keep exporting if an optional image is unavailable. */
      }
    }
  }
  for (const [file, family, style] of MANROPE_FONTS) {
    try {
      const response = await fetch(`/fonts/${file}`);
      if (!response.ok) continue;
      const base64 = bytesToBase64(new Uint8Array(await response.arrayBuffer()));
      doc.addFileToVFS(file, base64);
      doc.addFont(file, family, style);
    } catch {
      /* Embedded-font fallback is Helvetica. */
    }
  }
  return imageCache;
}

export async function createQuotationPdf(quote: Quotation, format: PdfFormat, settings: WorkspaceState["settings"]): Promise<{ blob: Blob; fileName: string }> {
  quote = { ...quote, items: quote.items.filter(documentItem) };
  const technical = format === "technical";
  const targetCurrency: CurrencyCode = format === "iqd" ? "IQD" : "USD";
  let conversionFactor = 1;
  if (technical && !quote.items.some(item => isHttpUrl(item.datasheetUrl ?? ""))) {
    throw new Error("Add a valid HTTP(S) datasheet link to at least one item line before generating the technical PDF.");
  }
  if (!technical) conversionFactor = quoteCurrencyConversionFactor(quote.currency, targetCurrency, quote.fxRate, quote.usdToIqdRate);

  const { jsPDF } = await import("jspdf");
  const fields = settings.exportFields;
  const totals = calculateQuoteTotals(quote);
  const optionalRows = quotePdfVisibility(quote);
  const discountAmount = quote.items.reduce((sum, item) => sum + quoteLineTotal(item, quote.fxRate) * Math.max(0, item.lineDiscountPercent ?? 0) / 100, 0);
  const showTax = !technical && fields.showTax && optionalRows.tax;
  const showDiscount = !technical && fields.showDiscount && optionalRows.discount;
  const supplier = resolveSupplierInfo(settings, quote);

  const design = quotationLayout(settings);
  const branded = !settings.classicQuotation;
  const table = design.layout.find(element => element.kind === "table" && (element.tableType ?? "items") === "items");
  const tableColumns = table?.columns ?? ["Description", "Quantity", "Unit Price", "Amount"];
  const bindingFor = (element: QuoteLayoutElement, index: number, label: string) => element.columnBindings?.[index] ?? inferColumnBinding(label);

  const itemColumnVisible = (key: string) => {
    if (key === "unit" || key === "availability" || key === "warranty") return true;
    if (key === "number" || key === "partNo") return fields.showSku;
    if (key === "description") return fields.showDescription;
    if (key === "quantity") return fields.showQuantity;
    if (key === "unit" || key === "datasheet") return true;
    if (key === "availability") return fields.showAvailability;
    if (key === "warranty") return fields.showWarranty;
    if (key === "unitPrice") return fields.showUnitPrice;
    if (key === "amount") return fields.showLineTotal;
    if (key === "discount") return showDiscount;
    if (key === "tax") return showTax;
    if (key === "supplier") return fields.showSupplier;
    if (key === "unitCost") return fields.showUnitCost;
    if (key === "markup") return fields.showMarkup;
    if (key === "shippingCost") return false;
    if (key === "quantityToShip") return fields.showQuantityToShip;
    if (key === "quantityShipped") return fields.showQuantityShipped;
    if (key === "quantityInvoiced") return fields.showQuantityInvoiced;
    return true;
  };
  const restrictedColumnBindings = new Set(["unitPrice", "amount", "discount", "tax", "unitCost", "markup", "shippingCost"]);
  const columnsForPage = (element: QuoteLayoutElement) => {
    const columns = element.columns ?? tableColumns;
    const visible = columns.map((label, index) => ({ label, index, binding: bindingFor(element, index, label) })).filter(column => {
      if (column.binding === "warranty" || inferColumnBinding(column.label) === "warranty") return false;
      if (column.binding === "shippingCost" || inferColumnBinding(column.label) === "shippingCost") return false;
      if (technical) return !restrictedColumnBindings.has(column.binding) && !TECHNICAL_RESTRICTED.test(column.label);
      return itemColumnVisible(column.binding);
    });

    return technical && !visible.some(column => column.binding === "datasheet") ? [...visible, { label: "Datasheet", index: -1, binding: "datasheet" }] : visible;
  };

  const tableForOrientation = table ? columnsForPage(table) : [];
  const orientation = settings.quotePdfOrientation === "auto" ? (tableForOrientation.length > 10 ? "landscape" : "portrait") : settings.quotePdfOrientation;
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  let layout = design.layout;
  const brandColor = settings.quoteAccentColor || "#183561";
  const imageCache = await loadAssetsIntoPdf(doc, layout, settings.quoteLogoDataUrl);

  const xOf = (value: number) => pageWidth * value / 100;
  const yOf = (value: number) => pageHeight * value / 100;
  const wOf = (value: number) => pageWidth * value / 100;
  const hOf = (value: number) => pageHeight * value / 100;
  const headerScale = design.header / 15;
  const footerScale = design.footer / 10;
  const yFor = (element: QuoteLayoutElement) => element.zone === "header"
    ? element.y * headerScale
    : element.zone === "footer"
      ? 100 - design.footer + (element.y - 90) * footerScale
      : element.y;
  const heightFor = (element: QuoteLayoutElement) => element.zone === "header"
    ? element.height * headerScale
    : element.zone === "footer"
      ? element.height * footerScale
      : element.height;

  const billTo = cleanAddress(quote.billTo, quote.customer);
  const collectTerm = (key: "warranty" | "availability") => {
    const values = [...new Set(quote.items.map(item => item[key]?.trim()).filter(Boolean))];
    return values.length === 1 && quote.items.every(item => item[key]?.trim()) ? values[0] : "";
  };
  const common = { warranty: "", availability: fields.showAvailability ? collectTerm("availability") : "" };
  const labeled = (name: string, value?: string) => value?.trim() ? name + ": " + value.trim() : "";
  const shipTo = cleanAddress(quote.shipTo, quote.customer);
  const sameAddress = Boolean(billTo && shipTo && areQuotationAddressesSame(billTo, shipTo));
  const addressText = sameAddress
    ? billTo
    : [billTo ? `Bill To\n${billTo}` : "", shipTo ? `Ship To\n${shipTo}` : ""].filter(Boolean).join("\n\n");
  const formattedToday = new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric" }).format(new Date());

  const resolveBinding = (name: string, dateFormat?: QuoteLayoutElement["dateFormat"]): string => {
    const key = name.trim().toLowerCase();
    const values: Record<string, string> = {
      "project / rfq": quote.clientReference?.trim() || (quote.title !== quote.customer ? quote.title : ""),
      "supplier address": settings.supplierAddress?.trim() ?? "",
      "supplier registration": labeled("Tax / Reg.",settings.supplierRegistration),
      "sales representative": [supplier.contactName, supplier.contactEmail, supplier.contactPhone].filter(Boolean).join(" / "),
      "contact details": [quote.contactEmail?.trim(), quote.contactPhone?.trim()].filter(Boolean).join(" / "),
      "delivery lead time": labeled("Delivery Lead Time",common.availability),
      "warranty": labeled("Warranty",common.warranty),
      "additional notes": quote.showQuotationNote ? labeled("Additional Notes",quote.quotationNote) : "",
      "quote number": quote.number,
      "quote title": quote.title,
      "customer name": quote.customer,
      "client ref. / rfq": quote.clientReference ?? "",
      "client reference": quote.clientReference ?? "",
      "rfq": quote.clientReference ?? "",
      "quickbooks quotation no.": quote.quickbooksQuoteNumber ?? "",
      "quickbooks quote number": quote.quickbooksQuoteNumber ?? "",
      "quickbooks quotation number": quote.quickbooksQuoteNumber ?? "",
      "contact": quote.contact?.trim() ?? "",
      "contact email": quote.contactEmail,
      "contact phone": quote.contactPhone ?? "",
      "payment terms": quote.paymentTerms?.trim() ?? "",
      "bill to": sameAddress ? billTo : labeled("Bill To",billTo),
      "ship to": sameAddress ? "" : labeled("Ship To",shipTo),
      "customer address": addressText,
      "quote date": formatDocumentDate(quote.createdAt, dateFormat),
      "delivery date": formattedToday,
      "valid until": formatDocumentDate(quote.validUntil, dateFormat),
      "currency": targetCurrency,
      "exchange rate": fields.showFxRate ? `1 USD = ${quote.fxRate.toLocaleString("en-US")} ${quote.currency}` : "",
      "usd to iqd rate": fields.showFxRate ? `1 USD = ${quote.usdToIqdRate.toLocaleString("en-US")} IQD` : "",
      "subtotal": MONEY(totals.subtotal * conversionFactor, targetCurrency),
      "discount total": MONEY(discountAmount * conversionFactor, targetCurrency),
      "tax total": MONEY(totals.taxAmount * conversionFactor, targetCurrency),
      "grand total": MONEY(totals.total * conversionFactor, targetCurrency),
      "prepared by": quote.owner,
      "supplier name": supplier.supplierName,
      "supplier contact name": supplier.contactName,
      "supplier contact phone": supplier.contactPhone,
      "supplier contact email": supplier.contactEmail,
      "supplier contact information": supplier.contactSummary,
      "datasheet": "",
      "page number": `Page ${doc.getCurrentPageInfo().pageNumber} of ${doc.getNumberOfPages()}`,
      "document heading": technical ? (settings.quoteTechnicalHeading || "TECHNICAL QUOTATION") : (settings.quoteDocumentHeading || "Quotation"),
      "authorized person": `${settings.quoteAuthorizedPersonLabel || "Authorized person"}: ____________________`,
      "signature": `${settings.quoteSignatureLabel || "Signature"}: ____________________`,
    };
    return values[key] ?? name;
  };

  const isVisible = (element: QuoteLayoutElement) => {
    if (element.id==="v14-rfq-label" && !resolveBinding("Project / RFQ").trim()) return false;
    if (element.id==="v14-expiry-label" && !quote.validUntil?.trim()) return false;
    if (isAuthorizationElement(element)) return Boolean(quote.showAuthorization);
    if (isSignatureElement(element)) return Boolean(quote.showSignature);
    const paymentTermsElement = element.id === "htg-term-payment-label" || element.id === "htg-term-payment" || (element.kind === "field" && element.binding.trim().toLowerCase() === "payment terms");
    const paymentElement = element.id.startsWith("htg-payment-") || paymentTermsElement || (element.kind !== "table" && /payment details|payment terms/i.test(`${element.binding} ${element.text}`));
    if (paymentElement && !settings.showPaymentDetails) return false;
    if (paymentTermsElement && !quote.paymentTerms?.trim()) return false;
    if (technical) {
      if (element.conditional === "commercial") return false;
      if (element.kind === "table" && element.tableType === "totals") return false;
      if (element.kind !== "table" && (TECHNICAL_RESTRICTED.test(element.binding) || TECHNICAL_RESTRICTED.test(element.text))) return false;
      return true;
    }
    if (element.technicalOnly) return false;
    if (element.conditional === "technical") return false;
    if (element.conditional === "discount" && (!optionalRows.discount || !showDiscount)) return false;
    if (element.conditional === "tax" && (!optionalRows.tax || !showTax)) return false;
    return true;
  };

  const setTextStyle = (element: QuoteLayoutElement) => {
    const family = fontName(element.fontFamily);
    const style = family === "times" || family === "courier" || family === "helvetica" || family === "Manrope Attached" ? (element.bold ? "bold" : "normal") : (family === "Manrope" && element.bold ? "bold" : "normal");
    doc.setFont(family, style);
    doc.setFontSize(Math.max(5, Math.min(36, element.fontSize)));
    doc.setTextColor(element.color);
  };

  const fieldText = (e: QuoteLayoutElement) => {
    const raw = contentLines(resolveBinding(e.binding, e.dateFormat));
    return e.id === "v14-attention" ? labeled("Attn.", raw) : e.id === "v14-payment" ? labeled("Payment Terms", raw) : raw;
  };
  const measureField = (e: QuoteLayoutElement) => {
    setTextStyle(e);
    const lines = doc.splitTextToSize(fieldText(e), Math.max(1, wOf(e.width)-2));
    return (doc.getFontSize() * doc.getLineHeightFactor() * lines.length / doc.internal.scaleFactor + 1.5) * 100 / pageHeight;
  };
  layout = flowRecipient(layout, e => isVisible(e) ? fieldText(e) : "", measureField);
  const drawTextElement = (element: QuoteLayoutElement) => {
    const addressBinding = element.kind === "field" ? element.binding.trim().toLowerCase() : "";
    if (element.kind === "field" && ["client ref. / rfq", "client reference", "rfq"].includes(addressBinding) && !quote.clientReference?.trim()) return;

    const x = xOf(element.x), y = yOf(yFor(element)), w = wOf(element.width), h = hOf(heightFor(element));

    const text = contentLines(element.kind === "field" ? fieldText(element) : element.id === "htg-term-payment" ? `3.   Payment: ${quote.paymentTerms?.trim() ?? ""}` : element.text);
    if (!text?.trim()) return;
    if (element.background !== "transparent") { doc.setFillColor(element.background); doc.rect(x, y, w, h, "F"); }
    setTextStyle(element);
    const align = element.align;
    let lines = doc.splitTextToSize(text, Math.max(1, w - 2));
    while (element.id.startsWith("v14-") && lines.length * doc.getFontSize() * doc.getLineHeightFactor() / doc.internal.scaleFactor > h && doc.getFontSize() > 6) {
      doc.setFontSize(doc.getFontSize() - 0.5);
      lines = doc.splitTextToSize(text, Math.max(1, w - 2));
    }
    drawCell(doc, element, lines, x, y, w, h, Math.min(h, element.fontSize * 0.4), align);
  };

  const drawImageOrShape = (element: QuoteLayoutElement) => {
    const x = xOf(element.x), y = yOf(yFor(element)), w = wOf(element.width), h = hOf(heightFor(element));
    if (element.kind === "shape") {
      if (element.shapeType === "line") { doc.setDrawColor(element.color); doc.setLineWidth(0.25); doc.line(x, y, x + w, y); }
      else if (element.background !== "transparent") { doc.setFillColor(element.background); doc.rect(x, y, w, h, "F"); }
      return;
    }
    const key = element.imageDataUrl || element.imageUrl || (element.text.toLowerCase().includes("logo") ? settings.quoteLogoDataUrl : "");
    const data = key ? imageCache.get(key) : undefined;
    if (!data) return;
    try { doc.addImage(data, data.startsWith("data:image/jpeg") ? "JPEG" : "PNG", x, y, w, h, undefined, "FAST"); } catch (error) { if (element.id === "v14-banner") throw error; /* Ignore unsupported image data. */ }
  };

  const headerFooter = layout.filter(element => element.zone !== "body" && element.kind !== "table" && isVisible(element));
  const drawBands = () => {
    headerFooter.forEach(element => {
      if (element.kind === "image" || element.kind === "shape") drawImageOrShape(element);
      else drawTextElement(element);
    });
  };

  const itemValue = (binding: string, item: QuoteItem, index: number, elementBindings: string[]) => {
    if (binding === "number") return String(index + 1).padStart(2, "0");
    if (binding === "partNo") return item.sku || "—";
    if (binding === "description") {
      const supplements: string[] = [];
      if (branded && fields.showSku && item.sku && !item.description?.includes(item.sku) && !elementBindings.includes("partNo")) supplements.push(item.sku);
      if (branded && fields.showAvailability && item.availability && !common.availability && !elementBindings.includes("availability")) supplements.push("Delivery: " + item.availability);
      return [item.description, supplements.join(" · "), warrantyLine(quote, item, fields.showWarranty)].filter(Boolean).join("\n") || "—";
    }
    if (binding === "quantity") return String(item.quantity);
    if (binding === "unit") return item.unit?.trim() || "Each";
    if (binding === "unitPrice") return NUMBER(quoteUnitPrice(item, quote.fxRate) * conversionFactor, targetCurrency);
    if (binding === "amount") return NUMBER(quoteLineTotal(item, quote.fxRate) * conversionFactor, targetCurrency);
    if (binding === "warranty") return item.warranty || "—";
    if (binding === "availability") return item.availability || "—";
    if (binding === "supplier") return [item.providerName, item.providerPhone].filter(Boolean).join(" · ") || "—";
    if (binding === "datasheet") return isHttpUrl(item.datasheetUrl ?? "") ? item.datasheetUrl! : "—";
    if (binding === "discount") return (item.lineDiscountPercent ?? 0) > 0 ? `${item.lineDiscountPercent}%` : "—";
    if (binding === "tax") { const rate = item.lineTaxPercent ?? quote.taxPercent; return rate > 0 ? `${rate}%` : "—"; }
    if (binding === "unitCost") return NUMBER(item.unitCost * quote.fxRate * conversionFactor, targetCurrency);
    if (binding === "markup") return `${item.markupPercent}%`;

    if (binding === "quantityToShip") return String(quantityToBeDelivered(item));
    if (binding === "quantityShipped") return String(item.quantityShipped ?? 0);
    if (binding === "quantityInvoiced") return String(item.quantityInvoiced ?? 0);
    return "";
  };

  const visibleTotalRows = (element: QuoteLayoutElement) => {
    const rows = [...(element.totalRows ?? [])];
    return (technical ? [] : rows).filter(row => {
    if (row === "shipping") return false;
    if (row === "costSubtotal") return fields.showCostSubtotal;
    if (row === "markupAmount") return fields.showMarkupAmount;
    if (row === "subtotal") return fields.showSubtotal;
    if (row === "discount") return fields.showDiscount && optionalRows.discount;
    if (row === "tax") return fields.showTaxTotal && showTax;
    if (row === "grandTotal") return fields.showGrandTotal;
    return false;
    });
  };

  const totalValue = (row: NonNullable<QuoteLayoutElement["totalRows"]>[number]) => {
    if (row === "costSubtotal") return MONEY(totals.costSubtotal * conversionFactor, targetCurrency);
    if (row === "markupAmount") return MONEY(totals.markupAmount * conversionFactor, targetCurrency);
    if (row === "shipping") return "";
    if (row === "subtotal") return MONEY(totals.subtotal * conversionFactor, targetCurrency);
    if (row === "discount") return MONEY(discountAmount * conversionFactor, targetCurrency);
    if (row === "tax") return MONEY(totals.taxAmount * conversionFactor, targetCurrency);
    return MONEY(totals.total * conversionFactor, targetCurrency);
  };

  const drawTableCellLines = (element: QuoteLayoutElement, x: number, y: number, width: number, height: number, columnWidths: number[]) => {
    doc.setDrawColor(quoteTableBorderColor(element)); doc.setLineWidth(quoteTableBorderWidth(element));
    if (element.tableShowRowBorders !== false) doc.line(x, y + height, x + width, y + height);
    if (element.tableShowColumnBorders !== false) {
      let lineX = x;
      columnWidths.slice(0, -1).forEach(cellWidth => { lineX += cellWidth; doc.line(lineX, y, lineX, y + height); });
    }
  };

  // Row separators already draw the table's bottom edge. Draw only the other
  // three outer edges so the final row separator is not doubled in weight.
  const drawTableOuterEdges = (element: QuoteLayoutElement, x: number, y: number, width: number, height: number) => {
    doc.setDrawColor(quoteTableBorderColor(element));
    doc.setLineWidth(quoteTableBorderWidth(element));
    doc.line(x, y, x + width, y);
    doc.line(x, y, x, y + height);
    doc.line(x + width, y, x + width, y + height);
  };

  const measureRows = (element: QuoteLayoutElement, rows: string[][], baseHeight: number, widths: number[]) => {
    if (element.tableAutoRowHeight !== true) return rows.map(() => baseHeight);
    const font = doc.getFont(), size = doc.getFontSize();
    doc.setFont(fontName(element.fontFamily), element.bold ? "bold" : "normal");
    doc.setFontSize(Math.max(5.2, element.fontSize));
    const lineHeight = doc.getFontSize() * doc.getLineHeightFactor() / doc.internal.scaleFactor;
    const heights = rows.map(cells => Math.max(baseHeight, ...cells.map((cell, i) =>
      doc.splitTextToSize(cell, Math.max(1, (widths[i] ?? 1) - 2)).length * lineHeight + 2)));
    doc.setFont(font.fontName, font.fontStyle); doc.setFontSize(size);
    return heights;
  };
  const totalRowHeights = (element: QuoteLayoutElement) => {
    const rows = visibleTotalRows(element);
    if (!rows.length) return [];
    const bindings = element.columnBindings?.length === (element.columns?.length || 2) ? element.columnBindings : ["label", "value"];
    const weights = element.columnWidths?.length === bindings.length ? element.columnWidths : bindings.length === 1 ? [100] : [70, 30];
    const sum = weights.reduce((a, b) => a + Math.max(1, b), 0);
    const widths = weights.map(weight => wOf(element.width) * Math.max(1, weight) / sum);
    const cells = rows.map(row => bindings.map(binding => binding === "value" ? totalValue(row) :
      element.totalLabels?.[row]?.trim() || ({ costSubtotal: "Cost subtotal", markupAmount: "Profit amount", subtotal: "Subtotal", shipping: "Shipping total", discount: "Discount", tax: "VAT / Tax", grandTotal: `TOTAL (${targetCurrency})` }[row])));
    return measureRows(element, cells, hOf(element.height) / (element.id === 'v14-totals' ? 3 : rows.length), widths);
  };
  const totalHeightPercent = (element: QuoteLayoutElement) => totalRowHeights(element).reduce((a, b) => a + b, 0) * 100 / pageHeight;

  const totalsTables = layout.filter(element => quote.items.length>0 && element.zone === "body" && element.kind === "table" &&
    element.tableType === "totals" && isVisible(element) && visibleTotalRows(element).length > 0);
  const footerTop = Math.min(98, ...headerFooter.filter(element => element.zone === "footer").map(yFor));
  const totalsBottom = branded ? Math.min(footerTop - 1, 84) : footerTop - 1;
  const totalsHeight = totalsTables.reduce((height, element) => height + totalHeightPercent(element), 0);
  const totalsTop = totalsBottom - totalsHeight;
  let lastItemsPage = 1;
  let lastRowBottom: number | undefined;

  const drawTable = (element: QuoteLayoutElement, items: QuoteItem[], startIndex: number, maxRows: number, startLine = 0, continuation = false) => {
    const originalColumns = element.columns ?? ["Description", "Quantity", "Unit Price", "Amount"];
    const columns = columnsForPage(element);
    if (!items.length || !columns.length) return { nextIndex: items.length, nextLine: 0 };
    const height = hOf(element.height);
    const baseHeight = element.id === "v14-items" ? 10.9 : Math.max(4.2, Math.min(8.2, height / Math.max(1, Math.min(items.length + 1, maxRows + 1))));
    const x = xOf(element.x), y = yOf(element.y), width = wOf(element.width);
    const originalWidths = element.columnWidths?.length === originalColumns.length ? element.columnWidths : originalColumns.map(() => 100 / originalColumns.length);
    const rawWidths = columns.map(column => Math.max(1, column.index < 0 ? 12 : originalWidths[column.index] ?? 1));
    const widthSum = rawWidths.reduce((sum, value) => sum + value, 0);
    const widths = rawWidths.map(value => width * value / widthSum);
    const color = element.tableHeaderBackground ?? element.background ?? brandColor;
    const textColor = element.tableHeaderColor ?? "#ffffff";
    const auto = element.tableAutoRowHeight !== false;
    const fontSize = Math.max(5.2, element.fontSize);
    const lineHeight = fontSize * doc.getLineHeightFactor() / doc.internal.scaleFactor;
    const baseline = auto ? fontSize / doc.internal.scaleFactor + 1 : Math.min(baseHeight - 1, element.fontSize * 0.42);
    const wrap = (value: string, col: number): string[] => doc.splitTextToSize(contentLines(value), Math.max(1, widths[col] - 2));
    const headerFont = fontName(element.fontFamily);
    doc.setFont(headerFont, headerFont === "Manrope" || headerFont === "Manrope Attached" ? "bold" : "normal");
    doc.setFontSize(fontSize);
    const headerLines = columns.map((column, col) => wrap(column.label, col));
    const headerHeight = element.id === "v14-items" ? Math.max(13.2, 2 + lineHeight * Math.max(...headerLines.map(lines=>lines.length))) : auto ? Math.max(baseHeight, 2 + lineHeight * Math.max(...headerLines.map(lines => lines.length))) : baseHeight;
    doc.setFillColor(color === "transparent" ? brandColor : color);
    doc.rect(x, y, width, headerHeight, "F");
    doc.setTextColor(textColor);
    let headerX = x;
    headerLines.forEach((lines, col) => {
      drawCell(doc, element, lines, headerX, y, widths[col], headerHeight, auto ? baseline : baseHeight * 0.68, element.id === "v14-items" && columns[col].binding !== "description" ? "center" : "left");
      headerX += widths[col];
    });
    drawTableCellLines(element, x, y, width, headerHeight, widths);
    const drawRow = (item: QuoteItem, itemIndex: number, yPos: number, rowHeight: number, cells: string[][], firstLine: number) => {
      doc.setFillColor(element.id !== "v14-items" && itemIndex % 2 === 1 ? element.tableAlternateRowColor ?? "#f2f2f2" : element.tableRowBackground ?? "#ffffff");
      doc.rect(x, yPos, width, rowHeight, "F");
      doc.setFont(fontName(element.fontFamily), "normal");
      doc.setFontSize(Math.max(5.2, element.fontSize));
      doc.setTextColor(element.color);
      let cellX = x;
      columns.forEach((column, columnIndex) => {
        if (element.id === "v14-items" && columnIndex % 2 === 0) {
          doc.setFillColor(element.tableAlternateRowColor ?? "#F2F2F2");
          doc.rect(cellX, yPos, widths[columnIndex], rowHeight, "F");
        }
        const datasheetUrl = technical && column.binding === "datasheet" && isHttpUrl(item.datasheetUrl ?? "") ? item.datasheetUrl : "";
        const lines = cells[columnIndex];
        const { textX, textY, align } = cellPosition(doc, element, cellX, yPos, widths[columnIndex], rowHeight, datasheetUrl ? 1 : lines.length, baseline, element.id === "v14-items" && column.binding !== "description" ? "center" : "left");

        if (datasheetUrl && firstLine === 0) {
          const linkWidth = Math.min(Math.max(1, widths[columnIndex] - 2), doc.getTextWidth("LINK"));
          doc.setTextColor("#0f4ba3");
          doc.text("LINK", textX, textY, { align });
          doc.link(cellX, yPos, widths[columnIndex], rowHeight, { url: datasheetUrl });
          doc.setTextColor(element.color);
          doc.setDrawColor("#0f4ba3");
          const startX = textX - (align === "right" ? linkWidth : align === "center" ? linkWidth / 2 : 0);
          doc.line(startX, textY + 0.35, startX + linkWidth, textY + 0.35);
        } else if (lines.length) {
          drawStyledLines(doc, lines, textX, textY, element, align);
        }
        cellX += widths[columnIndex];
      });
      drawTableCellLines(element, x, yPos, width, rowHeight, widths);
    };
    let nextIndex = startIndex;
    let nextLine = startLine;
    let yPos = y + headerHeight;
    doc.setFont(fontName(element.fontFamily), "normal");
    while (nextIndex < items.length && nextIndex - startIndex < maxRows) {
      const item = items[nextIndex];
      const cells = columns.map((column, col) => wrap(
        technical && column.binding === "datasheet" && isHttpUrl(item.datasheetUrl ?? "") ? "LINK" : itemValue(column.binding, item, nextIndex, columns.map(c => c.binding)), col));
      const remaining = Math.max(1, ...cells.map(lines => lines.length)) - nextLine;
      let count = remaining;
      let rowHeight = auto ? Math.max(baseHeight, remaining * lineHeight + 2) : baseHeight;
      // Only the final item needs to share a page with the totals block.
      const pageLimit = (branded || totalsTables.length) && nextIndex === items.length - 1
        ? Math.min(y + height, yOf(totalsTop - 1))
        : y + height;
      const space = pageLimit - yPos;
      if (rowHeight > space + 0.2) {
        if (!auto || !continuation || nextIndex !== startIndex) break;
        count = Math.min(remaining, Math.floor((space - 2) / lineHeight));
        if (count < 1) throw new Error("Reduce the quotation table header size to leave room for an item row.");
        rowHeight = count * lineHeight + 2;
      }
      lastItemsPage = doc.getNumberOfPages();
      drawRow(item, nextIndex, yPos, rowHeight, cells.map(lines => lines.slice(nextLine, nextLine + count)), nextLine);
      yPos += rowHeight;
      lastRowBottom = yPos;
      if (count < remaining) { nextLine += count; break; }
      nextIndex++;
      nextLine = 0;
    }
    if (element.tableShowOuterBorder !== false) drawTableOuterEdges(element, x, y, width, yPos - y);
    return { nextIndex, nextLine };
  };

  const drawTotalsTable = (element: QuoteLayoutElement) => {
    const rows = visibleTotalRows(element);
    if (!rows.length) return;
    const x = xOf(element.x), y = yOf(element.y), width = wOf(element.width), height = hOf(element.height);
    const bindings = element.columnBindings?.length === (element.columns?.length || 2) ? element.columnBindings : ["label", "value"];
    const originalWidths = element.columnWidths?.length === bindings.length ? element.columnWidths : bindings.length === 1 ? [100] : [70, 30];
    const widthSum = originalWidths.reduce((sum, value) => sum + Math.max(1, value), 0);
    const widths = originalWidths.map(value => width * Math.max(1, value) / widthSum);
    const rowHeights = totalRowHeights(element);
    let rowY = y;
    rows.forEach((row, index) => {
      const rowHeight = rowHeights[index];
      const grandTotal = row === "grandTotal";
      doc.setFillColor(grandTotal ? element.tableHeaderBackground ?? brandColor : element.tableTotalsBackground ?? "#ffffff");
      doc.rect(x, rowY, width, rowHeight, "F");
      const family = fontName(element.fontFamily);
      const isBold = grandTotal || element.bold;
      doc.setFont(family, (family === "Manrope" || family === "Manrope Attached" || family === "helvetica" || family === "times" || family === "courier") && isBold ? "bold" : "normal");
      doc.setFontSize(Math.max(5.2, element.fontSize));
      doc.setTextColor(grandTotal ? element.tableHeaderColor ?? "#ffffff" : element.tableTotalsTextColor ?? element.color);
      const label = element.totalLabels?.[row]?.trim() || ({ costSubtotal: "Cost subtotal", markupAmount: "Profit amount", subtotal: "Subtotal", shipping: "Shipping total", discount: "Discount", tax: "VAT / Tax", grandTotal: `TOTAL (${targetCurrency})` }[row]);
      const amount = totalValue(row);
      let cellX = x;
      bindings.forEach((binding, colIndex) => {
        const text = binding === "value" ? amount : label;
        const align = binding === "value" ? "right" : "left";

        drawCell(doc, element, doc.splitTextToSize(text, Math.max(1, widths[colIndex] - 2)), cellX, rowY, widths[colIndex], rowHeight, Math.min(rowHeight - 1, element.fontSize * 0.42), align);
        cellX += widths[colIndex];
      });
      drawTableCellLines(element, x, rowY, width, rowHeight, widths);
      rowY += rowHeight;
    });
    if (element.tableShowOuterBorder !== false) drawTableOuterEdges(element, x, y, width, rowY - y);
  };

  const quoteInfoLabels = {
    quoteNumber: "Quotation No.",
    quoteDate: "Date",
    validUntil: "Valid until",
    preparedBy: "Sales contact",
    clientReference: "Client ref. / RFQ",
    quickbooksQuoteNumber: "QuickBooks quotation no.",
    currency: "Currency",
    exchangeRate: "Exchange rate",
  } as const;
  const quoteInfoBindings = {
    quoteNumber: "Quote Number",
    quoteDate: "Quote Date",
    validUntil: "Valid Until",
    preparedBy: "Prepared By",
    clientReference: "Client ref. / RFQ",
    quickbooksQuoteNumber: "QuickBooks quotation no.",
    currency: "Currency",
    exchangeRate: "Exchange Rate",
  } as const;

  const drawQuoteInfoTable = (element: QuoteLayoutElement) => {
    const rows = (element.quoteInfoRows ?? []).filter(row => resolveBinding(quoteInfoBindings[row], element.dateFormat).trim() && !(technical && (row === "currency" || row === "exchangeRate")) && !(row === "clientReference" && !quote.clientReference?.trim()));
    if (!rows.length) return;
    const x = xOf(element.x), y = yOf(element.y), width = wOf(element.width), height = hOf(element.height);
    const bindings = element.columnBindings?.length === (element.columns?.length || 2) ? element.columnBindings : ["label", "value"];
    const originalWidths = element.columnWidths?.length === bindings.length ? element.columnWidths : bindings.length === 1 ? [100] : [42, 58];
    const widthSum = originalWidths.reduce((sum, value) => sum + Math.max(1, value), 0);
    const widths = originalWidths.map(value => width * Math.max(1, value) / widthSum);
    const rowHeight = height / rows.length;
    rows.forEach((row, index) => {
      const rowY = y + rowHeight * index;
      doc.setFillColor(index % 2 === 1 ? element.tableTotalsBackground ?? "#f2f2f2" : element.background === "transparent" ? "#ffffff" : element.background);
      doc.rect(x, rowY, width, rowHeight, "F");
      const family = fontName(element.fontFamily);
      doc.setFont(family, (family === "Manrope" || family === "Manrope Attached" || family === "helvetica" || family === "times" || family === "courier") && element.bold ? "bold" : "normal");
      doc.setFontSize(Math.max(5.2, element.fontSize));
      doc.setTextColor(element.tableTotalsTextColor ?? element.color);
      const label = element.quoteInfoLabels?.[row]?.trim() || quoteInfoLabels[row];
      const value = resolveBinding(quoteInfoBindings[row], element.dateFormat);
      let cellX = x;
      bindings.forEach((binding, colIndex) => {
        const text = binding === "value" ? value : label;
        drawCell(doc, element, doc.splitTextToSize(text, Math.max(1, widths[colIndex] - 2)), cellX, rowY, widths[colIndex], rowHeight, Math.min(rowHeight - 1, element.fontSize * 0.42));
        cellX += widths[colIndex];
      });
      drawTableCellLines(element, x, rowY, width, rowHeight, widths);
    });
    // Row rules already frame the quote details; a second outer rectangle doubles
    // the bottom rule and makes the last row look unusually heavy.
  };

  const visibleTerms = (element: QuoteLayoutElement) => {
    const rawRows = element.termsRows ?? [];
    return rawRows.filter(row => {
      if (row.id === "warranty" || row.binding?.toLowerCase() === "warranty") return false;
      if (!(row.binding ? resolveBinding(row.binding) : row.text)?.trim()) return false;
      const isPayment = row.id === "payment" || row.binding?.trim().toLowerCase() === "payment terms" || /\bpayment\b/i.test(row.text);
      if (isPayment && !settings.showPaymentDetails) return false;
      if (row.binding?.trim().toLowerCase() === "payment terms" && !quote.paymentTerms?.trim()) return false;
      if (technical && (TECHNICAL_RESTRICTED.test(row.text) || (row.binding && TECHNICAL_RESTRICTED.test(row.binding)))) return false;
      return true;
    });
  };
  const drawTermsTable = (element: QuoteLayoutElement) => {
    const rows=visibleTerms(element);
    if (!rows.length) return;
    const x = xOf(element.x), y = yOf(element.y), width = wOf(element.width);
    const columns = element.columns?.length ? element.columns : ["No.", "Terms & Conditions"];
    const bindings = element.columnBindings?.length === columns.length ? element.columnBindings : ["label", "text"];
    const originalWidths = element.columnWidths?.length === columns.length ? element.columnWidths : columns.length === 1 ? [100] : [10, 90];
    const widthSum = originalWidths.reduce((sum, value) => sum + Math.max(1, value), 0);
    const widths = originalWidths.map(value => width * Math.max(1, value) / widthSum);
    const headerHeight = 6.2;
    const headerBg = element.tableHeaderBackground ?? brandColor;
    const headerColor = element.tableHeaderColor ?? "#ffffff";
    doc.setFillColor(headerBg === "transparent" ? brandColor : headerBg);
    doc.rect(x, y, width, headerHeight, "F");
    const headerFont = fontName(element.fontFamily);
    doc.setFont(headerFont, headerFont === "Manrope" || headerFont === "Manrope Attached" ? "bold" : "normal");
    doc.setFontSize(Math.max(5.5, element.fontSize));
    doc.setTextColor(headerColor);
    let headX = x;
    columns.forEach((col, colIndex) => {
      drawCell(doc, element, doc.splitTextToSize(col, Math.max(1, widths[colIndex] - 2.4)), headX, y, widths[colIndex], headerHeight, headerHeight * 0.68, "left", 1.2);
      headX += widths[colIndex];
    });
    drawTableCellLines(element, x, y, width, headerHeight, widths);

    let cursorY = y + headerHeight;
    const lineHeightMm = Math.max(3.4, element.fontSize * 0.48);
    doc.setFont(fontName(element.fontFamily), "normal");
    doc.setFontSize(Math.max(5.5, element.fontSize));
    rows.forEach((row, index) => {
      const boundValue = row.binding ? resolveBinding(row.binding) : "";
      const textContent = boundValue ? `${row.text.trim()} ${boundValue}`.trim() : row.text;
      const cellLines = bindings.map((binding, colIndex) =>
        doc.splitTextToSize(binding === "label" ? (row.label || String(index + 1)) : contentLines(textContent), Math.max(2, widths[colIndex] - 2.4)),
      );
      const maxLineCount = Math.max(1, ...cellLines.map(lines => lines.length));
      const rowHeight = element.tableAutoRowHeight === false ? Math.max(1, hOf(element.height) / Math.max(1, rows.length + 1)) : Math.max(5.4, maxLineCount * lineHeightMm + 2.2);
      doc.setFillColor(index % 2 === 1 ? element.tableAlternateRowColor ?? "#f2f2f2" : element.tableRowBackground ?? "#ffffff");
      doc.rect(x, cursorY, width, rowHeight, "F");
      doc.setTextColor(element.color);
      let cellX = x;
      cellLines.forEach((lines, colIndex) => {
        drawCell(doc, element, element.tableAutoRowHeight === false ? lines.slice(0, Math.max(1, Math.floor((rowHeight - 1) / lineHeightMm))) : lines, cellX, cursorY, widths[colIndex], rowHeight, Math.min(rowHeight - 1, lineHeightMm + 0.6), "left", 1.2);
        cellX += widths[colIndex];
      });
      drawTableCellLines(element, x, cursorY, width, rowHeight, widths);
      cursorY += rowHeight;
    });
    if (element.tableShowOuterBorder !== false) drawTableOuterEdges(element, x, y, width, cursorY - y);
  };

  doc.setProperties({ title: `${quote.number} ${technical ? settings.quoteTechnicalHeading : (settings.quoteDocumentHeading || "Quotation")}`, subject: quote.number });
  const isTermsTable = (element: QuoteLayoutElement) => element.kind === "table" && element.tableType === "terms";
  const closingIds = new Set(["v14-terms","v14-terms-rule","v14-payment","v14-lead","v14-warranty","v14-notes","v14-signature","v14-authorized"]);
  const closing = layout.filter(e => closingIds.has(e.id) && isVisible(e) && (e.kind !== "field" || fieldText(e).trim()));
  const body = layout.filter(element => element.zone === "body" && !closingIds.has(element.id) && !isTermsTable(element) && (!element.pageNumber || element.pageNumber === 1) && isVisible(element)).sort((a, b) => a.y - b.y);
  let overflowTable: QuoteLayoutElement | undefined;
  let nextItemIndex = 0;
  const continueTable = (element: QuoteLayoutElement, startIndex: number) => {
    const auto = element.tableAutoRowHeight !== false;
    const tablePage = { ...element, x: auto ? element.x : 9.5, y: Math.max(16,design.header+1.5), width: auto ? element.width : 82, height: auto ? Math.max(0, footerTop - 1 - Math.max(16,design.header+1.5)) : 75 };
    const chunkSize = auto ? quote.items.length : Math.max(1, Math.floor((pageHeight - 68) / 8));
    let index = startIndex, line = 0;
    while (index < quote.items.length) {
      doc.addPage();
      const result = drawTable(tablePage, quote.items, index, chunkSize, line, true);
      if (index === result.nextIndex && line === result.nextLine) {
        throw new Error("Increase the available item area or reduce the totals table height.");
      }
      index = result.nextIndex;
      line = result.nextLine;
    }
  };
  for (const element of body) {
    if (element.kind === "table") {
      if (element.tableType === "totals") continue;
      else if (element.tableType === "quoteInfo") drawQuoteInfoTable(element);
      else if (element.tableType === "terms") drawTermsTable(element);
      else {
        const auto = element.tableAutoRowHeight !== false;
        const firstPageTable = auto ? { ...element, height: Math.max(0, footerTop - 1 - element.y) } : element;
        const result = drawTable(firstPageTable, quote.items, 0, auto ? quote.items.length : Math.max(1, Math.floor(hOf(element.height) / 5)));
        nextItemIndex = result.nextIndex;
        if (nextItemIndex < quote.items.length) overflowTable = element;
      }
    } else if (element.kind === "image" || element.kind === "shape") drawImageOrShape(element);
    else drawTextElement(element);
  }
  if (overflowTable) continueTable(overflowTable, nextItemIndex);
  const page2Body = layout.filter(item => (!isTermsTable(item)||visibleTerms(item).length>0) && (item.kind!=="field" || !!fieldText(item)) && item.zone === "body" && (item.pageNumber === 2 || isTermsTable(item)) && !(item.kind === "table" && item.tableType === "totals") && isVisible(item)).sort((a, b) => a.y - b.y);
  if (page2Body.length > 0) {
    doc.addPage();
    const overflow: { element: QuoteLayoutElement; index: number }[] = [];
    for (const element of page2Body) {
      if (element.kind === "table" && element.tableType === "quoteInfo") drawQuoteInfoTable(element);
      else if (element.kind === "table" && element.tableType === "terms") drawTermsTable(element);
      else if (element.kind === "table") {
        const result = drawTable(element, quote.items, 0, quote.items.length);
        if (element.tableAutoRowHeight !== false && result.nextIndex < quote.items.length) overflow.push({ element, index: result.nextIndex });
      }
      else if (element.kind === "image" || element.kind === "shape") drawImageOrShape(element);
      else drawTextElement(element);
    }
    for (const { element, index } of overflow) continueTable(element, index);
  }
  doc.setPage(lastItemsPage);
  let totalsY = lastRowBottom === undefined ? totalsTop : lastRowBottom * 100 / pageHeight + 1;
  for (const element of totalsTables) {
    drawTotalsTable({ ...element, y: totalsY });
    totalsY += totalHeightPercent(element);
  }
  if (branded && closing.some(e=>e.kind === "field")) {
    if(!closing.some(e=>e.kind==="field" && !isAuthorizationElement(e) && !isSignatureElement(e))) {
      for(let i=closing.length-1;i>=0;i--) if(closing[i].kind!=="field") closing.splice(i,1);
    }
    const content = closing.filter(e => e.kind==="field" && !isAuthorizationElement(e) && !isSignatureElement(e));
    const signature = closing.filter(e => isAuthorizationElement(e) || isSignatureElement(e));
    let bottom = 89.6;
    for (const right of [false,true]) {
      let cursor=89.6;
      for (const box of content.filter(e => (e.x>=49)===right).sort((a,b)=>a.y-b.y)) {
        box.y=cursor; box.height=Math.max(box.height,measureField(box));
        cursor=box.y+box.height+0.25;
      }
      bottom=Math.max(bottom,cursor);
    }
    for (const e of signature) e.y=Math.max(e.y,bottom+0.6);
    const shift=Math.max(0,86-((lastRowBottom===undefined?40.7:totalsY)+2));
    for(const box of closing) box.y-=shift;
    const end=Math.max(...closing.map(e=>e.y+e.height));
    if ((lastRowBottom!==undefined && Math.min(...closing.map(e=>e.y)) < totalsY+0.7) || end>98) {
      doc.addPage();
      const top=Math.max(18,design.header+2);
      if (end-86+shift+top>96) {
        drawDocumentNotes(doc, closing.filter(e=>e.kind==="field").map(e=>({label:e.binding,text:fieldText(e)})),yOf(top),design.footer);
      } else {
        for (const e of closing) {
          const box={...e,y:e.y-86+shift+top};
          if (box.kind==="shape") drawImageOrShape(box); else drawTextElement(box);
        }
      }
    } else for (const e of closing) {
      if (e.kind==="shape") drawImageOrShape(e); else drawTextElement(e);
    }
  }
  if ((!branded || !layout.some(e=>e.id==="v14-notes")) && !technical && quote.showQuotationNote && quote.quotationNote?.trim()) {
    drawDocumentNotes(doc, [{ label: "Quotation note", text: quote.quotationNote }], yOf(totalsY), settings.quoteFooterHeight);
  }
  for (let page = 1; page <= doc.getNumberOfPages(); page++) { doc.setPage(page); drawBands(); }
  return { blob: doc.output("blob"), fileName: `${quote.number}-${format.toUpperCase()}.pdf` };
}

export async function createDeliveryRequestPdf(quote: Quotation, settings: WorkspaceState["settings"]): Promise<{ blob: Blob; fileName: string }> {
  const requestedItems = quote.items
    .map((item,index) => ({ item, line:index+1, quantity: quantityToBeDelivered(item) }))
    .filter(row => row.quantity > 0 && documentItem(row.item));
  if (requestedItems.length === 0) {
    throw new Error("Enter a quantity to be shipped on at least one line first.");
  }

  const { jsPDF } = await import("jspdf");
  const design = deliveryDesign(settings);
  let layout = design.layout;
  const title = deliveryTitle(settings);
  const orientation = settings.deliveryPdfOrientation === "auto" ? "portrait" : settings.deliveryPdfOrientation;
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const brandColor = settings.quoteAccentColor || "#183561";
  const imageCache = await loadAssetsIntoPdf(doc, layout, settings.quoteLogoDataUrl);
  const supplier = resolveSupplierInfo(settings, quote);

  const headerHeight = design.header;
  const footerHeight = design.footer;
  const headerScale = headerHeight / 15;
  const footerScale = footerHeight / 10;
  const xOf = (value: number) => pageWidth * value / 100;
  const yOf = (value: number) => pageHeight * value / 100;
  const wOf = (value: number) => pageWidth * value / 100;
  const hOf = (value: number) => pageHeight * value / 100;
  const yFor = (element: QuoteLayoutElement) => element.zone === "header"
    ? element.y * headerScale
    : element.zone === "footer"
      ? 100 - footerHeight + (element.y - 90) * footerScale
      : element.y;
  const heightFor = (element: QuoteLayoutElement) => element.zone === "header"
    ? element.height * headerScale
    : element.zone === "footer"
      ? element.height * footerScale
      : element.height;

  const formattedToday = new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric" }).format(new Date());
  const shipToText = cleanAddress(quote.shipTo,quote.customer) || cleanAddress(quote.billTo,quote.customer);


  const resolveBinding = (name: string, dateFormat?: QuoteLayoutElement["dateFormat"]): string => {
    const key = name.trim().toLowerCase();
    const values: Record<string, string> = {
      "quote number": quote.number,
      "quote title": quote.title,
      "customer name": quote.customer,
      "client ref. / rfq": quote.clientReference ?? "",
      "client reference": quote.clientReference ?? "",
      "rfq": quote.clientReference ?? "",
      "quickbooks quotation no.": quote.quickbooksQuoteNumber ?? "",
      "contact": quote.contact?.trim() ? "Attn. " + quote.contact.trim() : "",
      "project / rfq": quote.clientReference?.trim() || "",
      "supplier address": settings.supplierAddress?.trim() || "",
      "sales representative": [supplier.contactName, supplier.contactEmail, supplier.contactPhone].filter(Boolean).join(" / "),
      "contact details": [quote.contactEmail, quote.contactPhone].filter(Boolean).join(" / "),
      "contact email": quote.contactEmail,
      "contact phone": quote.contactPhone ?? "",
      "bill to": cleanAddress(quote.billTo,quote.customer),
      "ship to": shipToText,
      "customer address": shipToText,
      "quote date": formatDocumentDate(quote.createdAt, dateFormat),
      "delivery date": formattedToday,
      "valid until": formatDocumentDate(quote.validUntil, dateFormat),
      "prepared by": supplier.contactName,
      "supplier name": supplier.supplierName,
      "supplier contact name": supplier.contactName,
      "supplier contact phone": supplier.contactPhone,
      "supplier contact email": supplier.contactEmail,
      "supplier contact information": supplier.contactSummary,
      "page number": `Page ${doc.getCurrentPageInfo().pageNumber} of ${doc.getNumberOfPages()}`,
      "document heading": title,
      "authorized person": `${settings.quoteAuthorizedPersonLabel || "Authorized person"}: ____________________`,
      "signature": `${settings.quoteSignatureLabel || "Signature"}: ____________________`,
    };
    return values[key] ?? "";
  };

  const isVisible = (element: QuoteLayoutElement) => {
    if (isAuthorizationElement(element)) return Boolean(quote.showAuthorization);
    if (isSignatureElement(element)) return Boolean(quote.showSignature);
    if (element.kind === "table" && element.tableType !== "items") return false;
    if (element.conditional === "commercial" || element.conditional === "discount" || element.conditional === "tax") return false;
    if (element.kind !== "table" && (TECHNICAL_RESTRICTED.test(element.binding) || TECHNICAL_RESTRICTED.test(element.text))) return false;
    return true;
  };

  layout = flowRecipient(layout, e => resolveBinding(e.binding,e.dateFormat), e => {
    doc.setFont(fontName(e.fontFamily),"normal");
    doc.setFontSize(Math.max(5,Math.min(36,e.fontSize)));
    const lines = doc.splitTextToSize(resolveBinding(e.binding,e.dateFormat), Math.max(1,wOf(e.width)-2));
    return (lines.length*doc.getFontSize()*doc.getLineHeightFactor()/doc.internal.scaleFactor+1.5)*100/pageHeight;
  });
  const drawTextElement = (element: QuoteLayoutElement) => {
    const x = xOf(element.x), y = yOf(yFor(element)), w = wOf(element.width), h = hOf(heightFor(element));
    if (element.background !== "transparent") { doc.setFillColor(element.background); doc.rect(x, y, w, h, "F"); }
    const text = element.kind === "field" ? resolveBinding(element.binding, element.dateFormat) : element.text;
    if (!text) return;
    const family = fontName(element.fontFamily);
    const style = family === "times" || family === "courier" || family === "helvetica" || family === "Manrope Attached" ? (element.bold ? "bold" : "normal") : (family === "Manrope" && element.bold ? "bold" : "normal");
    doc.setFont(family, style);
    doc.setFontSize(Math.max(5, Math.min(36, element.fontSize)));
    doc.setTextColor(element.color);
    const align = element.align;
    let lines = doc.splitTextToSize(text, Math.max(1, w - 2));
    while (lines.length*doc.getFontSize()*doc.getLineHeightFactor()/doc.internal.scaleFactor>h && doc.getFontSize()>6) {
      doc.setFontSize(doc.getFontSize()-0.5);
      lines=doc.splitTextToSize(text,Math.max(1,w-2));
    }
    drawCell(doc, element, lines, x, y, w, h, Math.min(h, element.fontSize * 0.4), align);
  };

  const drawImageOrShape = (element: QuoteLayoutElement) => {
    const x = xOf(element.x), y = yOf(yFor(element)), w = wOf(element.width), h = hOf(heightFor(element));
    if (element.kind === "shape") {
      if (element.shapeType === "line") { doc.setDrawColor(element.color); doc.setLineWidth(0.25); doc.line(x, y, x + w, y); }
      else if (element.background !== "transparent") { doc.setFillColor(element.background); doc.rect(x, y, w, h, "F"); }
      return;
    }
    const key = element.imageDataUrl || element.imageUrl || (element.text.toLowerCase().includes("logo") ? settings.quoteLogoDataUrl : "");
    const data = key ? imageCache.get(key) : undefined;
    if (!data) return;
    try { doc.addImage(data, data.startsWith("data:image/jpeg") ? "JPEG" : "PNG", x, y, w, h, undefined, "FAST"); }
    catch(error) { if(element.id==="v14-banner") throw error; return; }
    if(element.id==="v14-banner") {
      // Keep the bilingual logo and hotline from the brand artwork. Typeset the delivery title in its title area.
      doc.setFillColor("#193660");
      doc.rect(x+w*.22,y+h*.57,w*.46,h*.27,"F");
      doc.setFont("Manrope","bold");
      doc.setTextColor("#ffffff");
      doc.setFontSize(h*.21*doc.internal.scaleFactor);
      const fit = w*.445 / Math.max(1,doc.getTextWidth(title));
      if (fit<1) doc.setFontSize(doc.getFontSize()*fit);
      doc.text(title,x+w*.225,y+h*.705+doc.getFontSize()*.35/doc.internal.scaleFactor);
    }
  };

  const drawDeliveryOuterEdges = (element: QuoteLayoutElement, x: number, y: number, width: number, height: number) => {
    doc.setDrawColor(quoteTableBorderColor(element));
    doc.setLineWidth(quoteTableBorderWidth(element));
    doc.line(x, y, x + width, y);
    doc.line(x, y, x, y + height);
    doc.line(x + width, y, x + width, y + height);
  };

  const drawDeliveryTable = (element: QuoteLayoutElement, startIndex: number, startLine=0) => {
    const spec = deliveryColumns();
    const keys = ["partNo","description","quantityToShip"] as const;
    const bindings = element.columnBindings ?? [];
    const columns = keys.map((binding,i) => {
      const index = bindings.indexOf(binding);
      const label = element.columns?.[index]?.trim();
      return {binding, index, label: label && !TECHNICAL_RESTRICTED.test(label) ? label : spec.columns[i], weight: spec.columnWidths[i]};
    }).sort((a,b)=>a.index-b.index);

    const x = xOf(element.x), y = yOf(element.y), width = wOf(element.width), height = hOf(element.height);
    const rawWidths = columns.map(col => Math.max(1,element.columnWidths?.[col.index] ?? col.weight));

    const widthSum = rawWidths.reduce((sum, value) => sum + value, 0);
    const widths = rawWidths.map(value => width * value / widthSum);

    doc.setFont(fontName(element.fontFamily),"bold");
    doc.setFontSize(Math.max(5.5, element.fontSize));
    const headerHeight = Math.max(13.2, 2+Math.max(...columns.map((col,i)=>doc.splitTextToSize(col.label, Math.max(1,widths[i]-3)).length))*doc.getFontSize()*doc.getLineHeightFactor()/doc.internal.scaleFactor);
    const headerBg = element.tableHeaderBackground ?? brandColor;
    doc.setFillColor(headerBg === "transparent" ? brandColor : headerBg);
    doc.rect(x, y, width, headerHeight, "F");
    const headerFont = fontName(element.fontFamily);
    doc.setFont(headerFont, headerFont === "Manrope" || headerFont === "Manrope Attached" ? "bold" : "normal");
    doc.setFontSize(Math.max(5.5, element.fontSize));
    doc.setTextColor(element.tableHeaderColor ?? "#ffffff");
    let cellX = x;
    columns.forEach((col, colIndex) => {
      const align = col.binding === "description" ? "left" : "center";

      drawCell(doc, element, doc.splitTextToSize(col.label, Math.max(1, widths[colIndex] - 3)), cellX, y, widths[colIndex], headerHeight, headerHeight * 0.68, align, 1.5);
      cellX += widths[colIndex];
    });
    doc.setDrawColor(quoteTableBorderColor(element)); doc.setLineWidth(quoteTableBorderWidth(element));
    if (element.tableShowRowBorders !== false) doc.line(x, y + headerHeight, x + width, y + headerHeight);
    if (element.tableShowColumnBorders !== false) {
      let lineX = x;
      widths.slice(0, -1).forEach(colW => { lineX += colW; doc.line(lineX, y, lineX, y + headerHeight); });
    }

    let nextIndex = startIndex, nextLine = startLine;
    let cursorY = y + headerHeight;
    const limitY = y + height;
    const lineHeightMm = Math.max(3.6, element.fontSize * 0.5);
    doc.setFont(fontName(element.fontFamily), "normal");
    doc.setFontSize(Math.max(5.5, element.fontSize));

    while (nextIndex < requestedItems.length) {
      const { item, line, quantity } = requestedItems[nextIndex];
      const values = deliveryValues(item,line,quantity);
      const cellLines: string[][] = columns.map((col,i)=> doc.splitTextToSize(values[col.binding],Math.max(1,widths[i]-3)));
      const remaining = Math.max(1,...cellLines.map(lines=>lines.length))-nextLine;
      const room = limitY-cursorY;
      const capacity = Math.floor((room-2.4)/lineHeightMm);
      if (room < 10.9 || capacity<1 || (remaining>capacity && nextIndex>startIndex)) break;
      const count = Math.min(remaining,capacity);
      const rowHeight = Math.max(10.9,count*lineHeightMm+2.4);
      doc.setFillColor(element.tableRowBackground ?? "#ffffff");

      doc.rect(x, cursorY, width, rowHeight, "F");
      doc.setTextColor(element.color);
      let rx = x;
      columns.forEach((col, colIndex) => {
        if(col.binding!=="description"){
          doc.setFillColor(element.tableAlternateRowColor ?? "#f2f2f2");
          doc.rect(rx,cursorY,widths[colIndex],rowHeight,"F");
        }
        const align = col.binding === "description" ? "left" : "center";

        const lines = cellLines[colIndex].slice(nextLine,nextLine+count);
        if (lines.length) drawCell(doc, element, lines, rx, cursorY, widths[colIndex], rowHeight, lineHeightMm + 0.6, align, 1.5);
        rx += widths[colIndex];
      });
      doc.setDrawColor(quoteTableBorderColor(element)); doc.setLineWidth(quoteTableBorderWidth(element));
      if (element.tableShowRowBorders !== false) doc.line(x, cursorY + rowHeight, x + width, cursorY + rowHeight);
      if (element.tableShowColumnBorders !== false) {
        let lineX = x;
        widths.slice(0, -1).forEach(colW => { lineX += colW; doc.line(lineX, cursorY, lineX, cursorY + rowHeight); });
      }
      cursorY += rowHeight;
      if (count<remaining) { nextLine+=count; break; }
      nextLine=0;
      nextIndex++;
    }
    if (element.tableShowOuterBorder !== false) drawDeliveryOuterEdges(element, x, y, width, Math.max(headerHeight, cursorY - y));
    return { nextIndex, nextLine, bottom: cursorY };
  };

  const headerFooter = layout.filter(element => element.zone !== "body" && element.kind !== "table" && isVisible(element));
  const drawBands = () => {
    headerFooter.forEach(element => {
      if (element.kind === "image" || element.kind === "shape") drawImageOrShape(element);
      else drawTextElement(element);
    });
  };

  doc.setProperties({ title: quote.number+" "+title, subject:quote.number });
  const body = layout.filter(element => element.zone === "body" && (!element.pageNumber || element.pageNumber === 1) && isVisible(element)).sort((a, b) => a.y - b.y);
  let overflowTable: QuoteLayoutElement | undefined;
  let nextItemIndex = 0, nextLine = 0;
  let deliveryBottom = pageHeight * 0.2;
  for (const element of body) {
    if (element.kind === "table" && element.tableType === "items") {
      const result = drawDeliveryTable({...element,height:Math.min(element.height,100-footerHeight-element.y-1)},0);
      nextLine = result.nextLine;
      nextItemIndex = result.nextIndex;
      deliveryBottom = result.bottom;
      if (nextItemIndex < requestedItems.length) overflowTable = element;
    } else if (element.kind === "image" || element.kind === "shape") drawImageOrShape(element);
    else drawTextElement(element);
  }
  if (overflowTable) {
    const top = headerHeight+2;
    while (nextItemIndex < requestedItems.length) {
      doc.addPage();
      const tablePage = { ...overflowTable, y:top, height:100-footerHeight-top-1 };
      const result = drawDeliveryTable(tablePage,nextItemIndex,nextLine);
      if(result.nextIndex===nextItemIndex && result.nextLine===nextLine) throw new Error("Increase the delivery table area to fit the items.");
      nextLine=result.nextLine;
      nextItemIndex = result.nextIndex;
      deliveryBottom = result.bottom;
    }
  }
  const deliveryBlocks: { label: string; text: string }[] = [];
  if (quote.showShipmentStatus !== false && quote.shipmentStatus?.trim()) deliveryBlocks.push({ label: "Shipment status", text: quote.shipmentStatus });
  if (quote.showDeliveryNote && quote.deliveryNote?.trim()) deliveryBlocks.push({ label: "Delivery note", text: quote.deliveryNote });
  drawDocumentNotes(doc, deliveryBlocks, deliveryBottom, footerHeight);
  for (let page = 1; page <= doc.getNumberOfPages(); page++) { doc.setPage(page); drawBands(); }
  return { blob: doc.output("blob"), fileName: `${quote.number}-delivery-request.pdf` };
}
