"use client";

import { deliveryColumns } from "./deliveryStyle";
import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from "react";
import { ArrowLeft, ArrowRight, Copy, FileText, Image as ImageIcon, Plus, Redo2, Square, Table2, Trash2, Type, Undo2 } from "lucide-react";
import {
  groupQuoteLayoutElements,
  moveQuoteLayoutElements,
  reorderQuoteLayoutColumns,
  quoteTableBorderColor,
  quoteTableBorderWidth,
  type QuoteInfoRow,
  type QuoteLayoutElement,
  type QuoteTermRow,
  type QuoteTotalRow,
  ungroupQuoteLayoutElements,
} from "@shared/quotes";

const QUOTATION_FIELD_OPTIONS = [
  "Project / RFQ", "Supplier Address", "Supplier Registration", "Sales Representative", "Contact Details", "Delivery Lead Time", "Warranty", "Additional Notes",
  "Quote Number", "Client ref. / RFQ", "QuickBooks quotation no.", "Quote Title", "Customer Name", "Contact", "Contact Email", "Contact Phone", "Payment Terms", "Bill To", "Ship To",
  "Quote Date", "Valid Until", "Delivery Date", "Currency", "Exchange Rate", "USD to IQD Rate", "Subtotal", "Discount Total", "Tax Total", "Grand Total", "Prepared By",
  "Supplier Name", "Supplier Contact Name", "Supplier Contact Phone", "Supplier Contact Email", "Supplier Contact Information",
  "Datasheet", "Page Number", "Document Heading", "Authorized Person", "Signature",
];

const DELIVERY_FIELD_OPTIONS = [
  "Supplier Address", "Sales Representative", "Project / RFQ", "Contact Details",
  "Document Heading", "Quote Number", "Client ref. / RFQ", "QuickBooks quotation no.", "Quote Title", "Delivery Date", "Quote Date", "Prepared By",
  "Customer Name", "Contact", "Contact Email", "Contact Phone", "Bill To", "Ship To",
  "Supplier Name", "Supplier Contact Name", "Supplier Contact Phone", "Supplier Contact Email", "Supplier Contact Information",
  "Page Number", "Authorized Person", "Signature",
];

const QUOTATION_ITEM_COLUMN_OPTIONS = [
  { key: "number", label: "Line number" }, { key: "description", label: "Description" }, { key: "partNo", label: "Part number / SKU" },
  { key: "quantity", label: "Quantity" }, { key: "unit", label: "Unit" }, { key: "availability", label: "Availability" }, { key: "warranty", label: "Warranty" },
  { key: "unitPrice", label: "Unit price" }, { key: "amount", label: "Line amount" }, { key: "discount", label: "Discount" }, { key: "tax", label: "Tax" },
  { key: "supplier", label: "Supplier information" }, { key: "datasheet", label: "Datasheet link" }, { key: "unitCost", label: "Cost" }, { key: "markup", label: "Markup" },
  { key: "quantityToShip", label: "Qty to be shipped" }, { key: "quantityShipped", label: "Qty shipped" }, { key: "quantityInvoiced", label: "Qty invoiced" },
];

const DELIVERY_ITEM_COLUMN_OPTIONS = [

  { key: "description", label: "Description" },
  { key: "partNo", label: "Part number / SKU" },
  { key: "quantityToShip", label: "Qty to be shipped" },

];

const TOTAL_ROW_OPTIONS: Array<{ key: QuoteTotalRow; label: string }> = [
  { key: "costSubtotal", label: "Cost subtotal" }, { key: "markupAmount", label: "Markup amount" },
  { key: "subtotal", label: "Subtotal" }, { key: "discount", label: "Discount" }, { key: "tax", label: "Tax" }, { key: "grandTotal", label: "Grand total" },
];

const QUOTE_INFO_OPTIONS: Array<{ key: QuoteInfoRow; label: string }> = [
  { key: "quoteNumber", label: "Quotation number" }, { key: "quoteDate", label: "Date" }, { key: "validUntil", label: "Valid until" }, { key: "preparedBy", label: "Sales contact" },
  { key: "clientReference", label: "Client ref. / RFQ" }, { key: "quickbooksQuoteNumber", label: "QuickBooks quotation no." }, { key: "currency", label: "Currency" }, { key: "exchangeRate", label: "Exchange rate" },
];

const FONTS = ["Manrope", "Manrope SemiBold", "Manrope Medium", "Manrope Light", "Manrope Attached", "Manrope Attached Medium", "Manrope Attached SemiBold", "Manrope Attached Light", "helvetica", "times", "courier"];

type DesignerElement = QuoteLayoutElement;
function tableAlignment(element: DesignerElement) {
  return {
    textAlign: element.tableHorizontalAlign,
    alignItems: element.tableVerticalAlign === "top" ? "start" : element.tableVerticalAlign === "bottom" ? "end" : element.tableVerticalAlign === "middle" ? "center" : undefined,
  };
}
function styledPreview(text: string, element: DesignerElement) {
  const styles = (element.textStyles ?? []).filter(style => style.text);
  if (!styles.length) return text;
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    let index = -1;
    let match: typeof styles[number] | undefined;
    for (const style of styles) {
      const at = text.indexOf(style.text, cursor);
      if (at >= 0 && (index < 0 || at < index)) { index = at; match = style; }
    }
    if (index < 0 || !match) { parts.push(text.slice(cursor)); break; }
    if (index > cursor) parts.push(text.slice(cursor, index));
    parts.push(<span key={index} style={{ color: match.color, fontWeight: match.bold === undefined ? undefined : match.bold ? 700 : 400 }}>{match.text}</span>);
    cursor = index + match.text.length;
  }
  return parts;
}

type DesignerSnapshot = { elements: DesignerElement[]; headerHeight: number; footerHeight: number };
type MarqueeRectangle = { left: number; top: number; width: number; height: number };

const snapshot = (elements: DesignerElement[], headerHeight: number, footerHeight: number): DesignerSnapshot =>
  JSON.parse(JSON.stringify({ elements, headerHeight, footerHeight })) as DesignerSnapshot;
const sameSnapshot = (first: DesignerSnapshot, second: DesignerSnapshot) => JSON.stringify(first) === JSON.stringify(second);

function makeElement(
  kind: DesignerElement["kind"],
  zone: DesignerElement["zone"],
  index: number,
  pageNumber: number,
  mode: "quotation" | "delivery",
): DesignerElement {
  const id = `el-${Date.now()}-${index}`;
  const isDelivery = mode === "delivery";
  return {
    id, kind, zone, x: 8 + (index % 3) * 8, y: 8 + (index % 4) * 9,
    width: kind === "table" ? 86 : 38, height: kind === "table" ? 35 : kind === "shape" ? 8 : 6,
    text: kind === "text" ? "New text" : kind === "table" ? (isDelivery ? "Delivery items" : "Quotation items") : kind === "image" ? "Image" : kind === "shape" ? "Rectangle" : "Customer Name",
    binding: kind === "field" ? "Customer Name" : "", fontFamily: "Manrope", fontSize: 10, color: "#183561",
    background: kind === "shape" ? "#f2f2f2" : "transparent", bold: false, align: "left", pageNumber,
    ...(kind === "table"
      ? isDelivery
        ? { tableType: "items" as const, ...deliveryColumns(), tableHeaderBackground: "#B1B3B6", tableHeaderColor: "#ffffff", tableRowBackground: "#ffffff", tableAlternateRowColor: "#f2f2f2", tableVerticalAlign: "middle" as const, tableBorderColor: "#B1B3B6", tableShowOuterBorder:false, tableShowColumnBorders:false }
        : { tableType: "items" as const, columns: ["Description", "Quantity", "Unit Price", "Amount"], columnWidths: [45, 15, 20, 20], columnBindings: ["description", "quantity", "unitPrice", "amount"], tableHeaderBackground: "#183561", tableHeaderColor: "#ffffff", tableRowBackground: "#ffffff", tableAlternateRowColor: "#f2f2f2", tableBorderColor: "#c9cacc" }
      : {}),
    ...(kind === "shape" ? { shapeType: "rectangle" as const } : {}),
  };
}

