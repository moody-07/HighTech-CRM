import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatCurrency, formatShortDate, type CustomFieldType } from "@shared/crm";
import { Check, ExternalLink } from "lucide-react";

export interface FieldDefItem {
  id: number;
  entityType: "contact" | "company" | "deal";
  fieldKey: string;
  label: string;
  fieldType: CustomFieldType;
  options: string[];
  required: boolean;
  showInTable: boolean;
}

export function CustomFieldCell({
  def,
  value,
  currency = "USD",
}: {
  def: FieldDefItem;
  value: unknown;
  currency?: string;
}) {
  if (value === null || value === undefined || value === "") {
    return <span className="text-muted-foreground/60">-</span>;
  }

  switch (def.fieldType) {
    case "checkbox":
      return value ? (
        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          <Check className="h-3 w-3" /> Yes
        </span>
      ) : (
        <span className="text-xs text-muted-foreground">No</span>
      );
    case "currency": {
      const num = Number(value);
      return (
        <span className="font-mono text-xs tabular-nums">
          {Number.isFinite(num) ? formatCurrency(num, currency) : String(value)}
        </span>
      );
    }
    case "number": {
      const num = Number(value);
      return (
        <span className="font-mono text-xs tabular-nums">
          {Number.isFinite(num) ? num.toLocaleString("en-US") : String(value)}
        </span>
      );
    }
    case "date":
      return <span className="font-mono text-xs tabular-nums">{formatShortDate(String(value))}</span>;
    case "url": {
      const raw = String(value).trim();
      let safeHref: string | null = null;
      try {
        const parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
          safeHref = parsed.toString();
        }
      } catch {
        safeHref = null;
      }
      if (!safeHref) {
        return <span className="text-xs text-foreground truncate max-w-[160px] block">{raw}</span>;
      }
      return (
        <a
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={e => e.stopPropagation()}
          className="inline-flex items-center gap-1 text-xs text-primary hover:underline max-w-[160px] truncate"
        >
          <span className="truncate">{raw.replace(/^https?:\/\//i, "")}</span>
          <ExternalLink className="h-3 w-3 shrink-0" />
        </a>
      );
    }
    case "select":
      return (
        <span className="inline-flex items-center rounded-md border border-border bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
          {String(value)}
        </span>
      );
    case "multiselect": {
      const items = Array.isArray(value) ? value : [String(value)];
      if (items.length === 0) return <span className="text-muted-foreground/60">-</span>;
      return (
        <div className="flex flex-wrap gap-1">
          {items.slice(0, 3).map((item, idx) => (
            <span
              key={idx}
              className="inline-flex items-center rounded-md border border-border bg-secondary px-1.5 py-0.5 text-[11px] font-medium text-secondary-foreground"
            >
              {String(item)}
            </span>
          ))}
        </div>
      );
    }
    default:
      return <span className="text-xs text-foreground truncate max-w-[180px] block">{String(value)}</span>;
  }
}

export function CustomFieldsEditor({
  definitions,
  values,
  onChange,
  compact = false,
}: {
  definitions: FieldDefItem[];
  values: Record<string, unknown>;
  onChange: (nextValues: Record<string, unknown>) => void;
  compact?: boolean;
}) {
  if (definitions.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        No custom fields defined yet. Add typed attributes under Schema Settings.
      </p>
    );
  }

  const setField = (key: string, val: unknown) => {
    onChange({
      ...values,
      [key]: val,
    });
  };

  return (
    <div className={compact ? "grid grid-cols-1 sm:grid-cols-2 gap-3" : "space-y-3.5"}>
      {definitions.map(def => {
        const currentVal = values?.[def.fieldKey];

        if (def.fieldType === "checkbox") {
          return (
            <div
              key={def.id}
              className="flex items-center justify-between rounded-md border border-border bg-background/60 px-3 py-2"
            >
              <Label htmlFor={`cf-${def.fieldKey}`} className="text-xs font-medium text-foreground">
                {def.label}
              </Label>
              <Checkbox
                id={`cf-${def.fieldKey}`}
                checked={Boolean(currentVal)}
                onCheckedChange={checked => setField(def.fieldKey, Boolean(checked))}
              />
            </div>
          );
        }

        if (def.fieldType === "select") {
          const strVal = currentVal ? String(currentVal) : "__empty__";
          return (
            <div key={def.id} className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">{def.label}</Label>
              <Select
                value={strVal}
                onValueChange={val => setField(def.fieldKey, val === "__empty__" ? null : val)}
              >
                <SelectTrigger className="h-9 text-xs bg-background">
                  <SelectValue placeholder={`Select ${def.label.toLowerCase()}`} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__empty__">None</SelectItem>
                  {def.options.map(opt => (
                    <SelectItem key={opt} value={opt}>
                      {opt}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          );
        }

        if (def.fieldType === "multiselect") {
          const selected = Array.isArray(currentVal) ? currentVal.map(String) : [];
          const toggleOpt = (opt: string) => {
            const exists = selected.includes(opt);
            const next = exists ? selected.filter(x => x !== opt) : [...selected, opt];
            setField(def.fieldKey, next);
          };
          return (
            <div key={def.id} className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">{def.label}</Label>
              <div className="flex flex-wrap gap-1.5 rounded-md border border-border bg-background p-2">
                {def.options.length === 0 ? (
                  <span className="text-xs text-muted-foreground">No options configured</span>
                ) : (
                  def.options.map(opt => {
                    const active = selected.includes(opt);
                    return (
                      <button
                        type="button"
                        key={opt}
                        onClick={() => toggleOpt(opt)}
                        className={`rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                          active
                            ? "bg-primary text-primary-foreground"
                            : "bg-secondary text-secondary-foreground hover:bg-secondary/80"
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          );
        }

        const inputType =
          def.fieldType === "number" || def.fieldType === "currency"
            ? "number"
            : def.fieldType === "date"
              ? "date"
              : def.fieldType === "url"
                ? "url"
                : "text";

        return (
          <div key={def.id} className="space-y-1.5">
            <Label htmlFor={`cf-${def.fieldKey}`} className="text-xs font-medium text-muted-foreground">
              {def.label}
            </Label>
            <Input
              id={`cf-${def.fieldKey}`}
              type={inputType}
              value={currentVal === null || currentVal === undefined ? "" : String(currentVal)}
              placeholder={def.fieldType === "url" ? "https://..." : `Enter ${def.label.toLowerCase()}`}
              className="h-9 text-xs bg-background"
              onChange={e => {
                const raw = e.target.value;
                if (def.fieldType === "number" || def.fieldType === "currency") {
                  setField(def.fieldKey, raw === "" ? null : Number(raw));
                } else {
                  setField(def.fieldKey, raw);
                }
              }}
            />
          </div>
        );
      })}
    </div>
  );
}
