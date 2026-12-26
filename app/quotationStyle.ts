import { areQuotationAddressesSame, type QuoteLayoutElement as Box, type WorkspaceState } from "@shared/quotes";

type Settings = WorkspaceState["settings"];
const navy = "#183561", gray = "#B1B3B6", pale = "#F2F2F2";
function label(id: string, text: string, x: number, y: number, width: number, height = 2, options: Partial<Box> = {}): Box {
  return { id: "v14-" + id, kind: "text", text, binding: "", x, y, width, height, zone: "body",
    color: "#000000", background: "transparent", fontFamily: "Manrope", fontSize: 10, bold: false,
    align: "left", verticalAlign: "middle", ...options };
}
const field = (id: string, binding: string, x: number, y: number, width: number, height = 2, options: Partial<Box> = {}) =>
  label(id, binding, x, y, width, height, { kind: "field", binding, ...options });
const rule = (id: string, x: number, y: number, width: number) =>
  label(id, "", x, y, width, 0.12, { kind: "shape", shapeType: "line", color: gray });
const heading = { bold: true, color: navy, fontSize: 10.5 };
const table: Partial<Box> = { kind: "table", columns: ["SL.", "DESCRIPTION", "QTY", "UNIT PRICE", "AMOUNT"],
  columnBindings: ["number", "description", "quantity", "unitPrice", "amount"], columnWidths: [7.5,42.5,7.5,22.5,20],
  tableType: "items", tableHeaderBackground: gray, tableHeaderColor: "#FFFFFF", tableVerticalAlign: "middle",
  tableRowBackground: "#FFFFFF", tableAlternateRowColor: pale, tableAutoRowHeight: true, tableBorderColor: gray,
  tableShowColumnBorders: false, tableShowRowBorders: true, tableShowOuterBorder: false, tableBorderWidth: 0.22 };

export const brandLayout: Box[] = [
  label("banner","High Tech quotation",0,0,100,15,{kind:"image", zone:"header", imageUrl:"/brand/quotation-v14.webp"}),
  label("ref-bg","",7.1,21.7,85.8,4.5,{kind:"shape", shapeType:"rectangle", background:pale}),
  label("number-label","QUOTATION NO.",7.1,17.3,15.6,4,{fontSize:9}),
  field("number","Quote Number",22.7,17.3,26.8,4),
  label("expiry-label","VALID UNTIL",49.5,17.3,14,4,{fontSize:9}),
  field("expiry","Valid Until",63.5,17.3,29.4,4),
  label("rfq-label","PROJECT / RFQ NO.",7.1,21.7,17.8,4.5,{fontSize:9}),
  field("rfq","Project / RFQ",24.9,21.7,24.6,4.5,{fontSize:9}),
  label("currency-label","CURRENCY",49.5,21.7,14,4.5,{fontSize:9,conditional:"commercial"}),
  field("currency","Currency",63.5,21.7,29.4,4.5,{conditional:"commercial"}),
  field("technical","Document Heading",49.5,21.7,43.4,4.5,{...heading,conditional:"technical"}),
  label("by","PREPARED BY",7,27.3,40.5,2.7,heading), rule("by-rule",7.1,30.5,40.4),
  label("for","PREPARED FOR",49.5,27.3,43.4,2.7,heading), rule("for-rule",49.6,30.5,43.3),
  field("seller","Supplier Name",7,31.1,41),
  field("office","Supplier Address",7,33.1,41),
  field("reg","Supplier Registration",7,35.1,41),
  field("agent","Sales Representative",7,37.1,41),
  field("client","Customer Name",49.5,31.1,43.4),
  field("bill","Bill To",49.5,33.1,21.2),
  field("ship","Ship To",71.7,33.1,21.2),
  field("attention","Contact",49.5,35.1,43.4),
  field("details","Contact Details",49.5,37.1,43.4),
  label("items","Quotation items",7.1,40.7,85.8,30.6,table),
  label("totals","Totals",50,72.4,42.9,10.8,{...table, tableType:"totals", columns:["Label","Value"],
    columnBindings:["label","value"], columnWidths:[54,46], totalRows:["subtotal","discount","tax","grandTotal"],
    totalLabels:{subtotal:"SUBTOTAL",discount:"DISCOUNT",tax:"TAX (if applicable)",grandTotal:"TOTAL QUOTED AMOUNT"},
    tableHeaderColor:"#000000",tableHeaderBackground:pale,tableTotalsTextColor:"#000000",tableTotalsBackground:"#FFFFFF",
    tableShowRowBorders:false,fontSize:9}),
  label("terms","TERMS & CONDITIONS",5.7,86,88.6,2.8,heading), rule("terms-rule",5.7,89.1,88.6),
  field("payment","Payment Terms",5.7,89.6,43),
  field("lead","Delivery Lead Time",5.7,91.9,43),
  field("warranty","Warranty",49.5,89.6,44.8),
  field("notes","Additional Notes",49.5,91.9,44.8,2,{conditional:"commercial"}),
  field("authorized","Authorized Person",5.7,95.5,43),
  field("signature","Signature",49.5,95.5,44.8),
];

