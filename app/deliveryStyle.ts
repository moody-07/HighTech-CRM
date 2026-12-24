import type { QuoteItem, QuoteLayoutElement as Box, WorkspaceState } from "@shared/quotes";
import { brandLayout } from "./quotationStyle";

type Settings = WorkspaceState["settings"];

export function deliveryTitle(settings: Settings) {
  const title = settings.deliveryDocumentHeading?.trim();
  return !title || title === "DELIVERY / TRANSPORT REQUEST" ? "DELIVERY NOTE" : title;
}

export function deliveryColumns() {
  return {
    columns: ["ITEM NO.", "DESCRIPTION", "QTY"],
    columnBindings: ["partNo", "description", "quantityToShip"],
    columnWidths: [22, 64, 14],
  };
}

// Copy only the v1.4 design properties. Never copy quote values, totals or freeform commercial text.
export function deliveryTemplate(source: Box[] = brandLayout): Box[] {
  const allowed = new Set(["banner","ref-bg","number-label","number","expiry-label","expiry",
    "rfq-label","rfq","by","by-rule","for","for-rule","seller","office","agent","client","ship",
    "attention","details","items"]);
  const result: Box[] = [];
  for (const base of brandLayout) {
    const key = base.id.slice(4);
    if (!allowed.has(key)) continue;
    const saved = source.find(e=>e.id === base.id && e.kind === base.kind) ?? base;
    const box: Box = { ...base, x:saved.x, y:saved.y, width:saved.width, height:saved.height,
      fontFamily:saved.fontFamily, fontSize:saved.fontSize, bold:saved.bold, color:saved.color,
      background:saved.background, align:saved.align, verticalAlign:saved.verticalAlign };
    if (key === "banner") box.text = "High Tech delivery";
    if (key === "expiry-label") box.text = "DELIVERY DATE";
    if (key === "expiry") box.text = box.binding = "Delivery Date";
    if (key === "ship") Object.assign(box,{x:49.5,width:43.4});
    if (key === "items") Object.assign(box, deliveryColumns(), {
      text:"Delivery items", height: Math.max(12, 89-box.y),
      tableHorizontalAlign:saved.tableHorizontalAlign, tableVerticalAlign:saved.tableVerticalAlign,
      tableHeaderColor:saved.tableHeaderColor, tableHeaderBackground:saved.tableHeaderBackground,
      tableAlternateRowColor:saved.tableAlternateRowColor, tableRowBackground:saved.tableRowBackground,
      tableBorderColor:saved.tableBorderColor, tableBorderWidth:saved.tableBorderWidth,
      tableShowRowBorders:saved.tableShowRowBorders, tableShowColumnBorders:saved.tableShowColumnBorders,
      tableShowOuterBorder:saved.tableShowOuterBorder,
    });
    result.push(box);
  }
  return result;
}

export function deliveryDesign(s: Settings) {
  return {
    layout: s.brandedDeliveryLayout ?? deliveryTemplate(s.brandedQuoteLayout),
    header: s.brandedDeliveryHeader ?? s.brandedHeaderHeight ?? 15.85,
    footer: s.brandedDeliveryFooter ?? 5,
  };
}

export function deliveryValues(item: QuoteItem, line: number, quantity: number) {
  return { partNo: item.sku?.trim() || String(line).padStart(2,"0"), description: item.description?.trim() || "", quantityToShip:String(quantity) };
}
