import { describe, expect, it } from "vitest";
import { calculateQuoteTotals, quoteCurrencyConversionFactor, quoteLineTotal, quotePdfVisibility, quoteUnitPrice } from "../shared/quoteMath";
import { cloneDefaultWorkspaceState, normalizeWorkspaceState, returnShippedQuantity, type QuoteItem, type WorkspaceState } from "../shared/quotes";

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

  it("uses a manually entered sale unit price for line and quote totals", () => {
    const manualPrice = { ...item, salePrice: 300 };
    expect(quoteUnitPrice(manualPrice, 2)).toBe(300);
    expect(quoteLineTotal(manualPrice, 2)).toBe(900);
    const totals = calculateQuoteTotals({ items: [manualPrice], fxRate: 2, taxPercent: 0 });
    expect(totals.costSubtotal).toBe(600);
    expect(totals.subtotal).toBe(900);
    expect(totals.markupAmount).toBe(300);
  });

  it("uses line tax overrides and the quote tax for lines without an override", () => {
    const first = { ...item, quantity: 1, lineTaxPercent: 5 };
    const second = { ...item, id: "item-2", quantity: 1 };
    const totals = calculateQuoteTotals({ items: [first, second], fxRate: 1, taxPercent: 10 });
    expect(totals.subtotal).toBe(250);
    expect(totals.taxAmount).toBe(18.75);
    expect(totals.total).toBe(268.75);
  });

  it("reports tax and discount columns only when their computed amounts are non-zero", () => {
    expect(quotePdfVisibility({ items: [item], fxRate: 1, taxPercent: 0 })).toEqual({ tax: false, discount: false });
    expect(quotePdfVisibility({ items: [{ ...item, lineDiscountPercent: 10, lineTaxPercent: 5 }], fxRate: 1, taxPercent: 0 })).toEqual({ tax: true, discount: true });
    expect(quotePdfVisibility({ items: [{ ...item, quantity: 0, lineDiscountPercent: 10, lineTaxPercent: 5 }], fxRate: 1, taxPercent: 0 })).toEqual({ tax: false, discount: false });
  });

  it("converts quote-currency amounts using saved quote FX and a separate per-quote USD-to-IQD rate", () => {
    expect(quoteCurrencyConversionFactor("USD", "IQD", 1, 1310)).toBe(1310);
    expect(quoteCurrencyConversionFactor("USD", "IQD", 1, 1450)).toBe(1450);
    expect(quoteCurrencyConversionFactor("IQD", "USD", 1310, 1310)).toBeCloseTo(1 / 1310);
    expect(quoteCurrencyConversionFactor("IQD", "USD", 1310, 1450)).toBeCloseTo(1 / 1310);
    expect(quoteCurrencyConversionFactor("EUR", "IQD", 0.92, 1450)).toBeCloseTo(1450 / 0.92);
    expect(() => quoteCurrencyConversionFactor("USD", "IQD", 1, 0)).toThrow("valid USD-to-IQD exchange rate");
  });

  it("migrates legacy workspace USD-to-IQD rates onto quotations and removes the global setting", () => {
    const legacyState = JSON.parse(JSON.stringify(cloneDefaultWorkspaceState())) as {
      settings: Record<string, unknown>;
      quotations: Array<Record<string, unknown>>;
    };
    legacyState.settings.quoteIqdExchangeRate = 1425;
    legacyState.quotations = [
      { id: "q-usd", number: "HTG-QTN-2026-001", title: "USD Quote", currency: "USD", fxRate: 1, items: [], timeline: [] },
      { id: "q-iqd", number: "HTG-QTN-2026-002", title: "IQD Quote", currency: "IQD", fxRate: 1310, items: [], timeline: [] },
    ];

    const migrated = normalizeWorkspaceState(legacyState as unknown as Partial<WorkspaceState>);
    const usdQuote = migrated.quotations.find(quotation => quotation.currency === "USD");
    const iqdQuote = migrated.quotations.find(quotation => quotation.currency === "IQD");
    expect(usdQuote?.usdToIqdRate).toBe(1425);
    expect(iqdQuote?.usdToIqdRate).toBe(1310);
    expect(migrated.settings).not.toHaveProperty("quoteIqdExchangeRate");
  });

  it("migrates saved High Tech quotation totals into an independent totals table", () => {
    const legacyState = JSON.parse(JSON.stringify(cloneDefaultWorkspaceState())) as WorkspaceState;
    const itemTable = legacyState.settings.quoteLayout.find(element => element.id === "htg-products");
    expect(itemTable?.kind).toBe("table");
    if (!itemTable || itemTable.kind !== "table") throw new Error("Expected the default High Tech item table");
    itemTable.totalRows = ["subtotal", "discount", "tax", "grandTotal"];
    delete itemTable.tableType;
    delete itemTable.columnBindings;
    legacyState.settings.quoteLayout = legacyState.settings.quoteLayout.filter(element => element.id !== "htg-totals");
    legacyState.settings.quoteLayout.push({
      ...itemTable,
      id: "htg-subtotal",
      kind: "field",
      text: "Subtotal",
      binding: "Subtotal",
    });

    const migrated = normalizeWorkspaceState(legacyState);
    const migratedTable = migrated.settings.quoteLayout.find(element => element.id === "htg-products");
    expect(migratedTable?.kind === "table" ? migratedTable.totalRows : undefined).toBeUndefined();
    expect(migratedTable?.kind === "table" ? migratedTable.tableType : undefined).toBe("items");
    const totalsTable = migrated.settings.quoteLayout.find(element => element.kind === "table" && element.tableType === "totals");
    expect(totalsTable?.kind === "table" ? totalsTable.totalRows : undefined).toEqual(["subtotal", "discount", "tax", "grandTotal"]);
    expect(migrated.settings.quoteLayout.some(element => element.id === "htg-subtotal")).toBe(false);
  });

  it("does not recreate a totals table removed from a current layout", () => {
    const currentState = cloneDefaultWorkspaceState();
    currentState.settings.quoteLayout = currentState.settings.quoteLayout.filter(element => element.id !== "htg-totals");
    const normalized = normalizeWorkspaceState(currentState);
    expect(normalized.settings.quoteLayout.some(element => element.kind === "table" && element.tableType === "totals")).toBe(false);
  });

  it("keeps quote pricing and totals independent from the per-quote USD-to-IQD PDF rate", () => {
    const quote = { items: [item], currency: "IQD" as const, fxRate: 1310, usdToIqdRate: 1310, taxPercent: 0 };
    const changedPdfRate = { ...quote, usdToIqdRate: 1450 };
    expect(quoteCurrencyConversionFactor(quote.currency, "USD", quote.fxRate, quote.usdToIqdRate)).toBeCloseTo(1 / 1310);
    expect(quoteCurrencyConversionFactor(changedPdfRate.currency, "USD", changedPdfRate.fxRate, changedPdfRate.usdToIqdRate)).toBeCloseTo(1 / 1310);
    expect(calculateQuoteTotals(changedPdfRate)).toEqual(calculateQuoteTotals(quote));
    expect(quoteUnitPrice(item, changedPdfRate.fxRate)).toBe(quoteUnitPrice(item, quote.fxRate));
  });

  it("falls back to a 1:1 FX rate for invalid rates", () => {
    expect(calculateQuoteTotals({ items: [item], fxRate: 0, taxPercent: 0 }).total).toBe(375);
  });

  it("reduces shipped quantity on return, tracks return history, and clamps to shipped quantity", () => {
    const shipped = { ...item, quantityShipped: 2, quantityReturned: 1 };
    const result = returnShippedQuantity(shipped, 5);
    expect(result.returnedQuantity).toBe(2);
    expect(result.item.quantityShipped).toBe(0);
    expect(result.item.quantityReturned).toBe(3);
    expect(returnShippedQuantity(shipped, -1)).toEqual({ item: shipped, returnedQuantity: 0 });
  });
});