export function quotationLayout(s: Settings) {
  if (s.classicQuotation) return { layout:s.quoteLayout, header:s.quoteHeaderHeight, footer:s.quoteFooterHeight };
  return { layout:s.brandedQuoteLayout ?? brandLayout, header:s.brandedHeaderHeight ?? 15.85, footer:s.brandedFooterHeight ?? 5 };
}

export function cleanAddress(value: string | undefined, customer: string) {
  const lines = (value ?? "").trim().split(/\r?\n/);
  if (areQuotationAddressesSame(lines[0].trim(), customer.trim())) lines.shift();
  return lines.join("\n").trim();
}

// Work on a copy so that each quotation can collapse a different set of fields.
export function flowRecipient(boxes: Box[], value: (b:Box) => string, measure: (b:Box) => number) {
  const result = boxes.map(b => ({...b}));
  const key = (b:Box) => b.binding.trim().toLowerCase();
  for (const page of new Set(result.map(b => b.pageNumber ?? 1))) {
    const fields = result.filter(b => b.zone === "body" && b.kind === "field" && (b.pageNumber ?? 1) === page);
    const addresses = fields.filter(b => ["bill to","ship to","customer address"].includes(key(b))).sort((a,b)=>a.y-b.y || a.x-b.x);
    if (!addresses.length) continue;
    const start = addresses[0].y;
    const left = Math.min(...addresses.map(b=>b.x)), right = Math.max(...addresses.map(b=>b.x+b.width));
    const present = addresses.filter(b=>value(b).trim());
    const inline = present.length > 1 && Math.abs(present[0].y-present[1].y)<0.5 && present[1].x > present[0].x;
    const customer = fields.find(b=>key(b)==="customer name" && b.y <= start && b.x < right && b.x+b.width > left);
    let y = start;
    if (customer) {
      customer.height = Math.max(customer.height, measure(customer));
      y = value(customer).trim() ? Math.max(start, customer.y+customer.height) : customer.y;
    }
    let bottom = y;
    for (const b of present) {
      if (!inline) { b.x=left; b.width=right-left; b.y=bottom; }
      else b.y=y;
      b.height=b.verticalAlign ? Math.max(b.height,measure(b)) : measure(b);
      bottom=Math.max(bottom,b.y+b.height);
    }
    const contacts = fields.filter(b=>["contact","contact email","contact phone","contact details"].includes(key(b))
      && b.y>=start && b.x < right && b.x+b.width > left && value(b).trim()).sort((a,b)=>a.y-b.y || a.x-b.x);
    let previousY = -1, rowTop = bottom;
    for (const b of contacts) {
      if (Math.abs(b.y-previousY)>0.1) rowTop=bottom;
      previousY=b.y; b.y=rowTop; b.height=Math.max(b.height,measure(b)); bottom=Math.max(bottom,b.y+b.height);
    }
    const seller = fields.filter(b=>["v14-seller","v14-office","v14-reg","v14-agent"].includes(b.id)).sort((a,b)=>a.y-b.y);
    let cursor = seller[0]?.y ?? 0;
    for (const b of seller) if (value(b).trim()) {
      b.y=cursor; b.height=Math.max(b.height,measure(b)); cursor+=b.height;
    }
    for (const b of result) if ((b.pageNumber ?? 1)===page && b.kind==="table" && (b.tableType ?? "items")==="items" && b.y>=start) {
      b.y=b.id==="v14-items" && Math.abs(b.y-40.7)<0.01 ? Math.max(bottom,cursor)+1.1 : Math.max(b.y, Math.max(bottom,cursor)+1.1);
    }
  }
  return result;
}
