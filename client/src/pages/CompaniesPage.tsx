import { CustomFieldCell } from "@/components/CustomFieldsEditor";
import { TableRowsSkeleton } from "@/components/PageSkeletons";
import { QuickCreateModals } from "@/components/QuickCreateModals";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { trpc } from "@/lib/trpc";
import { formatCurrency, serializeCsv } from "@shared/crm";
import { Columns3, Download, Plus, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";

const CORE_COMPANY_COLS = [
  { key: "name", label: "Name" },
  { key: "industry", label: "Industry" },
  { key: "location", label: "Location" },
  { key: "contacts", label: "Contacts" },
  { key: "openPipeline", label: "Open pipeline" },
  { key: "wonValue", label: "Won" },
];

export default function CompaniesPage() {
  const { data: wsData } = trpc.workspace.get.useQuery();
  const { data: companies = [], isLoading } = trpc.companies.list.useQuery();
  const { data: customFields = [] } = trpc.customFields.list.useQuery({ entityType: "company" });

  const [query, setQuery] = useState("");
  const [visibleColumns, setVisibleColumns] = useState<string[]>([
    "name",
    "industry",
    "location",
    "contacts",
    "openPipeline",
    "wonValue",
  ]);
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    if (customFields.length > 0) {
      const defaults = customFields.filter(f => f.showInTable).map(f => `cf:${f.fieldKey}`);
      setVisibleColumns(prev => Array.from(new Set([...prev, ...defaults])));
    }
  }, [customFields]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter(co =>
      [co.name, co.domain ?? "", co.industry ?? "", co.location ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [companies, query]);

  const settings = wsData?.settings;
  const currency = settings?.currency ?? "USD";

  const handleExport = () => {
    const headers = [
      "Name",
      "Domain",
      "Industry",
      "Size",
      "Location",
      "Contacts",
      "Open Pipeline",
      ...customFields.map(f => f.label),
    ];
    const rows = filtered.map(co => {
      const row: Record<string, unknown> = {
        Name: co.name,
        Domain: co.domain ?? "",
        Industry: co.industry ?? "",
        Size: co.size ?? "",
        Location: co.location ?? "",
        Contacts: co.contactCount,
        "Open Pipeline": co.openPipelineValue,
      };
      for (const cf of customFields) {
        row[cf.label] = co.customFields?.[cf.fieldKey] ?? "";
      }
      return row;
    });
    const csv = serializeCsv(headers, rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "companies.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Exported CSV");
  };

  const toggleCol = (key: string) =>
    setVisibleColumns(prev =>
      prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
    );

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <header className="sticky top-0 z-20 flex h-12 items-center justify-between border-b border-border bg-background/95 backdrop-blur-xs px-5">
        <div className="flex items-center gap-2">
          <h1 className="text-[13px] font-medium text-foreground">
            {settings?.companyLabelPlural ?? "Companies"}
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
            New {settings?.companyLabelSingular ?? "Company"}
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
            placeholder="Filter accounts..."
            className="h-7 w-full rounded-[5px] bg-transparent pl-7 pr-2 text-[12px] text-foreground placeholder:text-muted-foreground/70 hover:bg-secondary/60 focus:bg-secondary/70 focus:outline-none transition-colors"
          />
        </div>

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
            {CORE_COMPANY_COLS.map(col => (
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
      </div>

      <div className="flex-1 overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-border bg-muted/35 text-[11px] font-medium text-muted-foreground">
              {visibleColumns.includes("name") && <th className="h-9 px-5 font-medium">Name</th>}
              {visibleColumns.includes("industry") && (
                <th className="h-9 px-4 font-medium">Industry</th>
              )}
              {visibleColumns.includes("location") && (
                <th className="h-9 px-4 font-medium">Location</th>
              )}
              {visibleColumns.includes("contacts") && (
                <th className="h-9 px-4 text-right font-medium">
                  {settings?.contactLabelPlural ?? "Contacts"}
                </th>
              )}
              {visibleColumns.includes("openPipeline") && (
                <th className="h-9 px-4 text-right font-medium">Open pipeline</th>
              )}
              {visibleColumns.includes("wonValue") && (
                <th className="h-9 px-4 text-right font-medium">Won</th>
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
                  No matching accounts.
                </td>
              </tr>
            ) : (
              filtered.map(co => (
                <tr key={co.id} className="hover:bg-muted/35 transition-colors">
                  {visibleColumns.includes("name") && (
                    <td className="px-5 py-2.5 whitespace-nowrap">
                      <Link
                        href={`/companies/${co.id}`}
                        className="font-medium text-foreground hover:text-primary"
                      >
                        {co.name}
                      </Link>
                      {co.domain && (
                        <span className="ml-2 font-mono text-[11px] text-muted-foreground/80">
                          {co.domain}
                        </span>
                      )}
                    </td>
                  )}
                  {visibleColumns.includes("industry") && (
                    <td className="px-4 py-2.5 text-muted-foreground whitespace-nowrap">
                      {co.industry || "-"}
                    </td>
                  )}
                  {visibleColumns.includes("location") && (
                    <td className="px-4 py-2.5 text-muted-foreground whitespace-nowrap">
                      {co.location || "-"}
                    </td>
                  )}
                  {visibleColumns.includes("contacts") && (
                    <td className="px-4 py-2.5 text-right font-mono text-[12px] tabular-nums text-muted-foreground">
                      {co.contactCount}
                    </td>
                  )}
                  {visibleColumns.includes("openPipeline") && (
                    <td className="px-4 py-2.5 text-right font-mono text-[12px] font-medium tabular-nums text-foreground whitespace-nowrap">
                      {formatCurrency(co.openPipelineValue, currency)}
                    </td>
                  )}
                  {visibleColumns.includes("wonValue") && (
                    <td className="px-4 py-2.5 text-right font-mono text-[12px] tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                      {co.wonValue > 0 ? formatCurrency(co.wonValue, currency) : "-"}
                    </td>
                  )}
                  {customFields
                    .filter(cf => visibleColumns.includes(`cf:${cf.fieldKey}`))
                    .map(cf => (
                      <td key={cf.id} className="px-4 py-2.5 whitespace-nowrap">
                        <CustomFieldCell
                          def={cf}
                          value={co.customFields?.[cf.fieldKey]}
                          currency={currency}
                        />
                      </td>
                    ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <QuickCreateModals kind={createOpen ? "company" : null} onClose={() => setCreateOpen(false)} />
    </div>
  );
}
