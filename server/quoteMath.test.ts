import { describe, expect, it } from "vitest";
import { calculateQuoteTotals, quoteLineTotal, quoteUnitPrice } from "../shared/quoteMath";
import type { QuoteItem } from "../shared/quotes";

const item: QuoteItem = {
  id: "item-1",
  source: "write_in",
  sku: "TEST-1",
  description: "Test item",
  quantity: 3,
  unitCost: 100,
  markupPercent: 25,
};

describe("quote calculator", () => {
  it("applies the quote FX rate before markup and quantity", () => {
    expect(quoteUnitPrice(item, 2)).toBe(250);
    expect(quoteLineTotal(item, 2)).toBe(750);
  });

  it("calculates cost, markup, tax, and grand total", () => {
    const totals = calculateQuoteTotals({ items: [item], fxRate: 2, taxPercent: 10 });
    expect(totals).toEqual({
      costSubtotal: 600,
      markupAmount: 150,
      subtotal: 750,
      taxAmount: 75,
      total: 825,
      costInQuoteCurrency: 600,
    });
  });

  it("falls back to a 1:1 FX rate for invalid rates", () => {
    expect(calculateQuoteTotals({ items: [item], fxRate: 0, taxPercent: 0 }).total).toBe(375);
  });
});
