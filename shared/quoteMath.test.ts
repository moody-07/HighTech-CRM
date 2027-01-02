import { describe, expect, it } from "vitest";
import { calculateQuoteTotals, quoteShippingTotal } from "./quoteMath";
import type { QuoteItem } from "./quotes";

const item = (quantity: number, shipping?: number): QuoteItem => ({
  id: "item", source: "write_in", sku: "", description: "Item",
  quantity, unitCost: 100, salePrice: 110, markupPercent: 10, shipCostPerUnit: shipping,
});

describe("quotation shipping", () => {
  it("adds per-unit shipping across quantities to the quotation total", () => {
    const first = item(3, 5);
    const totals = calculateQuoteTotals({ items: [first, item(2, 4)], fxRate: 1, taxPercent: 10 });
    expect(quoteShippingTotal(first)).toBe(15);
    expect(totals.markupAmount).toBeCloseTo(50);
    expect(totals.shippingTotal).toBe(23);
    expect(totals.subtotal).toBeCloseTo(573);
    expect(totals.taxAmount).toBeCloseTo(55);
    expect(totals.total).toBeCloseTo(628);
  });
  it("subtracts the line discount once after shipping and tax", () => {
    const line = { ...item(2, 4), lineDiscountPercent: 10 };
    const totals = calculateQuoteTotals({ items: [line], fxRate: 1, taxPercent: 5 });
    expect(totals).toMatchObject({ subtotal: 228, taxAmount: 11, discountAmount: 22, total: 217 });
  });
  it("treats missing and negative shipping as zero", () => {
    expect(quoteShippingTotal(item(2))).toBe(0);
    expect(quoteShippingTotal(item(2, -5))).toBe(0);
  });
});