export default function RdlQuotationDesigner({
  mode = "quotation",
  deliveryHeading = "DELIVERY NOTE",
  elements,
  onChangeAction,
  orientation = "portrait",
  headerHeight,
  footerHeight,
  onBandHeightsChangeAction,
  disabled = false,
  onApplyHighTechTemplateAction,
  onCopyFromQuotationAction,
}: {
  mode?: "quotation" | "delivery";
  deliveryHeading?: string;
  elements: DesignerElement[];
  onChangeAction: (elements: DesignerElement[]) => void;
  orientation: "auto" | "portrait" | "landscape";
  headerHeight: number;
  footerHeight: number;
  onBandHeightsChangeAction: (headerHeight: number, footerHeight: number) => void;
  disabled?: boolean;
  onApplyHighTechTemplateAction?: () => void;
  onCopyFromQuotationAction?: () => void;
}) {
  const isDelivery = mode === "delivery";
  const fieldOptions = isDelivery ? DELIVERY_FIELD_OPTIONS : QUOTATION_FIELD_OPTIONS;
  const itemColumnOptions = isDelivery ? DELIVERY_ITEM_COLUMN_OPTIONS : QUOTATION_ITEM_COLUMN_OPTIONS;

  const [selectedIds, setSelectedIds] = useState<string[]>(elements[0]?.id ? [elements[0].id] : []);
  const [activeZone, setActiveZone] = useState<DesignerElement["zone"]>("body");
  const [activePage, setActivePage] = useState(1);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [marqueeRectangle, setMarqueeRectangle] = useState<MarqueeRectangle | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const marqueeListeners = useRef<{ move: (event: globalThis.PointerEvent) => void; up: () => void } | null>(null);
  const bandEditStart = useRef<DesignerSnapshot | null>(null);
  const historyRef = useRef<{ past: DesignerSnapshot[]; future: DesignerSnapshot[]; current: DesignerSnapshot }>({
    past: [],
    future: [],
    current: snapshot(elements, headerHeight, footerHeight),
  });
  const selected = selectedIds.length === 1 ? elements.find(element => element.id === selectedIds[0]) ?? null : null;
  const hasGroupedSelection = selectedIds.some(id => elements.some(element => element.id === id && element.groupId));
  const pageOrientation = orientation === "auto" ? "portrait" : orientation;
  const pageElements = elements.filter(element => element.zone !== "body" || (element.pageNumber ?? 1) === activePage);

  useEffect(() => {
    const incoming = snapshot(elements, headerHeight, footerHeight);
    if (!sameSnapshot(historyRef.current.current, incoming)) {
      historyRef.current = { past: [], future: [], current: incoming };
      setHistoryVersion(version => version + 1);
    }
  }, [elements, headerHeight, footerHeight]);

  useEffect(() => () => {
    if (!marqueeListeners.current) return;
    window.removeEventListener("pointermove", marqueeListeners.current.move);
    window.removeEventListener("pointerup", marqueeListeners.current.up);
  }, []);

  const commit = (nextElements: DesignerElement[], nextHeaderHeight = headerHeight, nextFooterHeight = footerHeight, recordHistory = true) => {
    const history = historyRef.current;
    const next = snapshot(nextElements, nextHeaderHeight, nextFooterHeight);
    if (recordHistory && !sameSnapshot(history.current, next)) {
      history.past = [...history.past.slice(-99), snapshot(history.current.elements, history.current.headerHeight, history.current.footerHeight)];
      history.future = [];
    }
    history.current = next;
    onChangeAction(nextElements);
    if (nextHeaderHeight !== headerHeight || nextFooterHeight !== footerHeight) onBandHeightsChangeAction(nextHeaderHeight, nextFooterHeight);
    setHistoryVersion(version => version + 1);
  };

  const finishTransientEdit = (startingSnapshot: DesignerSnapshot) => {
    const history = historyRef.current;
    if (sameSnapshot(startingSnapshot, history.current)) return;
    history.past = [...history.past.slice(-99), snapshot(startingSnapshot.elements, startingSnapshot.headerHeight, startingSnapshot.footerHeight)];
    history.future = [];
    setHistoryVersion(version => version + 1);
  };
  const beginBandEdit = () => {
    if (!bandEditStart.current) bandEditStart.current = snapshot(historyRef.current.current.elements, historyRef.current.current.headerHeight, historyRef.current.current.footerHeight);
  };
  const finishBandEdit = () => {
    if (!bandEditStart.current) return;
    finishTransientEdit(bandEditStart.current);
    bandEditStart.current = null;
  };
  const undo = () => {
    const history = historyRef.current;
    const previous = history.past.pop();
    if (!previous) return;
    history.future.push(snapshot(history.current.elements, history.current.headerHeight, history.current.footerHeight));
    history.current = previous;
    onChangeAction(previous.elements);
    onBandHeightsChangeAction(previous.headerHeight, previous.footerHeight);
    setHistoryVersion(version => version + 1);
  };
  const redo = () => {
    const history = historyRef.current;
    const next = history.future.pop();
    if (!next) return;
    history.past.push(snapshot(history.current.elements, history.current.headerHeight, history.current.footerHeight));
    history.current = next;
    onChangeAction(next.elements);
    onBandHeightsChangeAction(next.headerHeight, next.footerHeight);
    setHistoryVersion(version => version + 1);
  };

  const update = (id: string, patch: Partial<DesignerElement>, recordHistory = true) =>
    commit(elements.map(element => element.id === id ? { ...element, ...patch } : element), headerHeight, footerHeight, recordHistory);

  const reorderColumns = (element: DesignerElement, fromIndex: number, toIndex: number) => {
    const reordered = reorderQuoteLayoutColumns(element, fromIndex, toIndex);
    update(element.id, {
      columns: reordered.columns,
      columnWidths: reordered.columnWidths,
      columnBindings: reordered.columnBindings,
    });
  };

  const add = (kind: DesignerElement["kind"]) => {
    const element = makeElement(kind, kind === "table" ? "body" : activeZone, elements.length, activePage, mode);
    commit([...elements, element]);
    setSelectedIds([element.id]);
  };

  const addTotalsTable = () => {
    const element = makeElement("table", "body", elements.length, activePage, mode);
    element.id = `totals-${Date.now()}-${elements.length}`;
    element.tableType = "totals";
    element.text = "Quotation totals";
    element.x = 54; element.y = 80; element.width = 38; element.height = 10;
    element.columns = ["Label", "Amount"]; element.columnWidths = [70, 30]; element.columnBindings = ["label", "value"];
    element.totalRows = ["subtotal", "discount", "tax", "grandTotal"];
    element.tableTotalsBackground = "#ffffff"; element.tableTotalsTextColor = "#6b6e73";
    commit([...elements, element]);
    setSelectedIds([element.id]);
  };

  const addQuoteInfoTable = () => {
    const element = makeElement("table", "body", elements.length, activePage, mode);
    element.id = `quote-info-${Date.now()}-${elements.length}`;
    element.tableType = "quoteInfo";
    element.text = isDelivery ? "Delivery details" : "Quotation details";
    element.x = 53; element.y = 25; element.width = 38; element.height = 16;
    element.columns = ["Field", "Value"]; element.columnWidths = [42, 58]; element.columnBindings = ["label", "value"];
    element.quoteInfoRows = isDelivery ? ["quoteNumber", "quoteDate", "preparedBy"] : ["quoteNumber", "quoteDate", "validUntil", "preparedBy"];
    element.tableTotalsBackground = "#f2f2f2"; element.tableTotalsTextColor = "#0f4ba3";
    commit([...elements, element]);
    setSelectedIds([element.id]);
  };

  const addTermsTable = () => {
    const element = makeElement("table", "body", elements.length, activePage, mode);
    element.id = `terms-${Date.now()}-${elements.length}`;
    element.tableType = "terms";
    element.text = "Terms & Conditions";
    element.x = 9.5; element.y = 18.2; element.width = 82; element.height = 27;
    element.fontSize = 8.2; element.color = "#30343b"; element.background = "#ffffff";
    element.columns = ["No.", "Terms & Conditions"]; element.columnWidths = [10, 90]; element.columnBindings = ["label", "text"];
    element.termsRows = [
      { id: "validity", label: "1", text: "Validity: This quotation is valid through the expiry date shown on page one." },
      { id: "payment", label: "2", text: "Payment:", binding: "Payment Terms" },
      { id: "delivery", label: "3", text: "Delivery: Delivery timing follows the availability stated in the table." },
    ];
    element.tableHeaderBackground = "#183561"; element.tableHeaderColor = "#ffffff";
    element.tableRowBackground = "#ffffff"; element.tableAlternateRowColor = "#f2f2f2"; element.tableBorderColor = "#c9cacc";
    element.tableShowOuterBorder = true; element.tableShowRowBorders = true; element.tableShowColumnBorders = true;
    commit([...elements, element]);
    setSelectedIds([element.id]);
  };

  const applyTemplate = () => {
    onApplyHighTechTemplateAction?.();
    setSelectedIds([]); setActivePage(1);

  };

  const remove = () => {
    if (selectedIds.length === 0) return;
    const removeIds = new Set(selectedIds);
    commit(elements.filter(element => !removeIds.has(element.id)));
    setSelectedIds([]);
  };

  const groupSelection = () => {
    if (selectedIds.length < 2) return;
    const groupId = `group-${Date.now()}`;
    commit(groupQuoteLayoutElements(elements, selectedIds, groupId));
  };
  const ungroupSelection = () => {
    if (!hasGroupedSelection) return;
    commit(ungroupQuoteLayoutElements(elements, selectedIds));
  };
  const imageUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !selected) return;
    if (file.size > 1024 * 1024) { event.target.value = ""; return; }
    const reader = new FileReader();
    reader.onload = () => update(selected.id, { imageDataUrl: String(reader.result ?? ""), imageUrl: undefined });
    reader.readAsDataURL(file);
    event.target.value = "";
  };

  const startMove = (event: PointerEvent<HTMLElement>, element: DesignerElement, resize = false) => {
    if (disabled || event.button !== 0) return;
    event.stopPropagation();
    const elementIds = element.groupId ? elements.filter(item => item.groupId === element.groupId).map(item => item.id) : [element.id];
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    const alreadySelected = elementIds.every(id => selectedIds.includes(id));
    const nextSelection = additive
      ? alreadySelected ? selectedIds.filter(id => !elementIds.includes(id)) : [...new Set([...selectedIds, ...elementIds])]
      : elementIds.some(id => selectedIds.includes(id)) ? selectedIds : elementIds;
    setSelectedIds(nextSelection);
    if (!nextSelection.includes(element.id)) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const startingSnapshot = snapshot(historyRef.current.current.elements, historyRef.current.current.headerHeight, historyRef.current.current.footerHeight);
    const startX = event.clientX, startY = event.clientY, originalX = element.x, originalY = element.y, originalWidth = element.width, originalHeight = element.height;
    const move = (pointer: globalThis.PointerEvent) => {
      const dx = (pointer.clientX - startX) / rect.width * 100;
      const dy = (pointer.clientY - startY) / rect.height * 100;
      if (resize) {
        const patch = { width: Math.max(2, Math.min(100 - originalX, originalWidth + dx)), height: Math.max(1, Math.min(100 - originalY, originalHeight + dy)) };
        commit(elements.map(item => item.id === element.id ? { ...item, ...patch } : item), headerHeight, footerHeight, false);
        return;
      }
      commit(moveQuoteLayoutElements(elements, nextSelection, dx, dy), headerHeight, footerHeight, false);
    };
    const done = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", done); finishTransientEdit(startingSnapshot); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", done, { once: true });
  };

  const startCanvasSelection = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0 || !canvasRef.current) return;
    event.preventDefault();
    const rect = canvasRef.current.getBoundingClientRect();
    const startX = Math.max(0, Math.min(100, (event.clientX - rect.left) / rect.width * 100));
    const startY = Math.max(0, Math.min(100, (event.clientY - rect.top) / rect.height * 100));
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    const baseIds = additive ? selectedIds : [];
    let dragged = false;
    const move = (pointer: globalThis.PointerEvent) => {
      if (!dragged && Math.hypot(pointer.clientX - event.clientX, pointer.clientY - event.clientY) < 4) return;
      dragged = true;
      const currentX = Math.max(0, Math.min(100, (pointer.clientX - rect.left) / rect.width * 100));
      const currentY = Math.max(0, Math.min(100, (pointer.clientY - rect.top) / rect.height * 100));
      const left = Math.min(startX, currentX), top = Math.min(startY, currentY);
      const width = Math.abs(currentX - startX), height = Math.abs(currentY - startY);
      setMarqueeRectangle({ left, top, width, height });
      const intersected = pageElements.filter(element => element.x <= left + width && element.x + element.width >= left && previewY(element) <= top + height && previewY(element) + previewHeight(element) >= top);
      const hitIds = new Set(intersected.map(element => element.id));
      const groupIds = new Set(intersected.map(element => element.groupId).filter((id): id is string => Boolean(id)));
      elements.forEach(element => { if (element.groupId && groupIds.has(element.groupId)) hitIds.add(element.id); });
      setSelectedIds([...new Set([...baseIds, ...hitIds])]);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      marqueeListeners.current = null;
      setMarqueeRectangle(null);
      if (!dragged && !additive) setSelectedIds([]);
    };
    if (marqueeListeners.current) {
      window.removeEventListener("pointermove", marqueeListeners.current.move);
      window.removeEventListener("pointerup", marqueeListeners.current.up);
    }
    marqueeListeners.current = { move, up };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
  };

  const zones: DesignerElement["zone"][] = ["header", "body", "footer"];
  const previewText = (element: DesignerElement) => element.kind === "field" ? `{${element.binding || element.text}}` : element.text;
  const tableTracks = (element: DesignerElement) => {
    const columns = element.columns ?? [];
    const widths = element.columnWidths?.length === columns.length ? element.columnWidths : columns.map(() => 100 / Math.max(columns.length, 1));
    return widths.map(width => `${Math.max(1, width)}fr`).join(" ");
  };
  const previewY = (element: DesignerElement) => element.zone === "header"
    ? element.y * headerHeight / 15
    : element.zone === "footer"
      ? 100 - footerHeight + (element.y - 90) * footerHeight / 10
      : element.y;
  const previewHeight = (element: DesignerElement) => element.zone === "header"
    ? element.height * headerHeight / 15
    : element.zone === "footer"
      ? element.height * footerHeight / 10
      : element.height;
  const previewImage = (element: DesignerElement) => element.imageDataUrl || element.imageUrl;

  const previewQuoteInfo = (element: DesignerElement) => {
    const swapped = element.columnBindings?.[0] === "value";
    return <div className="flex h-full w-full flex-col overflow-hidden" style={{ color: element.tableTotalsTextColor ?? element.color, fontFamily: element.fontFamily }}>
      {(element.quoteInfoRows ?? []).map((row, index) => {
        const option = QUOTE_INFO_OPTIONS.find(item => item.key === row);
        const labelText = element.quoteInfoLabels?.[row] ?? option?.label ?? row;
        const valueText = option?.label ?? row;
        const cells = element.columns?.length === 1 ? [element.columnBindings?.[0] === "value" ? valueText : labelText] : swapped ? [valueText, labelText] : [labelText, valueText];
        return <div key={row} className="grid min-h-0 flex-1 items-center px-1 text-[7px]" style={{ ...tableAlignment(element), gridTemplateColumns: tableTracks(element), background: index % 2 ? element.tableTotalsBackground ?? "#f2f2f2" : element.background === "transparent" ? "#ffffff" : element.background, borderBottom: element.tableShowRowBorders === false ? "none" : `1px solid ${quoteTableBorderColor(element)}` }}>
          <span className={cells.length === 1 && element.columnBindings?.[0] === "value" ? "truncate text-right" : "truncate"} style={{ textAlign: element.tableHorizontalAlign, borderRight: cells.length === 1 || element.tableShowColumnBorders === false ? "none" : `1px solid ${quoteTableBorderColor(element)}` }}>{cells[0]}</span>
          {cells.length > 1 && <span className="truncate text-right" style={{ textAlign: element.tableHorizontalAlign }}>{cells[1]}</span>}
        </div>;
      })}
    </div>;
  };

  const previewTermsTable = (element: DesignerElement) => {
    const columns = element.columns?.length ? element.columns : ["No.", "Terms & Conditions"];
    const bindings = element.columnBindings ?? ["label", "text"];
    const rows = element.termsRows ?? [];
    return <div className="flex h-full w-full flex-col overflow-hidden" style={{ fontFamily: element.fontFamily }}>
      <div className="grid shrink-0 items-center px-1 py-0.5 text-[7px] font-semibold" style={{ ...tableAlignment(element), gridTemplateColumns: tableTracks(element), background: element.tableHeaderBackground ?? "#183561", color: element.tableHeaderColor ?? "#ffffff", borderBottom: element.tableShowRowBorders === false ? "none" : `1px solid ${quoteTableBorderColor(element)}` }}>
        {columns.map((col, idx) => <span key={`${col}-${idx}`} className="truncate" style={{ borderRight: idx < columns.length - 1 && element.tableShowColumnBorders !== false ? "1px solid #ffffff55" : "none" }}>{styledPreview(col, element)}</span>)}
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {rows.slice(0, 7).map((row, index) => {
          const detail = row.binding ? `${row.text} {${row.binding}}`.trim() : row.text;
          const cells = bindings.map(binding => binding === "label" ? row.label : detail);
          return <div key={row.id || index} className="grid min-h-0 flex-1 items-center px-1 text-[6px]" style={{ ...tableAlignment(element), gridTemplateColumns: tableTracks(element), background: index % 2 ? element.tableAlternateRowColor ?? "#f2f2f2" : element.tableRowBackground ?? "#ffffff", color: element.color, borderBottom: element.tableShowRowBorders === false ? "none" : `1px solid ${quoteTableBorderColor(element)}` }}>
            {cells.map((cell, col) => <span key={col} className="truncate" style={{ borderRight: col < cells.length - 1 && element.tableShowColumnBorders !== false ? `1px solid ${quoteTableBorderColor(element)}` : "none" }}>{styledPreview(cell, element)}</span>)}
          </div>;
        })}
      </div>
    </div>;
  };

  const renderColumnOrderControls = (element: DesignerElement) => {
    const columns = element.columns ?? [];
    if (!columns.length) return null;
    const terms = element.tableType === "terms";
    const defaults = terms ? ["No.", "Terms & Conditions"] : element.tableType === "totals" ? ["Label", "Amount"] : ["Field", "Value"];
    const fields = ["label", terms ? "text" : "value"];
    const bindings = element.columnBindings ?? fields;
    const missing = bindings[0] === "label" ? 1 : 0;
    return <div className="mb-2 space-y-1 border-b border-line pb-2">
      <p className="text-[7px] font-medium text-muted">Column order (move left / right)</p>
      {columns.map((col, index) => (
        <div key={`${element.id}-heading-${index}`} className="flex items-center gap-1">
          <input
            disabled={disabled}
            aria-label={`Column ${index + 1} heading`}
            value={col}
            onChange={event => {
              const nextCols = [...columns];
              nextCols[index] = event.target.value;
              update(element.id, { columns: nextCols });
            }}
            className="h-6 min-w-0 flex-1 rounded border border-line px-1 text-[7px]"
          />
          <button type="button" disabled={disabled || index === 0} aria-label={`Move ${col} column left`} onClick={() => reorderColumns(element, index, index - 1)} className="rounded border border-line p-1 hover:bg-[#eef2f8] disabled:opacity-30"><ArrowLeft size={10}/></button>
          <button type="button" disabled={disabled || index === columns.length - 1} aria-label={`Move ${col} column right`} onClick={() => reorderColumns(element, index, index + 1)} className="rounded border border-line p-1 hover:bg-[#eef2f8] disabled:opacity-30"><ArrowRight size={10}/></button>
          <button type="button" disabled={disabled || columns.length < 2}
            aria-label={`Remove ${col} column`} title={`Remove ${col} column`}
            onClick={() => update(element.id, {
              columns: columns.filter((_, i) => i !== index),
              columnBindings: bindings.filter((_, i) => i !== index),
              columnWidths: [100],
            })} className="rounded border border-line p-1 text-red-700 disabled:opacity-30"><Trash2 size={10}/></button>
        </div>
      ))}
      {columns.length === 1 && <button type="button" disabled={disabled} className="mt-1 rounded border border-line px-2 py-1 text-[9px]" onClick={() => {
        const restored = [...columns];
        restored.splice(missing, 0, defaults[missing]);
        update(element.id, { columns: restored, columnBindings: fields, columnWidths: terms ? [10, 90] : element.tableType === "totals" ? [70, 30] : [42, 58] });
      }}>+ Restore {defaults[missing]}</button>}
    </div>;
  };

  void historyVersion;

  return <section className="mb-5 overflow-hidden rounded-xl border border-line bg-[#f2f2f2]">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-white px-4 py-3">
      <div>
        <h2 className="text-[12px] font-semibold text-[#183561]">{isDelivery ? "Freeform delivery note designer" : "Freeform quotation designer"}</h2>
        <p className="mt-0.5 text-[9px] text-muted">{isDelivery ? "Delivery lines show item number, description and quantity to ship." : "RDL-style layout: place, resize, reorder table columns, and style text, fields, images, shapes, tables, headers and footers."}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={disabled || historyRef.current.past.length === 0} onClick={undo} title="Undo the last designer change" aria-label="Undo" className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1.5 text-[9px] hover:bg-[#eef2f8] disabled:opacity-40"><Undo2 size={12}/>Undo</button>
        <button type="button" disabled={disabled || historyRef.current.future.length === 0} onClick={redo} title="Redo the last undone designer change" aria-label="Redo" className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1.5 text-[9px] hover:bg-[#eef2f8] disabled:opacity-40"><Redo2 size={12}/>Redo</button>
        {isDelivery && onCopyFromQuotationAction && <button type="button" disabled={disabled} onClick={onCopyFromQuotationAction} title="Use the High Tech quotation styling with three delivery columns." className="inline-flex items-center gap-1 rounded-md border border-[#0f4ba3] px-2.5 py-1.5 text-[9px] font-medium text-[#0f4ba3] hover:bg-[#eef2f8] disabled:opacity-50"><Copy size={11}/>Copy quotation layout (no prices)</button>}
        {onApplyHighTechTemplateAction && <button type="button" disabled={disabled} onClick={applyTemplate} title="Replaces this saved document layout only; CRM data remains unchanged. This can be undone." className="rounded-md border border-[#183561] px-2.5 py-1.5 text-[9px] font-medium text-[#183561] hover:bg-[#eef2f8] disabled:opacity-50">{isDelivery ? "Load High Tech delivery template" : "Load High Tech v1.4 design"}</button>}
        <span className="rounded border border-line px-2 py-1 text-[9px]">A4 · {pageOrientation}</span>
        <span className="text-[9px] text-muted">{disabled ? "Read only" : "Auto-saved with workspace settings"}</span>
      </div>
    </header>
    <div className="crm-designer grid grid-cols-1 min-h-[650px] xl:grid-cols-[200px_minmax(340px,1fr)_260px]">
      <aside className="border-b border-line bg-white p-3 xl:border-b-0 xl:border-r">
        <p className="mb-2 text-[9px] font-semibold uppercase tracking-wide text-muted">Insert object</p>
        <div className="grid grid-cols-2 gap-1.5">
          {([
            { kind: "text" as const, label: "Text", icon: Type },
            { kind: "field" as const, label: "Field", icon: FileText },
            { kind: "table" as const, label: "Items table", icon: Table2 },
            { kind: "image" as const, label: "Image", icon: ImageIcon },
            { kind: "shape" as const, label: "Shape", icon: Square },
          ]).map(tool => {
            const Icon = tool.icon;
            return <button key={tool.kind} type="button" disabled={disabled} onClick={() => add(tool.kind)} className="flex items-center gap-1.5 rounded-md border border-line px-2 py-2 text-left text-[9px] hover:bg-[#eef2f8] disabled:opacity-50"><Icon size={12}/>{tool.label}<Plus size={9} className="ml-auto"/></button>;
          })}
          {!isDelivery && <button type="button" disabled={disabled} onClick={addTotalsTable} className="flex items-center gap-1.5 rounded-md border border-line px-2 py-2 text-left text-[9px] hover:bg-[#eef2f8] disabled:opacity-50"><Table2 size={12}/>Totals table<Plus size={9} className="ml-auto"/></button>}
          {!isDelivery && <>          <button type="button" disabled={disabled} onClick={addQuoteInfoTable} className="flex items-center gap-1.5 rounded-md border border-line px-2 py-2 text-left text-[9px] hover:bg-[#eef2f8] disabled:opacity-50"><Table2 size={12}/>{isDelivery ? "Details table" : "Quote info"}<Plus size={9} className="ml-auto"/></button>
          <button type="button" disabled={disabled} onClick={addTermsTable} className="flex items-center gap-1.5 rounded-md border border-line px-2 py-2 text-left text-[9px] hover:bg-[#eef2f8] disabled:opacity-50"><Table2 size={12}/>Terms table<Plus size={9} className="ml-auto"/></button></>}
        </div>
        <p className="mb-2 mt-4 text-[9px] font-semibold uppercase tracking-wide text-muted">Page and region</p>
        <div className="mb-2 grid grid-cols-2 gap-1">{[1, 2].map(page => <button key={page} type="button" onClick={() => setActivePage(page)} className={`rounded border px-2 py-1.5 text-[8px] ${activePage === page ? "border-[#183561] bg-[#eef2f8] font-medium text-[#183561]" : "border-line"}`}>Page {page}</button>)}</div>
        <div className="grid grid-cols-3 gap-1">{zones.map(zone => <button key={zone} type="button" onClick={() => setActiveZone(zone)} className={`rounded border px-1 py-1.5 text-[8px] capitalize ${activeZone === zone ? "border-[#183561] bg-[#eef2f8] font-medium text-[#183561]" : "border-line"}`}>{zone}</button>)}</div>
        <p className="mb-2 mt-4 text-[9px] font-semibold uppercase tracking-wide text-muted">Page region heights</p>
        <label className="mb-2 block text-[8px] text-muted">Header · {headerHeight}%<input disabled={disabled} type="range" min="5" max={Math.min(55, 85 - footerHeight)} value={headerHeight} onPointerDown={beginBandEdit} onPointerUp={finishBandEdit} onKeyDown={beginBandEdit} onKeyUp={finishBandEdit} onBlur={finishBandEdit} onChange={event => commit(elements, Number(event.target.value), footerHeight, false)} className="mt-1 w-full accent-[#183561]"/></label>
        <label className="block text-[8px] text-muted">Footer · {footerHeight}%<input disabled={disabled} type="range" min="5" max={Math.min(40, 85 - headerHeight)} value={footerHeight} onPointerDown={beginBandEdit} onPointerUp={finishBandEdit} onKeyDown={beginBandEdit} onKeyUp={finishBandEdit} onBlur={finishBandEdit} onChange={event => commit(elements, headerHeight, Number(event.target.value), false)} className="mt-1 w-full accent-[#183561]"/></label>
        <p className="mb-2 mt-4 text-[9px] font-semibold uppercase tracking-wide text-muted">Available fields</p>
        <div className="max-h-48 space-y-1 overflow-auto">{fieldOptions.map(binding => <button key={binding} type="button" disabled={disabled} onClick={() => { const element = makeElement("field", activeZone, elements.length, activePage, mode); element.binding = binding; element.text = binding; commit([...elements, element]); setSelectedIds([element.id]); }} className="block w-full truncate rounded px-2 py-1.5 text-left text-[8px] hover:bg-[#eef2f8]">{isDelivery ? "Doc" : "Quote"} → {binding}</button>)}</div>
        <div className="mt-4 rounded bg-[#f2f2f2] p-2 text-[8px] leading-4 text-muted">Drag on blank canvas to marquee-select objects; hold Shift/Ctrl/Cmd to add to a selection. Drag a selected object to move the selection together. Group selected objects to move as one.</div>
      </aside>
      <div className="min-w-0 overflow-auto p-2 md:p-4">
        <div ref={canvasRef} className={`crm-canvas relative mx-auto w-full max-w-[630px] select-none border border-[#c9cacc] bg-white shadow-lg ${pageOrientation === "landscape" ? "aspect-[297/210]" : "aspect-[210/297]"}`} onPointerDown={startCanvasSelection}>
          {zones.map(zone => <div key={zone} className={`pointer-events-none absolute left-0 right-0 border-b border-dashed border-[#c9cacc] ${zone === "header" ? "top-0" : zone === "footer" ? "bottom-0 border-b-0 border-t" : ""}`} style={zone === "header" ? { height: `${headerHeight}%` } : zone === "footer" ? { height: `${footerHeight}%` } : { top: `${headerHeight}%`, height: `${100 - headerHeight - footerHeight}%` }}><span className="absolute left-1 top-0 text-[7px] uppercase tracking-widest text-[#9aa0a6]">{zone}</span></div>)}
          {marqueeRectangle && <div aria-hidden="true" className="pointer-events-none absolute z-30 border border-[#0f4ba3] bg-[#0f4ba3]/10" style={{ left: `${marqueeRectangle.left}%`, top: `${marqueeRectangle.top}%`, width: `${marqueeRectangle.width}%`, height: `${marqueeRectangle.height}%` }}/>}
          {pageElements.map(element => {
            const columns = element.columns ?? [];
            const totalsSwapped = element.columnBindings?.[0] === "value";
            return <div key={element.id} onPointerDown={event => startMove(event, element)} onClick={event => event.stopPropagation()} className={`absolute flex overflow-hidden ${selectedIds.includes(element.id) ? "z-20 ring-2 ring-[#0f4ba3]" : "z-10 hover:ring-1 hover:ring-[#4a86e8]"}`} style={{ left: `${element.x}%`, top: `${previewY(element)}%`, width: `${element.width}%`, height: `${previewHeight(element)}%`, fontFamily: element.fontFamily, fontSize: `clamp(5px, ${element.fontSize / (pageOrientation === "landscape" ? 8.42 : 5.95)}cqw, 36px)`, color: element.color, background: element.background === "transparent" ? "transparent" : element.background, fontWeight: element.bold ? 700 : 400, textAlign: element.align, alignItems: element.verticalAlign === "bottom" ? "flex-end" : element.verticalAlign !== "middle" ? "flex-start" : "center", justifyContent: element.align === "right" ? "flex-end" : element.align === "center" ? "center" : "flex-start", whiteSpace: "pre-wrap", border: element.kind === "table" ? element.tableShowOuterBorder === false ? "none" : `1px solid ${quoteTableBorderColor(element)}` : element.kind === "shape" ? "none" : "1px dashed #c9cacc", cursor: disabled ? "default" : "move" }}>
              {element.kind === "image" ? (previewImage(element) ? <><img src={previewImage(element)} alt={element.text} className="h-full w-full object-fill"/>
                {isDelivery && element.id === "v14-banner" && <span className="absolute flex items-center font-bold leading-none text-white" style={{left:"22%",top:"57%",width:"46%",height:"27%",paddingLeft:"0.5%",background:"linear-gradient(90deg,#193660,#183a6b)",fontSize:Math.min(4.6,73/deliveryHeading.length)+"cqw"}}>{deliveryHeading}</span>}</> : <span className="m-auto text-[8px]">{element.text}</span>)
                : element.kind === "shape" ? element.shapeType === "line" ? <div className="w-full border-t" style={{ borderColor: element.color }}/> : null
                  : element.kind === "table" ? element.tableType === "totals" ? <div className="flex h-full w-full flex-col overflow-hidden" style={{ color: element.tableTotalsTextColor ?? element.color, fontFamily: element.fontFamily }}>
                    {(element.totalRows ?? []).filter(row => row !== "shipping").map(row => {
                      const labelText = element.totalLabels?.[row] ?? TOTAL_ROW_OPTIONS.find(option => option.key === row)?.label ?? row;
                      const valueText = row === "grandTotal" ? "QUOTE CURRENCY 0.00" : "0.00";
                      const cells = element.columns?.length === 1 ? [element.columnBindings?.[0] === "value" ? valueText : labelText] : totalsSwapped ? [valueText, labelText] : [labelText, valueText];
                      return <div key={row} className="grid min-h-0 flex-1 items-center px-1 text-[7px]" style={{ ...tableAlignment(element), gridTemplateColumns: tableTracks(element), background: row === "grandTotal" ? element.tableHeaderBackground ?? "#183561" : element.tableTotalsBackground ?? "#ffffff", color: row === "grandTotal" ? element.tableHeaderColor ?? "#ffffff" : element.tableTotalsTextColor ?? element.color, borderBottom: element.tableShowRowBorders === false ? "none" : `1px solid ${quoteTableBorderColor(element)}`, fontWeight: row === "grandTotal" ? 700 : 400 }}>
                        <span className={cells.length === 1 && element.columnBindings?.[0] === "value" ? "truncate text-right" : "truncate"} style={{ textAlign: element.tableHorizontalAlign, borderRight: cells.length === 1 || element.tableShowColumnBorders === false ? "none" : `1px solid ${quoteTableBorderColor(element)}` }}>{cells[0]}</span>
                        {cells.length > 1 && <span className="truncate text-right" style={{ textAlign: element.tableHorizontalAlign }}>{cells[1]}</span>}
                      </div>;
                    })}
                  </div>
                    : element.tableType === "quoteInfo" ? previewQuoteInfo(element)
                      : element.tableType === "terms" ? previewTermsTable(element)
                        : <div className="h-full w-full overflow-hidden">
                          <div className="grid h-[22%]" style={{ ...tableAlignment(element), gridTemplateColumns: tableTracks(element), background: element.tableHeaderBackground ?? element.background, color: element.tableHeaderColor ?? "#ffffff", fontFamily: element.fontFamily, fontWeight: element.bold ? 700 : 600, borderBottom: element.tableShowRowBorders === false ? "none" : `1px solid ${quoteTableBorderColor(element)}` }}>
                            {columns.map((column, index) => <span key={`${column}-${index}`} className="truncate px-1 py-0.5 text-[7px]" title={column} style={{ borderRight: element.tableShowColumnBorders === false ? "none" : "1px solid #ffffff55" }}>{column}</span>)}
                          </div>
                          <div className="h-[78%] overflow-hidden" style={{ background: element.tableRowBackground ?? "#ffffff", color: element.color, fontFamily: element.fontFamily }}>
                            <div className={element.tableAutoRowHeight !== false ? "grid min-h-[50%] items-start py-1" : "grid h-1/2 items-center"} style={{ ...tableAlignment(element), gridTemplateColumns: tableTracks(element), background: element.tableRowBackground ?? "#ffffff", borderBottom: element.tableShowRowBorders === false ? "none" : `1px solid ${quoteTableBorderColor(element)}` }}>{columns.map((column, index) => <span key={`${column}-${index}`} className={element.tableAutoRowHeight !== false ? "min-w-0 whitespace-pre-wrap break-words px-1 text-[6px]" : "truncate px-1 text-[6px]"} style={{ background: element.id === "v14-items" && index % 2 === 0 ? element.tableAlternateRowColor : undefined, borderRight: element.tableShowColumnBorders === false ? "none" : `1px solid ${quoteTableBorderColor(element)}` }}>{isDelivery ? (element.columnBindings?.[index] === "partNo" ? "SKU-001" : element.columnBindings?.[index] === "quantityToShip" ? "1" : "Item description") : index === 0 ? "Item description" : index === 1 ? "1" : "…"}</span>)}</div>
                            <div className={element.tableAutoRowHeight !== false ? "grid min-h-[50%] items-start py-1" : "grid h-1/2 items-center"} style={{ ...tableAlignment(element), gridTemplateColumns: tableTracks(element), background: element.id === "v14-items" ? "#fff" : element.tableAlternateRowColor ?? "#f2f2f2", borderBottom: element.tableShowRowBorders === false ? "none" : `1px solid ${quoteTableBorderColor(element)}` }}>{columns.map((column, index) => <span key={`${column}-${index}`} className={element.tableAutoRowHeight !== false ? "min-w-0 whitespace-pre-wrap break-words px-1 text-[6px]" : "truncate px-1 text-[6px]"} style={{ background: element.id === "v14-items" && index % 2 === 0 ? element.tableAlternateRowColor : undefined, borderRight: element.tableShowColumnBorders === false ? "none" : `1px solid ${quoteTableBorderColor(element)}` }}>{isDelivery ? (element.columnBindings?.[index] === "partNo" ? "SKU-002" : element.columnBindings?.[index] === "quantityToShip" ? "2" : "Item description") : index === 0 ? "Another item" : index === 1 ? "2" : "…"}</span>)}</div>
                          </div>
                        </div>
                    : <span className="w-full whitespace-pre-wrap break-words px-[0.45cqw]">{styledPreview(previewText(element), element)}</span>}
              {selectedIds.length === 1 && selectedIds[0] === element.id && !disabled && <button type="button" aria-label="Resize selected object" onPointerDown={event => startMove(event, element, true)} className="absolute bottom-0 right-0 h-3 w-3 cursor-nwse-resize rounded-sm border border-white bg-[#183561]"/>}
            </div>;
          })}
        </div>
      </div>
      <aside className="border-t border-line bg-white p-3 xl:border-l xl:border-t-0">
        <div className="mb-3 flex items-center justify-between gap-1">
          <p className="text-[9px] font-semibold uppercase tracking-wide text-muted">{selectedIds.length > 1 ? `${selectedIds.length} selected` : "Properties"}</p>
          <div className="flex items-center gap-1">
            {selectedIds.length > 1 && <button type="button" disabled={disabled} onClick={groupSelection} className="rounded border border-line px-2 py-1 text-[8px] hover:bg-[#eef2f8] disabled:opacity-40">Group</button>}
            {hasGroupedSelection && <button type="button" disabled={disabled} onClick={ungroupSelection} className="rounded border border-line px-2 py-1 text-[8px] hover:bg-[#eef2f8] disabled:opacity-40">Ungroup</button>}
            {selectedIds.length > 0 && <button type="button" disabled={disabled} onClick={remove} title="Delete selected objects" className="text-[#d84a4a] disabled:opacity-40"><Trash2 size={13}/></button>}
          </div>
        </div>
        {selected ? <div className="space-y-2.5">
          <label className="block text-[8px] text-muted">Content<input disabled={disabled} value={selected.text} onChange={event => update(selected.id, { text: event.target.value })} className="mt-1 h-8 w-full rounded border border-line px-2 text-[10px] text-ink"/></label>
          {selected.kind === "field" && <label className="block text-[8px] text-muted">Field binding<select disabled={disabled} value={selected.binding} onChange={event => update(selected.id, { binding: event.target.value, text: event.target.value })} className="mt-1 h-8 w-full rounded border border-line bg-white px-2 text-[9px] text-ink">{fieldOptions.map(field => <option key={field}>{field}</option>)}</select></label>}
          <label className="block text-[8px] text-muted">Region<select disabled={disabled || selected.kind === "table"} value={selected.kind === "table" ? "body" : selected.zone} onChange={event => update(selected.id, { zone: event.target.value as DesignerElement["zone"] })} className="mt-1 h-8 w-full rounded border border-line bg-white px-2 text-[9px] text-ink">{zones.map(zone => <option key={zone}>{zone}</option>)}</select></label>
          {selected.zone === "body" && <label className="block text-[8px] text-muted">Page<select disabled={disabled} value={selected.pageNumber ?? 1} onChange={event => update(selected.id, { pageNumber: Number(event.target.value) })} className="mt-1 h-8 w-full rounded border border-line bg-white px-2 text-[9px] text-ink"><option value={1}>Page 1</option><option value={2}>Page 2</option></select></label>}
          {selected.kind === "shape" && <label className="block text-[8px] text-muted">Shape<select disabled={disabled} value={selected.shapeType ?? "rectangle"} onChange={event => update(selected.id, { shapeType: event.target.value as "rectangle" | "line" })} className="mt-1 h-8 w-full rounded border border-line bg-white px-2 text-[9px] text-ink"><option value="rectangle">Rectangle</option><option value="line">Line</option></select></label>}
          {!isDelivery && <>
            <label className="flex items-center gap-2 text-[8px] text-muted"><input disabled={disabled} type="checkbox" checked={selected.technicalOnly ?? false} onChange={event => update(selected.id, { technicalOnly: event.target.checked })}/>Technical quotation only</label>
            <label className="block text-[8px] text-muted">Visibility<select disabled={disabled} value={selected.conditional ?? ""} onChange={event => update(selected.id, { conditional: (event.target.value || undefined) as DesignerElement["conditional"] })} className="mt-1 h-8 w-full rounded border border-line bg-white px-2 text-[9px] text-ink"><option value="">Always (except technical prices)</option><option value="discount">When discount is non-zero</option><option value="tax">When tax is non-zero</option><option value="commercial">Commercial PDF only</option><option value="technical">Technical PDF only</option></select></label>
          </>}
          <div className="grid grid-cols-2 gap-2">{(["x", "y", "width", "height"] as const).map(key => <label key={key} className="text-[8px] capitalize text-muted">{key} %<input disabled={disabled} type="number" min="0" max="100" step="0.1" value={Math.round(selected[key] * 10) / 10} onChange={event => update(selected.id, { [key]: Number(event.target.value) } as Partial<DesignerElement>)} className="mt-1 h-7 w-full rounded border border-line px-1 text-[9px]"/></label>)}</div>
          {selected.kind === "table" && <fieldset className="space-y-1 rounded border border-line p-2">
            {selected.tableType === "totals" ? <>
              <legend className="mb-1 text-[8px] font-medium text-muted">Independent totals table</legend>
              {renderColumnOrderControls(selected)}
              {TOTAL_ROW_OPTIONS.map(({ key, label }) => <div key={key} className="flex items-center gap-1"><input disabled={disabled} type="checkbox" checked={selected.totalRows?.includes(key) ?? false} onChange={event => { const totalRows = event.target.checked ? [...(selected.totalRows ?? []), key] : (selected.totalRows ?? []).filter(row => row !== key); update(selected.id, { totalRows }); }}/><input disabled={disabled || !(selected.totalRows?.includes(key) ?? false)} aria-label={`${label} total row label`} value={selected.totalLabels?.[key] ?? label} onChange={event => update(selected.id, { totalLabels: { ...selected.totalLabels, [key]: event.target.value } })} className="h-6 min-w-0 flex-1 rounded border border-line px-1 text-[8px]"/></div>)}
              <div className="mt-2 grid grid-cols-2 gap-2">{(["tableTotalsBackground", "tableTotalsTextColor", "tableHeaderBackground", "tableHeaderColor", "tableBorderColor"] as const).map((key, index) => <label key={key} className="flex items-center justify-between gap-1 text-[7px] text-muted">{["Row fill", "Row text", "Grand total fill", "Grand total text", "Grid/border"][index]}<input disabled={disabled} type="color" value={selected[key] ?? ["#ffffff", "#6b6e73", "#183561", "#ffffff", "#c9cacc"][index]} onChange={event => update(selected.id, { [key]: event.target.value })} className="h-6 w-7"/></label>)}</div>
            </> : selected.tableType === "quoteInfo" ? <>
              <legend className="mb-1 text-[8px] font-medium text-muted">Document details table</legend>
              {renderColumnOrderControls(selected)}
              {QUOTE_INFO_OPTIONS.map(({ key, label }) => <div key={key} className="flex items-center gap-1"><input disabled={disabled} type="checkbox" checked={selected.quoteInfoRows?.includes(key) ?? false} onChange={event => { const quoteInfoRows = event.target.checked ? [...(selected.quoteInfoRows ?? []), key] : (selected.quoteInfoRows ?? []).filter(row => row !== key); update(selected.id, { quoteInfoRows }); }}/><input disabled={disabled || !(selected.quoteInfoRows?.includes(key) ?? false)} aria-label={`${label} detail row label`} value={selected.quoteInfoLabels?.[key] ?? label} onChange={event => update(selected.id, { quoteInfoLabels: { ...selected.quoteInfoLabels, [key]: event.target.value } })} className="h-6 min-w-0 flex-1 rounded border border-line px-1 text-[8px]"/></div>)}
              <div className="mt-2 space-y-1"><p className="text-[8px] text-muted">Column widths · relative %</p>{(selected.columns ?? []).map((column, index) => <label key={`${selected.id}-column-${index}`} className="flex items-center justify-between gap-2 text-[7px] text-muted">{column}<input disabled={disabled} aria-label={`${column} column relative width`} type="number" min="1" max="100" step="1" value={Math.round(selected.columnWidths?.[index] ?? 50)} onChange={event => { const currentWidths = selected.columnWidths ?? []; const widths = currentWidths.length === (selected.columns ?? []).length ? [...currentWidths] : (selected.columns ?? []).map(() => 100 / Math.max(selected.columns?.length ?? 1, 1)); widths[index] = Math.max(1, Math.min(100, Number(event.target.value) || 1)); update(selected.id, { columnWidths: widths }); }} className="h-6 w-14 rounded border border-line px-1 text-[8px]"/></label>)}</div>
              <div className="mt-2 grid grid-cols-2 gap-2">{(["tableTotalsBackground", "tableTotalsTextColor", "tableBorderColor"] as const).map((key, index) => <label key={key} className="flex items-center justify-between gap-1 text-[7px] text-muted">{["Row fill", "Row text", "Grid/border"][index]}<input disabled={disabled} type="color" value={selected[key] ?? ["#f2f2f2", "#0f4ba3", "#c9cacc"][index]} onChange={event => update(selected.id, { [key]: event.target.value })} className="h-6 w-7"/></label>)}</div>
            </> : selected.tableType === "terms" ? <>
              <legend className="mb-1 text-[8px] font-medium text-muted">Terms & Conditions table</legend>
              <div className="space-y-1">
                <p className="text-[8px] font-medium text-muted">Visible columns</p>
                {([["label", "No."], ["text", "Terms & Conditions"]] as const).map(([binding, label]) => {
                  const columns = selected.columns ?? ["No.", "Terms & Conditions"];
                  const bindings = selected.columnBindings?.length === columns.length ? selected.columnBindings : ["label", "text"];
                  const checked = bindings.includes(binding);
                  return <label key={binding} className="flex items-center gap-1 text-[9px]">
                    <input type="checkbox" disabled={disabled || (checked && bindings.length === 1)} checked={checked} onChange={event => {
                      if (event.target.checked) {
                        const nextColumns = [...columns, label];
                        const nextBindings = [...bindings, binding];
                        update(selected.id, { columns: nextColumns, columnBindings: nextBindings, columnWidths: nextBindings.map(key => key === "label" ? 10 : 90) });
                      } else {
                        const index = bindings.indexOf(binding);
                        update(selected.id, { columns: columns.filter((_, i) => i !== index), columnBindings: bindings.filter((_, i) => i !== index), columnWidths: [100] });
                      }
                    }}/>{label}
                  </label>;
                })}
              </div>
              {renderColumnOrderControls(selected)}
              <div className="max-h-48 space-y-1.5 overflow-auto pr-1">
                {(selected.termsRows ?? []).map((row, rowIndex) => (
                  <div key={row.id || rowIndex} className="space-y-1 rounded border border-line bg-[#fafafa] p-1.5">
                    <div className="flex items-center gap-1">
                      <input disabled={disabled} aria-label={`Term ${rowIndex + 1} number`} value={row.label} onChange={event => { const nextRows: QuoteTermRow[] = (selected.termsRows ?? []).map((item, idx) => idx === rowIndex ? { ...item, label: event.target.value } : item); update(selected.id, { termsRows: nextRows }); }} className="h-6 w-10 rounded border border-line bg-white px-1 text-[7px]"/>
                      <select disabled={disabled} aria-label={`Term ${rowIndex + 1} dynamic field`} value={row.binding ?? ""} onChange={event => { const nextRows: QuoteTermRow[] = (selected.termsRows ?? []).map((item, idx) => idx === rowIndex ? { ...item, binding: event.target.value || undefined } : item); update(selected.id, { termsRows: nextRows }); }} className="h-6 min-w-0 flex-1 rounded border border-line bg-white px-1 text-[7px]"><option value="">Static text only</option><option value="Payment Terms">Append Payment Terms</option></select>
                      <button type="button" disabled={disabled} aria-label={`Remove term ${rowIndex + 1}`} onClick={() => update(selected.id, { termsRows: (selected.termsRows ?? []).filter((_, idx) => idx !== rowIndex) })} className="px-1 text-[#d84a4a]">×</button>
                    </div>
                    <textarea disabled={disabled} rows={2} aria-label={`Term ${rowIndex + 1} text`} value={row.text} onChange={event => { const nextRows: QuoteTermRow[] = (selected.termsRows ?? []).map((item, idx) => idx === rowIndex ? { ...item, text: event.target.value } : item); update(selected.id, { termsRows: nextRows }); }} className="w-full rounded border border-line bg-white p-1 text-[7px] leading-3"/>
                  </div>
                ))}
              </div>
              <button type="button" disabled={disabled} onClick={() => { const nextIndex = (selected.termsRows?.length ?? 0) + 1; update(selected.id, { termsRows: [...(selected.termsRows ?? []), { id: `term-${Date.now()}`, label: String(nextIndex), text: "New term or condition." }] }); }} className="mt-1 inline-flex w-full items-center justify-center gap-1 rounded border border-line py-1 text-[8px] font-medium text-[#183561] hover:bg-[#eef2f8] disabled:opacity-40"><Plus size={10}/>Add term row</button>
              <div className="mt-2 grid grid-cols-2 gap-2">{(["tableHeaderBackground", "tableHeaderColor", "tableRowBackground", "tableAlternateRowColor", "tableBorderColor"] as const).map((key, index) => <label key={key} className="flex items-center justify-between gap-1 text-[7px] text-muted">{["Header", "Header text", "Row", "Alternate", "Grid/border"][index]}<input disabled={disabled} type="color" value={selected[key] ?? ["#183561", "#ffffff", "#ffffff", "#f2f2f2", "#c9cacc"][index]} onChange={event => update(selected.id, { [key]: event.target.value })} className="h-6 w-7"/></label>)}</div>
            </> : <>
              <legend className="mb-1 text-[8px] font-medium text-muted">Item table columns · map &amp; reorder</legend>

              {(selected.columns ?? []).map((column, index) => <div key={`${selected.id}-column-${index}`} className="grid grid-cols-[1fr_1fr_auto_auto_auto] items-center gap-1">
                <select disabled={disabled || isDelivery} aria-label={`${column} mapped quote field`} value={selected.columnBindings?.[index] ?? itemColumnOptions.find(option => option.label.toLowerCase() === column.toLowerCase())?.key ?? "description"} onChange={event => { const bindings = [...(selected.columnBindings ?? (selected.columns ?? []).map(name => itemColumnOptions.find(option => option.label.toLowerCase() === name.toLowerCase())?.key ?? "description"))]; bindings[index] = event.target.value; update(selected.id, { columnBindings: bindings }); }} className="h-6 min-w-0 rounded border border-line bg-white px-1 text-[7px]">{itemColumnOptions.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}</select>
                <input disabled={disabled} aria-label={`${column} printed heading`} value={column} onChange={event => { const columns = [...(selected.columns ?? [])]; columns[index] = event.target.value; update(selected.id, { columns }); }} className="h-6 min-w-0 rounded border border-line px-1 text-[7px]"/>
                <button type="button" disabled={disabled || index === 0} aria-label={`Move ${column} column left`} onClick={() => reorderColumns(selected, index, index - 1)} className="rounded border border-line p-0.5 hover:bg-[#eef2f8] disabled:opacity-30"><ArrowLeft size={9}/></button>
                <button type="button" disabled={disabled || index === (selected.columns?.length ?? 1) - 1} aria-label={`Move ${column} column right`} onClick={() => reorderColumns(selected, index, index + 1)} className="rounded border border-line p-0.5 hover:bg-[#eef2f8] disabled:opacity-30"><ArrowRight size={9}/></button>
                {!isDelivery && <button type="button" disabled={disabled || (selected.columns?.length ?? 0) < 2} title="Remove column" aria-label={`Remove ${column} column`} onClick={() => { const columns = (selected.columns ?? []).filter((_, itemIndex) => itemIndex !== index); const columnBindings = (selected.columnBindings ?? []).filter((_, itemIndex) => itemIndex !== index); const columnWidths = (selected.columnWidths ?? []).filter((_, itemIndex) => itemIndex !== index); update(selected.id, { columns, columnBindings, columnWidths }); }} className="px-0.5 text-[#d84a4a] disabled:opacity-30"><Trash2 size={11}/></button>}
              </div>)}
              {!isDelivery && <select disabled={disabled} value="" aria-label="Add mapped item column" onChange={event => { const option = itemColumnOptions.find(item => item.key === event.target.value); if (!option) return; const columns = [...(selected.columns ?? []), option.label]; const bindings = [...(selected.columnBindings ?? (selected.columns ?? []).map(name => itemColumnOptions.find(item => item.label.toLowerCase() === name.toLowerCase())?.key ?? "description")), option.key]; const widths = [...(selected.columnWidths ?? (selected.columns ?? []).map(() => 12)), 12]; update(selected.id, { columns, columnBindings: bindings, columnWidths: widths }); }} className="mt-1 h-7 w-full rounded border border-line bg-white px-1 text-[8px]"><option value="">+ Add a mapped column…</option>{itemColumnOptions.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}</select>}
              <div className="mt-2 space-y-1"><p className="text-[8px] text-muted">Column widths · relative %</p>{(selected.columns ?? []).map((column, index) => <label key={`${selected.id}-column-${index}`} className="flex items-center justify-between gap-2 text-[7px] text-muted">{column}<input disabled={disabled} aria-label={`${column} column relative width`} type="number" min="1" max="100" step="1" value={Math.round(selected.columnWidths?.[index] ?? 12)} onChange={event => { const currentWidths = selected.columnWidths ?? []; const widths = currentWidths.length === (selected.columns ?? []).length ? [...currentWidths] : (selected.columns ?? []).map(() => 100 / Math.max(selected.columns?.length ?? 1, 1)); widths[index] = Math.max(1, Math.min(100, Number(event.target.value) || 1)); update(selected.id, { columnWidths: widths }); }} className="h-6 w-14 rounded border border-line px-1 text-[8px]"/></label>)}</div>
              <div className="mt-2 grid grid-cols-2 gap-2">{(["tableHeaderBackground", "tableHeaderColor", "tableRowBackground", "tableAlternateRowColor", "tableBorderColor"] as const).map((key, index) => <label key={key} className="flex items-center justify-between gap-1 text-[7px] text-muted">{["Header", "Header text", "Row", "Alternate", "Grid/border"][index]}<input disabled={disabled} type="color" value={selected[key] ?? ["#183561", "#ffffff", "#ffffff", "#f2f2f2", "#c9cacc"][index]} onChange={event => update(selected.id, { [key]: event.target.value })} className="h-6 w-7"/></label>)}</div>
            </>}
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="text-[10px] text-muted">Border color<input disabled={disabled} type="color" value={quoteTableBorderColor(selected)} onChange={event => update(selected.id, { tableBorderColor: event.target.value })} className="mt-1 h-7 w-full"/></label>
              <label className="text-[10px] text-muted">Border width (mm)<input disabled={disabled} type="number" min="0.1" max="2" step="0.05" value={quoteTableBorderWidth(selected)} onChange={event => update(selected.id, { tableBorderWidth: Math.max(0.1, Math.min(2, Number(event.target.value) || 0.25)) })} className="mt-1 h-7 w-full rounded border border-line px-1"/></label>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1 border-t border-line pt-2">{([{ key: "tableShowOuterBorder", label: "Outer border" }, { key: "tableShowRowBorders", label: "Row borders" }, { key: "tableShowColumnBorders", label: "Column borders" }] as const).map(({ key, label }) => <label key={key} className="flex items-center gap-1 text-[7px] text-muted"><input disabled={disabled} type="checkbox" checked={selected[key] ?? true} onChange={event => update(selected.id, { [key]: event.target.checked })}/>{label}</label>)}</div>
          </fieldset>}
          {selected.kind === "table" && <label className="flex items-center gap-2 text-[10px] text-muted"><input disabled={disabled} type="checkbox" checked={selected.tableAutoRowHeight ?? true} onChange={event => update(selected.id, { tableAutoRowHeight: event.target.checked })}/>Allow automatic row height expansion</label>}
          {(selected.kind === "field" || selected.kind === "table") && <label className="block text-[10px] text-muted">Date format<select disabled={disabled} value={selected.dateFormat ?? "short"} onChange={event => update(selected.id, { dateFormat: event.target.value as DesignerElement["dateFormat"] })} className="mt-1 w-full rounded border border-line bg-white p-1">
            <option value="short">Dec 21, 2026</option><option value="iso">2026-12-21</option><option value="day-first">21/12/2026</option><option value="month-first">12/21/2026</option><option value="long">December 21, 2026</option>
          </select></label>}
          <div className="space-y-2 rounded border border-line p-2">
            <p className="text-[10px] font-semibold">Format part of text</p>
            <p className="text-[9px] text-muted">Enter the exact text to format. Matching text in this object uses these styles.</p>
            {(selected.textStyles ?? []).map((style, index) => <div key={index} className="flex flex-wrap items-center gap-1">
              <input disabled={disabled} aria-label="Text to format" value={style.text} placeholder="Text to format" onChange={event => update(selected.id, { textStyles: (selected.textStyles ?? []).map((item, i) => i === index ? { ...item, text: event.target.value } : item) })} className="min-w-0 flex-1 rounded border border-line p-1 text-[10px]"/>
              <input disabled={disabled} aria-label="Text color" type="color" value={style.color ?? selected.color} onChange={event => update(selected.id, { textStyles: (selected.textStyles ?? []).map((item, i) => i === index ? { ...item, color: event.target.value } : item) })} className="h-6 w-7"/>
              <label className="text-[9px]"><input disabled={disabled} type="checkbox" checked={style.bold ?? false} onChange={event => update(selected.id, { textStyles: (selected.textStyles ?? []).map((item, i) => i === index ? { ...item, bold: event.target.checked } : item) })}/> Bold</label>
              <button disabled={disabled} type="button" aria-label="Remove text formatting" onClick={() => update(selected.id, { textStyles: (selected.textStyles ?? []).filter((_, i) => i !== index) })}>×</button>
            </div>)}
            <button disabled={disabled} type="button" onClick={() => update(selected.id, { textStyles: [...(selected.textStyles ?? []), { text: "", color: selected.color, bold: selected.bold }] })} className="rounded border border-line px-2 py-1 text-[10px]">Add text formatting</button>
          </div>
          <div className="grid grid-cols-2 gap-2"><label className="text-[8px] text-muted">Font size<input disabled={disabled} type="number" min="5" max="36" value={selected.fontSize} onChange={event => update(selected.id, { fontSize: Number(event.target.value) })} className="mt-1 h-7 w-full rounded border border-line px-1 text-[9px]"/></label><label className="text-[8px] text-muted">Font<select disabled={disabled} value={selected.fontFamily} onChange={event => update(selected.id, { fontFamily: event.target.value })} className="mt-1 h-7 w-full rounded border border-line bg-white px-1 text-[8px]">{FONTS.map(font => <option key={font} value={font}>{font}</option>)}</select></label></div>
          <div className="flex items-center gap-1"><label className="flex flex-1 items-center gap-1 text-[8px] text-muted">Text <input disabled={disabled} type="color" value={selected.color} onChange={event => update(selected.id, { color: event.target.value })} className="h-7 w-8"/></label><label className="flex flex-1 items-center gap-1 text-[8px] text-muted">Fill <input disabled={disabled} type="color" value={selected.background === "transparent" ? "#ffffff" : selected.background} onChange={event => update(selected.id, { background: event.target.value })} className="h-7 w-8"/></label><button type="button" disabled={disabled} onClick={() => update(selected.id, { bold: !selected.bold })} className={`rounded border px-2 py-1 text-[9px] ${selected.bold ? "bg-[#eef2f8] font-bold" : ""}`}>B</button></div>
          {selected.kind === "table" ? <fieldset className="rounded border border-line p-2">
            <legend className="px-1 text-[10px] font-semibold">Table content alignment</legend>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[10px] text-muted">Horizontal
                <select disabled={disabled} value={selected.tableHorizontalAlign ?? ""} className="mt-1 h-8 w-full rounded border border-line bg-white px-1 text-xs"
                  onChange={e => update(selected.id, { tableHorizontalAlign: (e.target.value || undefined) as DesignerElement["tableHorizontalAlign"] })}>
                  <option value="">Default</option><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
                </select>
              </label>
              <label className="text-[10px] text-muted">Vertical
                <select disabled={disabled} value={selected.tableVerticalAlign ?? ""} className="mt-1 h-8 w-full rounded border border-line bg-white px-1 text-xs"
                  onChange={e => update(selected.id, { tableVerticalAlign: (e.target.value || undefined) as DesignerElement["tableVerticalAlign"] })}>
                  <option value="">Default</option><option value="top">Top</option><option value="middle">Center</option><option value="bottom">Bottom</option>
                </select>
              </label>
            </div>
          </fieldset> : (selected.kind === "field" || selected.kind === "text") && <fieldset className="rounded border border-line p-2">
            <legend className="px-1 text-[10px] font-semibold">Text box alignment</legend>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[10px] text-muted">Horizontal
                <select className="mt-1 h-8 w-full rounded border border-line bg-white text-xs" disabled={disabled} value={selected.align} onChange={e => update(selected.id, {align:e.target.value as DesignerElement["align"]})}>
                  <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
                </select>
              </label>
              <label className="text-[10px] text-muted">Vertical
                <select className="mt-1 h-8 w-full rounded border border-line bg-white text-xs" disabled={disabled} value={selected.verticalAlign ?? "top"} onChange={e => update(selected.id, {verticalAlign:e.target.value as DesignerElement["verticalAlign"]})}>
                  <option value="top">Top</option><option value="middle">Center</option><option value="bottom">Bottom</option>
                </select>
              </label>
            </div>
          </fieldset>}
          {selected.kind === "image" && <><label className="block text-[8px] text-muted">Image file<input disabled={disabled} type="file" accept="image/png,image/jpeg" onChange={imageUpload} className="mt-1 w-full text-[8px]"/></label><label className="block text-[8px] text-muted">Image URL<input disabled={disabled} value={selected.imageUrl ?? ""} onChange={event => update(selected.id, { imageUrl: event.target.value || undefined, imageDataUrl: undefined })} className="mt-1 h-7 w-full rounded border border-line px-2 text-[8px]" placeholder="/brand/high-tech-group-logo.png"/></label></>}
        </div> : selectedIds.length > 1 ? <p className="text-[9px] leading-4 text-muted">Multiple objects selected. Drag any selected object to move them together, or choose Group to make them move as one in future selections. Use Ungroup to release grouped objects.</p> : <p className="text-[9px] leading-4 text-muted">Select an element to edit its binding, region, page, size, position, typography, color, and table/image styling. Shift-click or Ctrl/Cmd-click to select several objects.</p>}
      </aside>
    </div>
  </section>;
}
