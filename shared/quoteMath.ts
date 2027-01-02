import type { CurrencyCode, QuoteItem, Quotation } from "./quotes";

export interface QuoteTotals {
  costSubtotal: number;
  markupAmount: number;
  subtotal: number;
  shippingTotal: number;
  taxAmount: number;
  total: number;
  costInQuoteCurrency: number;
}

export function quoteUnitCost(item: QuoteItem, fxRate: number): number {
  return Math.max(0, item.unitCost) * Math.max(0, fxRate);
}

export function quoteUnitPrice(item: QuoteItem, fxRate: number): number {
  if (typeof item.salePrice === "number" && Number.isFinite(item.salePrice)) {
    return Math.max(0, item.salePrice);
  }
  const margin = Math.min(99.999999, Math.max(-100, item.markupPercent)) / 100;
  return quoteUnitCost(item, fxRate) / (1 - margin);
}

export function quoteLineTotal(item: QuoteItem, fxRate: number): number {
  return quoteUnitPrice(item, fxRate) * Math.max(0, item.quantity);
}

export function quoteShippingTotal(item: QuoteItem): number {
  return Math.max(0, Number(item.shipCostPerUnit) || 0) * Math.max(0, item.quantity);
}

export function calculateQuoteTotals(quote: Pick<Quotation, "items" | "fxRate" | "taxPercent">): QuoteTotals {
  const fxRate = Number.isFinite(quote.fxRate) && quote.fxRate > 0 ? quote.fxRate : 1;
  let costSubtotal = 0;
  let itemSubtotal = 0;
  let taxAmount = 0;
  let shippingTotal = 0;

  for (const item of quote.items) {
    costSubtotal += quoteUnitCost(item, fxRate) * Math.max(0, item.quantity);
    const lineTotal = quoteLineTotal(item, fxRate);
    itemSubtotal += lineTotal;
    shippingTotal += quoteShippingTotal(item);
    taxAmount += lineTotal * Math.max(0, item.lineTaxPercent ?? quote.taxPercent) / 100;
  }

  const subtotal = itemSubtotal + shippingTotal;
  return {
    costSubtotal,
    markupAmount: itemSubtotal - costSubtotal,
    subtotal,
    shippingTotal,
    taxAmount,
    total: subtotal + taxAmount,
    costInQuoteCurrency: costSubtotal,
  };
}

export function quotePdfVisibility(quote: Pick<Quotation, "items" | "fxRate" | "taxPercent">): { tax: boolean; discount: boolean } {
  const fxRate = Number.isFinite(quote.fxRate) && quote.fxRate > 0 ? quote.fxRate : 1;
  const totals = calculateQuoteTotals(quote);
  const discountAmount = quote.items.reduce((sum, item) => {
    const percent = Math.max(0, item.lineDiscountPercent ?? 0);
    return sum + quoteLineTotal(item, fxRate) * percent / 100;
  }, 0);
  return { tax: totals.taxAmount > 0.005, discount: discountAmount > 0.005 };
}

export function quoteCurrencyConversionFactor(source: CurrencyCode, target: "USD" | "IQD", fxRate: number, usdToIqdRate: number): number {
  if (source === target) return 1;
  if (target === "IQD" && (!Number.isFinite(usdToIqdRate) || usdToIqdRate <= 0)) throw new Error("A valid USD-to-IQD exchange rate is required.");
  if (source === "USD") return target === "USD" ? 1 : usdToIqdRate;
  if (!Number.isFinite(fxRate) || fxRate <= 0) throw new Error("A valid quote exchange rate is required for currency conversion.");
  const quoteCurrencyToUsd = 1 / fxRate;
  return target === "USD" ? quoteCurrencyToUsd : quoteCurrencyToUsd * usdToIqdRate;
}
