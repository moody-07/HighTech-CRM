import type { QuoteItem, Quotation } from "./quotes";

export interface QuoteTotals {
  costSubtotal: number;
  markupAmount: number;
  subtotal: number;
  taxAmount: number;
  total: number;
  costInQuoteCurrency: number;
}

export function quoteUnitCost(item: QuoteItem, fxRate: number): number {
  return Math.max(0, item.unitCost) * Math.max(0, fxRate);
}

export function quoteUnitPrice(item: QuoteItem, fxRate: number): number {
  return quoteUnitCost(item, fxRate) * (1 + Math.max(0, item.markupPercent) / 100);
}

export function quoteLineTotal(item: QuoteItem, fxRate: number): number {
  return quoteUnitPrice(item, fxRate) * Math.max(0, item.quantity);
}

export function calculateQuoteTotals(quote: Pick<Quotation, "items" | "fxRate" | "taxPercent">): QuoteTotals {
  const fxRate = Number.isFinite(quote.fxRate) && quote.fxRate > 0 ? quote.fxRate : 1;
  let costSubtotal = 0;
  let subtotal = 0;

  for (const item of quote.items) {
    costSubtotal += quoteUnitCost(item, fxRate) * Math.max(0, item.quantity);
    subtotal += quoteLineTotal(item, fxRate);
  }

  const taxAmount = subtotal * Math.max(0, quote.taxPercent) / 100;
  return {
    costSubtotal,
    markupAmount: subtotal - costSubtotal,
    subtotal,
    taxAmount,
    total: subtotal + taxAmount,
    costInQuoteCurrency: costSubtotal,
  };
}
