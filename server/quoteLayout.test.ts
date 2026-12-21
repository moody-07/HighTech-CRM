import { describe, expect, it } from "vitest";
import {
  areQuotationAddressesSame,
  cloneDefaultWorkspaceState,
  groupQuoteLayoutElements,
  HIGH_TECH_GROUP_DELIVERY_LAYOUT,
  moveQuoteLayoutElements,
  normalizeWorkspaceState,
  reorderQuoteLayoutColumns,
  ungroupQuoteLayoutElements,
  type QuoteLayoutElement,
} from "../shared/quotes";

const element = (id: string, x: number, y: number, width = 10, height = 10): QuoteLayoutElement => ({
  id, kind: "text", zone: "body", x, y, width, height, text: id, binding: "", fontFamily: "Manrope", fontSize: 10,
  color: "#183561", background: "transparent", bold: false, align: "left",
});

describe("quotation designer groups", () => {
  it("groups selected objects and ungroups the complete group from one selected member", () => {
    const original = [element("a", 10, 10), element("b", 30, 20), element("c", 60, 30)];
    const grouped = groupQuoteLayoutElements(original, ["a", "b"], "g1");
    expect(grouped.map(item => item.groupId ?? null)).toEqual(["g1", "g1", null]);
    expect(ungroupQuoteLayoutElements(grouped, ["a"]).map(item => item.groupId ?? null)).toEqual([null, null, null]);
  });

  it("moves all members of a selected group by the same offset and leaves other objects in place", () => {
    const original = [
      { ...element("a", 10, 15), groupId: "g1" },
      { ...element("b", 35, 25), groupId: "g1" },
      element("c", 60, 50),
    ];
    const moved = moveQuoteLayoutElements(original, ["a"], 5, -3);
    expect(moved.map(item => [item.x, item.y])).toEqual([[15, 12], [40, 22], [60, 50]]);
  });

  it("clamps grouped movement to keep every object inside the page canvas", () => {
    const original = [
      { ...element("a", 85, 15), groupId: "g1" },
      { ...element("b", 65, 20, 20, 15), groupId: "g1" },
    ];
    const moved = moveQuoteLayoutElements(original, ["a"], 20, 90);
    expect(moved.map(item => [item.x, item.y])).toEqual([[90, 80], [70, 85]]);
    expect(moved.every(item => item.x >= 0 && item.y >= 0 && item.x + item.width <= 100 && item.y + item.height <= 100)).toBe(true);
  });
});

describe("table column reordering and delivery note layout", () => {
  it("reorders columns, columnWidths, and columnBindings in lockstep", () => {
    const table: QuoteLayoutElement = {
      ...element("items", 8, 40, 84, 30),
      kind: "table",
      tableType: "items",
      columns: ["NO.", "DESCRIPTION", "QTY", "UNIT PRICE"],
      columnWidths: [8, 48, 14, 30],
      columnBindings: ["number", "description", "quantity", "unitPrice"],
    };
    const moved = reorderQuoteLayoutColumns(table, 2, 1);
    expect(moved.columns).toEqual(["NO.", "QTY", "DESCRIPTION", "UNIT PRICE"]);
    expect(moved.columnWidths).toEqual([8, 14, 48, 30]);
    expect(moved.columnBindings).toEqual(["number", "quantity", "description", "unitPrice"]);
  });

  it("provides a price-free High Tech delivery layout with description, qty to ship, and supplier contact info", () => {
    const itemsTable = HIGH_TECH_GROUP_DELIVERY_LAYOUT.find(el => el.kind === "table" && el.tableType === "items");
    expect(itemsTable?.columnBindings).toEqual(["description", "quantityToShip"]);
    expect(HIGH_TECH_GROUP_DELIVERY_LAYOUT.some(el => el.kind === "table" && el.tableType === "totals")).toBe(false);
    expect(HIGH_TECH_GROUP_DELIVERY_LAYOUT.some(el => el.kind === "field" && el.binding === "Supplier Contact Information")).toBe(true);
  });
});

describe("quotation address and quote-information layouts", () => {
  it("matches addresses after trimming, collapsing whitespace, and ignoring case", () => {
    expect(areQuotationAddressesSame("  High Tech   Group\nErbil, Iraq ", "high tech group Erbil, IRAQ")).toBe(true);
    expect(areQuotationAddressesSame("High Tech Group, Erbil", "High Tech Group, Baghdad")).toBe(false);
  });

  it("migrates legacy quote-detail text boxes into an editable table and pairs address fields", () => {
    const defaults = cloneDefaultWorkspaceState();
    const legacyMetadataIds = new Set(["htg-label-number", "htg-value-number", "htg-label-date", "htg-value-date", "htg-label-valid", "htg-value-valid", "htg-label-sales", "htg-value-sales"]);
    const legacyLayout = defaults.settings.quoteLayout.filter(item => item.id !== "htg-quote-info").map(item => item.id === "htg-ship-to" ? { ...item, x: 65, y: 50 } : item);
    for (const id of legacyMetadataIds) legacyLayout.push({ ...element(id, 53.5, 25.7), kind: "text" });
    const migrated = normalizeWorkspaceState({ settings: { ...defaults.settings, quoteLayout: legacyLayout } });
    const infoTable = migrated.settings.quoteLayout.find(item => item.id === "htg-quote-info");
    const billTo = migrated.settings.quoteLayout.find(item => item.id === "htg-bill-to");
    const shipTo = migrated.settings.quoteLayout.find(item => item.id === "htg-ship-to");

    expect(infoTable?.kind).toBe("table");
    expect(infoTable?.tableType).toBe("quoteInfo");
    expect(infoTable?.quoteInfoRows).toEqual(["quoteNumber", "quoteDate", "validUntil", "preparedBy"]);
    expect(migrated.settings.quoteLayout.some(item => legacyMetadataIds.has(item.id))).toBe(false);
    expect(billTo?.kind).toBe("field");
    expect(billTo?.binding).toBe("Bill To");
    expect(shipTo?.kind).toBe("field");
    expect(shipTo?.binding).toBe("Ship To");
    expect(shipTo?.x).toBe(29.3);
    expect(shipTo?.y).toBe(billTo?.y);
  });
});
