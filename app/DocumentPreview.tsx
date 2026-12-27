"use client";
import { useEffect, useRef, useState } from "react";
import type { WorkBook } from "xlsx";
import { ArrowDownToLine, ChevronLeft, ChevronRight, FileSpreadsheet, FileText, Loader2, X } from "lucide-react";

export type WorkbookSheet = { name: string; rows: string[][] };
export type PreviewFile = {
  title: string; fileName: string; blob: Blob; sheets?: WorkbookSheet[];
  beforeDownload?: () => void; afterDownload?: () => void; delivery?: boolean;
};
export type PreviewState = { kind: "loading"; title: string } | { kind: "error"; title: string; message: string } | { kind: "ready"; file: PreviewFile };

export function workbookPreview(XLSX: typeof import("xlsx"), workbook: WorkBook, title: string, fileName: string): PreviewFile {
  const sheets = workbook.SheetNames.map(name => ({
    name,
    rows: XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[name], { header: 1, raw: false, defval: "", blankrows: true })
      .map(row => row.map(value => String(value ?? ""))),
  }));
  const bytes = XLSX.write(workbook, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  return { title, fileName, sheets, blob: new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }) };
}

function downloadBlob(file: PreviewFile) {
  const url = URL.createObjectURL(file.blob);
  const anchor = document.createElement("a");
  try {
    anchor.href = url; anchor.download = file.fileName;
    document.body.appendChild(anchor); anchor.click();
  } finally {
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
function columnName(index: number) {
  let label = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) label = String.fromCharCode(65 + (n - 1) % 26) + label;
  return label;
}
function SpreadsheetPreview({ sheets }: { sheets: WorkbookSheet[] }) {
  const [sheetIndex, setSheetIndex] = useState(0);
  const [page, setPage] = useState(0);
  const sheet = sheets[sheetIndex];
  if (!sheet) return <div className="p-8 text-center text-sm text-muted">This workbook has no worksheets.</div>;
  const columns = sheet.rows.reduce((max, row) => Math.max(max, row.length), 0);
  const pageSize = 50;
  const pages = Math.max(1, Math.ceil(sheet.rows.length / pageSize));
  const start = page * pageSize;
  return <div className="flex min-h-0 flex-1 flex-col bg-white">
    <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-line bg-[#f5f7fa] px-3 py-2">
      {sheets.map((tab, index) => <button key={tab.name} type="button" onClick={() => { setSheetIndex(index); setPage(0); }} className={`rounded-md px-3 py-1.5 text-xs font-medium ${sheetIndex === index ? "bg-[#183561] text-white" : "text-[#183561] hover:bg-white"}`}>{tab.name}</button>)}
    </div>
    <div className="min-h-0 flex-1 overflow-auto">
      {sheet.rows.length === 0 ? <p className="p-8 text-center text-sm text-muted">No rows in this sheet.</p> : <table className="min-w-full border-collapse text-left text-[11px]">
        <thead className="sticky top-0 z-10 bg-[#eaf0f7] text-[#183561]"><tr><th className="sticky left-0 bg-[#eaf0f7] p-2 text-center">#</th>{Array.from({length:columns}, (_,index) => <th key={index} className="min-w-[100px] border border-[#d9e1ed] px-3 py-2 text-center font-medium">{columnName(index)}</th>)}</tr></thead>
        <tbody>{sheet.rows.slice(start, start + pageSize).map((row, index) => <tr key={start + index} className={index % 2 ? "bg-[#f8fafc]" : "bg-white"}><th className="sticky left-0 border border-line bg-[#edf2f7] px-2 py-2 text-right font-normal text-muted">{start + index + 1}</th>{Array.from({length:columns}, (_,col) => <td key={col} className="max-w-[420px] whitespace-pre-wrap break-words border border-line px-3 py-2 align-top text-[#28384e]">{row[col] || ""}</td>)}</tr>)}</tbody>
      </table>}
    </div>
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-line bg-white px-3 py-2 text-[11px] text-muted">
      <span>{sheet.rows.length ? `Rows ${start+1}–${Math.min(start+pageSize,sheet.rows.length)} of ${sheet.rows.length}` : "0 rows"} · Cell contents preview</span>
      <div className="flex items-center gap-2"><button type="button" aria-label="Previous rows" disabled={page===0} onClick={()=>setPage(p=>p-1)} className="rounded border border-line p-1 disabled:opacity-30"><ChevronLeft size={15}/></button><span>{page+1} / {pages}</span><button type="button" aria-label="Next rows" disabled={page+1>=pages} onClick={()=>setPage(p=>p+1)} className="rounded border border-line p-1 disabled:opacity-30"><ChevronRight size={15}/></button></div>
    </div>
  </div>;
}

export default function DocumentPreview({ preview, onClose }: { preview: PreviewState; onClose: () => void }) {
  const file = preview.kind === "ready" ? preview.file : null;
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState("");
  const downloading = useRef(false);
  const dialogRef = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handle = (event: KeyboardEvent) => { if (event.key === "Escape") closeRef.current(); };
    document.addEventListener("keydown", handle);
    return () => { document.removeEventListener("keydown", handle); document.body.style.overflow = oldOverflow; previous?.focus(); };
  }, []);
  useEffect(() => {
    setPdfUrl(null); setDownloadError(""); downloading.current = false;
    if (!file || file.sheets) return;
    const url = URL.createObjectURL(file.blob);
    setPdfUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const confirmDownload = () => {
    if (!file || downloading.current) return;
    downloading.current = true;
    try {
      file.beforeDownload?.();
      downloadBlob(file);
      file.afterDownload?.();
      onClose();
    } catch (error) {
      downloading.current = false;
      setDownloadError(error instanceof Error ? error.message : "Unable to download the document.");
    }
  };
  const title = preview.kind === "ready" ? preview.file.title : preview.title;
  return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#142b4a]/65 p-2 backdrop-blur-sm sm:p-5" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
    <section ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title+" preview"} className="flex h-[92dvh] w-full max-w-[1200px] flex-col overflow-hidden rounded-xl border border-line bg-white shadow-2xl outline-none">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#eef2f8] text-[#183561]">{file?.sheets ? <FileSpreadsheet size={20}/> : <FileText size={20}/>}</span>
          <div className="min-w-0"><h2 className="truncate text-[15px] font-semibold text-[#183561]">{title} preview</h2><p className="truncate text-[11px] text-muted">{file?.fileName ?? "Review before downloading"}</p></div>
        </div>
        <button type="button" aria-label="Close document preview" onClick={onClose} className="rounded-md p-2 text-muted hover:bg-[#eef2f8]"><X size={20}/></button>
      </header>
      {preview.kind === "loading" ? <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 bg-[#f5f7fa] text-[#183561]" role="status"><Loader2 className="animate-spin" size={28}/><p className="text-sm font-medium">Preparing your document…</p><p className="text-xs text-muted">Nothing will be downloaded automatically.</p></div>
        : preview.kind === "error" ? <div className="flex min-h-0 flex-1 items-center justify-center bg-[#f5f7fa] p-5"><p role="alert" className="max-w-md rounded-lg border border-red-200 bg-white p-5 text-sm text-red-700">{preview.message}</p></div>
        : file?.sheets ? <SpreadsheetPreview sheets={file.sheets}/>
        : <div className="min-h-0 flex-1 bg-[#e4e9ef] p-1">{pdfUrl && <iframe title={title+" PDF document"} src={pdfUrl+"#toolbar=0&navpanes=0&view=FitH"} className="h-full w-full rounded border-0 bg-white"/>}</div>}
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-line bg-white px-4 py-3 sm:px-5">
        <div className="min-w-0 text-[11px] text-muted">
          {downloadError ? <p role="alert" className="text-red-700">{downloadError}</p> : file?.delivery ? "Confirming the download also records the delivery quantities. Closing this preview changes nothing." : "Close to cancel. Download only when you are satisfied."}
          {pdfUrl && !file?.delivery && <a className="ml-2 font-medium text-[#0f4ba3] underline" target="_blank" rel="noreferrer" href={pdfUrl}>Open PDF viewer</a>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-xs font-medium text-[#183561]">Close</button>
          <button type="button" disabled={!file} onClick={confirmDownload} className="inline-flex items-center gap-2 rounded-lg bg-[#183561] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0f4ba3] disabled:opacity-40"><ArrowDownToLine size={15}/>{file?.delivery ? "Download & record delivery" : "Download file"}</button>
        </div>
      </footer>
    </section>
  </div>;
}
