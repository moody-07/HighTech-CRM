export type EntityType = "contact" | "company" | "deal";
export type CustomFieldType =
  | "text"
  | "number"
  | "currency"
  | "select"
  | "multiselect"
  | "date"
  | "url"
  | "checkbox";

export type StageColorKey = "slate" | "blue" | "indigo" | "amber" | "emerald" | "rose";
export type StageStatus = "open" | "won" | "lost";
export type ActivityType = "note" | "call" | "meeting" | "email" | "stage_change" | "system";
export type ContactStatus = "lead" | "active" | "customer" | "archived";
export type TaskPriority = "low" | "medium" | "high";
export type PresetKey = "b2b_sales" | "agency" | "fundraising" | "recruiting";

export interface SavedViewFilters {
  search?: string;
  stageIds?: number[];
  status?: string;
  staleOnly?: boolean;
  minValue?: number;
  customFieldKey?: string;
  customFieldValue?: string;
}

export const STAGE_COLORS: Record<
  StageColorKey,
  { label: string; dot: string; badge: string; bar: string }
> = {
  slate: {
    label: "Slate",
    dot: "bg-zinc-400 dark:bg-zinc-500",
    badge: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
    bar: "bg-zinc-400 dark:bg-zinc-500",
  },
  blue: {
    label: "Cobalt",
    dot: "bg-blue-600 dark:bg-blue-500",
    badge: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300",
    bar: "bg-blue-600 dark:bg-blue-500",
  },
  indigo: {
    label: "Indigo",
    dot: "bg-indigo-500 dark:bg-indigo-400",
    badge: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300",
    bar: "bg-indigo-500 dark:bg-indigo-400",
  },
  amber: {
    label: "Amber",
    dot: "bg-amber-500 dark:bg-amber-400",
    badge: "bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
    bar: "bg-amber-500 dark:bg-amber-400",
  },
  emerald: {
    label: "Emerald",
    dot: "bg-emerald-600 dark:bg-emerald-500",
    badge: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
    bar: "bg-emerald-600 dark:bg-emerald-500",
  },
  rose: {
    label: "Rose",
    dot: "bg-rose-600 dark:bg-rose-500",
    badge: "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
    bar: "bg-rose-600 dark:bg-rose-500",
  },
};

export const FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
  text: "Text",
  number: "Number",
  currency: "Currency",
  select: "Single select",
  multiselect: "Multi select",
  date: "Date",
  url: "URL",
  checkbox: "Checkbox",
};

export function slugifyFieldKey(label: string): string {
  const cleaned = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || `field_${Date.now()}`;
}

export function formatCurrency(amount: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `$${Math.round(amount).toLocaleString("en-US")}`;
  }
}

export function formatShortDate(dateInput: string | Date | null | undefined): string {
  if (!dateInput) return "-";
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: date.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined,
  }).format(date);
}

export function formatRelativeDays(
  dateInput: string | Date | null | undefined,
  now = new Date()
): string {
  if (!dateInput) return "Never";
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return "Never";
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return "Today";
  if (diffDays === 1) return "1d ago";
  if (diffDays < 30) return `${diffDays}d ago`;
  const months = Math.floor(diffDays / 30);
  return months === 1 ? "1mo ago" : `${months}mo ago`;
}

export function computeDaysSince(
  dateInput: string | Date | null | undefined,
  now = new Date()
): number {
  if (!dateInput) return 0;
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return 0;
  return Math.max(0, Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24)));
}

export function isDealStale(
  lastActivityAt: string | Date | null | undefined,
  stageStatus: StageStatus,
  staleThresholdDays: number,
  now = new Date()
): boolean {
  if (stageStatus !== "open") return false;
  return computeDaysSince(lastActivityAt, now) >= staleThresholdDays;
}

export function computeWeightedValue(value: number, probability: number): number {
  const clampedProb = Math.min(100, Math.max(0, probability));
  return Math.round((value * clampedProb) / 100);
}

export function getTodayIsoDate(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function classifyTaskBucket(
  dueDate: string | null | undefined,
  completed: boolean,
  todayIso = getTodayIsoDate()
): "overdue" | "today" | "upcoming" | "completed" {
  if (completed) return "completed";
  if (!dueDate) return "upcoming";
  if (dueDate < todayIso) return "overdue";
  if (dueDate === todayIso) return "today";
  return "upcoming";
}

export function coerceCustomFieldValue(
  raw: unknown,
  fieldType: CustomFieldType
): unknown {
  if (raw === null || raw === undefined || raw === "") {
    if (fieldType === "checkbox") return false;
    if (fieldType === "multiselect") return [];
    return null;
  }
  switch (fieldType) {
    case "number":
    case "currency": {
      const cleaned = typeof raw === "string" ? raw.replace(/[$,\s]/g, "") : raw;
      const parsed = Number(cleaned);
      return Number.isFinite(parsed) ? parsed : null;
    }
    case "checkbox": {
      if (typeof raw === "boolean") return raw;
      const str = String(raw).trim().toLowerCase();
      return str === "true" || str === "1" || str === "yes";
    }
    case "multiselect": {
      if (Array.isArray(raw)) {
        return raw.map(v => String(v).trim()).filter(Boolean);
      }
      return String(raw)
        .split(/[;,]/)
        .map(v => v.trim())
        .filter(Boolean);
    }
    default:
      return String(raw).trim();
  }
}

export function parseCsv(csvText: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentCell.trim());
      currentCell = "";
    } else if (ch === "\n" || (ch === "\r" && next === "\n")) {
      if (ch === "\r") i++;
      currentRow.push(currentCell.trim());
      if (currentRow.some(cell => cell.length > 0)) {
        lines.push(currentRow);
      }
      currentRow = [];
      currentCell = "";
    } else if (ch === "\r") {
      currentRow.push(currentCell.trim());
      if (currentRow.some(cell => cell.length > 0)) {
        lines.push(currentRow);
      }
      currentRow = [];
      currentCell = "";
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some(cell => cell.length > 0)) {
      lines.push(currentRow);
    }
  }

  if (lines.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = lines[0].map((h, idx) => h.trim() || `Column ${idx + 1}`);
  const rows = lines.slice(1).map(cells => {
    const obj: Record<string, string> = {};
    headers.forEach((header, idx) => {
      obj[header] = cells[idx] ?? "";
    });
    return obj;
  });

  return { headers, rows };
}

export function serializeCsv(headers: string[], rows: Record<string, unknown>[]): string {
  const escapeCell = (val: unknown): string => {
    if (val === null || val === undefined) return "";
    const str = Array.isArray(val) ? val.join("; ") : String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headerLine = headers.map(escapeCell).join(",");
  const dataLines = rows.map(row => headers.map(h => escapeCell(row[h])).join(","));
  return [headerLine, ...dataLines].join("\n");
}
