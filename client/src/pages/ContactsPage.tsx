import { CustomFieldCell } from "@/components/CustomFieldsEditor";
import { TableRowsSkeleton } from "@/components/PageSkeletons";
import { QuickCreateModals } from "@/components/QuickCreateModals";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { trpc } from "@/lib/trpc";
import { formatRelativeDays, serializeCsv, type SavedViewFilters } from "@shared/crm";
import { Columns3, Download, Plus, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearch } from "wouter";
import { toast } from "sonner";

const CORE_CONTACT_COLS = [
  { key: "name", label: "Name" },
  { key: "company", label: "Company" },
  { key: "title", label: "Title" },
  { key: "email", label: "Email" },
  { key: "status", label: "Status" },
  { key: "deals", label: "Deals" },
  { key: "lastContactedAt", label: "Last contacted" },
];

const STATUS_DOTS: Record<string, string> = {
  lead: "bg-sky-500",
  active: "bg-indigo-500",
  customer: "bg-emerald-500",
  archived: "bg-zinc-400",
};

export default function ContactsPage() {
  const searchString = useSearch();
  const { data: wsData } = trpc.workspace.get.useQuery();
  const { data: contacts = [], isLoading } = trpc.contacts.list.useQuery();
  const { data: customFields = [] } = trpc.customFields.list.useQuery({ entityType: "contact" });
  const { data: savedViews = [] } = trpc.savedViews.list.useQuery({ entityType: "contact" });

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [cfFilter, setCfFilter] = useState<{ key: string; value: string } | null>(null);
  const [visibleColumns, setVisibleColumns] = useState<string[]>([
    "name",
    "company",
    "title",
    "email",
    "status",
    "deals",
    "lastContactedAt",
  ]);
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    if (customFields.length > 0) {
      const defaults = customFields.filter(f => f.showInTable).map(f => `cf:${f.fieldKey}`);
      setVisibleColumns(prev => Array.from(new Set([...prev, ...defaults])));
    }
  }, [customFields]);

  useEffect(() => {
    const params = new URLSearchParams(searchString);
    const viewId = params.get("viewId");
    if (!viewId || savedViews.length === 0) return;
    const found = savedViews.find(v => v.id === Number(viewId));
    if (found) {
      const f = (found.filters ?? {}) as SavedViewFilters;
      setQuery(f.search ?? "");
      setStatusFilter(f.status ?? "all");
      if (f.customFieldKey && f.customFieldValue) {
        setCfFilter({ key: f.customFieldKey, value: f.customFieldValue });
      } else {
        setCfFilter(null);
      }
      if (found.visibleColumns?.length) setVisibleColumns(found.visibleColumns);
    }
  }, [searchString, savedViews]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return contacts.filter(c => {
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      if (cfFilter && String(c.customFields?.[cfFilter.key] ?? "") !== cfFilter.value) {
        return false;
      }
      if (q) {
        const hay = [c.fullName, c.email ?? "", c.title ?? "", c.companyName ?? ""]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [contacts, query, statusFilter, cfFilter]);

  const handleExport = () => {
    const headers = [
      "First Name",
      "Last Name",
      "Email",
      "Phone",
      "Title",
      "Company",
      "Status",
      ...customFields.map(f => f.label),
    ];
    const rows = filtered.map(c => {
      const row: Record<string, unknown> = {
        "First Name": c.firstName,
        "Last Name": c.lastName,
        Email: c.email ?? "",
        Phone: c.phone ?? "",
        Title: c.title ?? "",
        Company: c.companyName ?? "",
        Status: c.status,
      };
      for (const cf of customFields) {
        row[cf.label] = c.customFields?.[cf.fieldKey] ?? "";
      }
      return row;
    });
    const csv = serializeCsv(headers, rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "contacts.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Exported CSV");
  };

  const settings = wsData?.settings;
  const toggleCol = (key: string) =>
    setVisibleColumns(prev =>
      prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
    );

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <header className="sticky top-0 z-20 flex h-12 items-center justify-between border-b border-border bg-background/95 backdrop-blur-xs px-5">
        <div className="flex items-center gap-2">
          <h1 className="text-[13px] font-medium text-foreground">
            {settings?.contactLabelPlural ?? "Contacts"}
          </h1>
          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
            {filtered.length}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[12px] text-muted-foreground hover:text-foreground"
            onClick={handleExport}
          >
            <Download className="h-3.5 w-3.5 mr-1" strokeWidth={1.75} />
            Export
          </Button>
          <Button
            size="sm"
            className="h-7 px-2.5 text-[12px] bg-foreground text-background hover:bg-foreground/90"
            onClick={() => setCreateOpen(true)}
          >
            <Plus className="h-3.5 w-3.5 mr-1" strokeWidth={1.75} />
            New {settings?.contactLabelSingular ?? "Contact"}
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-1.5 border-b border-border/80 px-5 py-1.5 bg-background">
        <div className="relative w-52">
          <Search
            className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground/70"
            strokeWidth={1.75}
          />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Filter people..."
            className="h-7 w-full rounded-[5px] bg-transparent pl-7 pr-2 text-[12px] text-foreground placeholder:text-muted-foreground/70 hover:bg-secondary/60 focus:bg-secondary/70 focus:outline-none transition-colors"
          />
        </div>

        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="h-7 w-auto gap-1 border-0 bg-transparent px-2 text-[12px] text-muted-foreground hover:bg-secondary/70 hover:text-foreground shadow-none">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="lead">Lead</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="customer">Customer</SelectItem>
            <SelectItem value="archived">Archived</SelectItem>
          </SelectContent>
        </Select>

        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="inline-flex h-7 items-center gap-1.5 rounded-[5px] px-2 text-[12px] text-muted-foreground hover:bg-secondary/70 hover:text-foreground transition-colors"
            >
              <Columns3 className="h-3 w-3" strokeWidth={1.75} />
              Columns
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-52 p-3 space-y-2">
            {CORE_CONTACT_COLS.map(col => (
              <label key={col.key} className="flex items-center gap-2 text-[12px] cursor-pointer">
                <Checkbox
                  checked={visibleColumns.includes(col.key)}
                  onCheckedChange={() => toggleCol(col.key)}
                />
                {col.label}
              </label>
            ))}
            {customFields.length > 0 && (
              <>
                <p className="pt-2 border-t border-border text-[11px] font-medium text-muted-foreground">
                  Custom fields
                </p>
                {customFields.map(cf => (
                  <label key={cf.id} className="flex items-center gap-2 text-[12px] cursor-pointer">
                    <Checkbox
                      checked={visibleColumns.includes(`cf:${cf.fieldKey}`)}
                      onCheckedChange={() => toggleCol(`cf:${cf.fieldKey}`)}
                    />
                    {cf.label}
                  </label>
                ))}
              </>
            )}
          </PopoverContent>
        </Popover>

        {cfFilter && (
          <span className="inline-flex h-6 items-center gap-1.5 rounded-[5px] bg-secondary px-2 text-[12px] font-medium text-foreground">
            {cfFilter.key}: {cfFilter.value}
            <button type="button" onClick={() => setCfFilter(null)}>
              <X className="h-3 w-3" strokeWidth={1.75} />
            </button>
          </span>
        )}
      </div>

      <div className="flex-1 overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-border bg-muted/35 text-[11px] font-medium text-muted-foreground">
              {visibleColumns.includes("name") && <th className="h-9 px-5 font-medium">Name</th>}
              {visibleColumns.includes("company") && (
                <th className="h-9 px-4 font-medium">
                  {settings?.companyLabelSingular ?? "Company"}
                </th>
              )}
              {visibleColumns.includes("title") && <th className="h-9 px-4 font-medium">Title</th>}
              {visibleColumns.includes("email") && <th className="h-9 px-4 font-medium">Email</th>}
              {visibleColumns.includes("status") && <th className="h-9 px-4 font-medium">Status</th>}
              {visibleColumns.includes("deals") && (
                <th className="h-9 px-4 text-right font-medium">
                  {settings?.dealLabelPlural ?? "Deals"}
                </th>
              )}
              {visibleColumns.includes("lastContactedAt") && (
                <th className="h-9 px-4 font-medium">Activity</th>
              )}
              {customFields
                .filter(cf => visibleColumns.includes(`cf:${cf.fieldKey}`))
                .map(cf => (
                  <th key={cf.id} className="h-9 px-4 font-medium whitespace-nowrap">
                    {cf.label}
                  </th>
                ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60 text-[13px]">
            {isLoading ? (
              <TableRowsSkeleton columns={Math.max(1, visibleColumns.length)} rows={6} />
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-5 py-12 text-center text-muted-foreground">
                  No matching people.
                </td>
              </tr>
            ) : (
              filtered.map(c => (
                <tr key={c.id} className="hover:bg-muted/35 transition-colors">
                  {visibleColumns.includes("name") && (
                    <td className="px-5 py-2.5 font-medium text-foreground whitespace-nowrap">
                      <Link href={`/contacts/${c.id}`} className="hover:text-primary">
                        {c.fullName}
                      </Link>
                    </td>
                  )}
                  {visibleColumns.includes("company") && (
                    <td className="px-4 py-2.5 text-muted-foreground whitespace-nowrap">
                      {c.companyId && c.companyName ? (
                        <Link href={`/companies/${c.companyId}`} className="hover:text-foreground">
                          {c.companyName}
                        </Link>
                      ) : (
                        "-"
                      )}
                    </td>
                  )}
                  {visibleColumns.includes("title") && (
                    <td className="px-4 py-2.5 text-muted-foreground max-w-[200px] truncate">
                      {c.title || "-"}
                    </td>
                  )}
                  {visibleColumns.includes("email") && (
                    <td className="px-4 py-2.5 font-mono text-[12px] text-muted-foreground whitespace-nowrap">
                      {c.email || "-"}
                    </td>
                  )}
                  {visibleColumns.includes("status") && (
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 text-[12px] capitalize text-muted-foreground">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            STATUS_DOTS[c.status] ?? "bg-zinc-400"
                          }`}
                        />
                        {c.status}
                      </span>
                    </td>
                  )}
                  {visibleColumns.includes("deals") && (
                    <td className="px-4 py-2.5 text-right font-mono text-[12px] tabular-nums text-muted-foreground">
                      {c.dealCount}
                    </td>
                  )}
                  {visibleColumns.includes("lastContactedAt") && (
                    <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                      {formatRelativeDays(c.lastContactedAt)}
                    </td>
                  )}
                  {customFields
                    .filter(cf => visibleColumns.includes(`cf:${cf.fieldKey}`))
                    .map(cf => (
                      <td key={cf.id} className="px-4 py-2.5 whitespace-nowrap">
                        <CustomFieldCell
                          def={cf}
                          value={c.customFields?.[cf.fieldKey]}
                          currency={settings?.currency ?? "USD"}
                        />
                      </td>
                    ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <QuickCreateModals kind={createOpen ? "contact" : null} onClose={() => setCreateOpen(false)} />
    </div>
  );
}
