import type { QuoteItem, Quotation } from "./quotes";

export function isSoftware(item: QuoteItem) {
  if (item.productKind && item.productKind !== "auto") return item.productKind === "software";
  return /\b(?:software|licen[cs]es?|subscriptions?|saas|microsoft 365|office 365|m365|renewals?|perpetual|xpcodl)\b|برمجيات|رخصة|اشتراك/i.test([item.sku,item.description,item.unit].join(" "));
}

export function documentItem(i: QuoteItem) {
  return Boolean(i.description?.trim() || i.sku?.trim() || i.unitCost || i.salePrice || i.providerUnitCost || i.shipCostPerUnit);
}

export function warrantyLine(quote: Quotation, item: QuoteItem, enabled: boolean) {
  const term = item.warranty?.trim();
  return (quote.showItemWarranty ?? enabled) && !isSoftware(item) && term ? "Warranty: " + term : "";
}

export function contentLines(value?:string|null) {
  return (value??"").split(/\r?\n/).map(line=>line.trim()).filter(Boolean).join("\n");
}
