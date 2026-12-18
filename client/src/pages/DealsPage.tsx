import { CustomFieldCell } from "@/components/CustomFieldsEditor";
import { DealsBoardSkeleton, TableRowsSkeleton } from "@/components/PageSkeletons";
import { QuickCreateModals } from "@/components/QuickCreateModals";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { trpc } from "@/lib/trpc";
import {
  formatCurrency,
  formatRelativeDays,
  formatShortDate,
  serializeCsv,
  STAGE_COLORS,
  type SavedViewFilters,
} from "@shared/crm";
import {
  Bookmark,
  Columns3,
  Download,
  Kanban,
  List,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearch } from "wouter";
import { toast } from "sonner";

const CORE_DEAL_COLUMNS = [
  { key: "title", label: "Title" },
  { key: "company", label: "Company" },
  { key: "stage", label: "Stage" },
  { key: "value", label: "Value" },
  { key: "expectedCloseDate", label: "Close Date" },
  { key: "nextStep", label: "Next Step" },
  { key: "lastActivityAt", label: "Last Activity" },
];

export default function DealsPage() {
  const searchString = useSearch();
  const utils = trpc.useUtils();

  const { data: wsData } = trpc.workspace.get.useQuery();
  const { data: pipelines = [] } = trpc.pipelines.list.useQuery();
  const { data: customFields = [] } = trpc.customFields.list.useQuery({ entityType: "deal" });
  const { data: savedViews = [] } = trpc.savedViews.list.useQuery({ entityType: "deal" });

  const [selectedPipelineId, setSelectedPipelineId] = useState<number | null>(null);
  const [layout, setLayout] = useState<"board" | "table">("board");
  const [searchQuery, setSearchQuery] = useState("");
  const [staleOnly, setStaleOnly] = useState(false);
  const [stageFilter, setStageFilter] = useState<string>("all");
  const [minValue, setMinValue] = useState<number | undefined>(undefined);
  const [sortBy, setSortBy] = useState<string>("value");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [visibleColumns, setVisibleColumns] = useState<string[]>([
    "title",
    "company",
    "stage",
    "value",
    "expectedCloseDate",
    "nextStep",
  ]);
  const [activeViewId, setActiveViewId] = useState<number | null>(null);

  const [draggingDealId, setDraggingDealId] = useState<number | null>(null);
  const [dragOverStageId, setDragOverStageId] = useState<number | null>(null);

  const [createModal, setCreateModal] = useState<{ open: boolean; stageId?: number }>({
    open: false,
  });
  const [saveViewOpen, setSaveViewOpen] = useState(false);
  const [newViewName, setNewViewName] = useState("");

  useEffect(() => {
    if (pipelines.length > 0 && selectedPipelineId === null) {
      const def = pipelines.find(p => p.isDefault) ?? pipelines[0];
      setSelectedPipelineId(def.id);
    }
  }, [pipelines, selectedPipelineId]);

  useEffect(() => {
    if (customFields.length > 0 && activeViewId === null) {
      const defaultCfKeys = customFields.filter(f => f.showInTable).map(f => `cf:${f.fieldKey}`);
      setVisibleColumns(prev => Array.from(new Set([...prev, ...defaultCfKeys])));
    }
  }, [customFields, activeViewId]);

  useEffect(() => {
    const params = new URLSearchParams(searchString);
    const viewIdParam = params.get("viewId");
    if (!viewIdParam || savedViews.length === 0) return;
    const found = savedViews.find(v => v.id === Number(viewIdParam));
    if (found) applySavedView(found);
  }, [searchString, savedViews]);

  const applySavedView = (view: (typeof savedViews)[number]) => {
    setActiveViewId(view.id);
    setLayout(view.layout);
    if (view.pipelineId) setSelectedPipelineId(view.pipelineId);
    const f = (view.filters ?? {}) as SavedViewFilters;
    setSearchQuery(f.search ?? "");
    setStaleOnly(Boolean(f.staleOnly));
    setMinValue(typeof f.minValue === "number" ? f.minValue : undefined);
    setStageFilter(f.stageIds && f.stageIds.length === 1 ? String(f.stageIds[0]) : "all");
    setSortBy(view.sortBy || "value");
    setSortDir(view.sortDir || "desc");
    if (view.visibleColumns && view.visibleColumns.length > 0) {
      setVisibleColumns(view.visibleColumns);
    }
  };

  const resetFilters = () => {
    setActiveViewId(null);
    setSearchQuery("");
    setStaleOnly(false);
    setStageFilter("all");
    setMinValue(undefined);
  };

  const currentPipeline =
    pipelines.find(p => p.id === selectedPipelineId) ?? pipelines[0] ?? null;

  const { data: deals = [], isLoading } = trpc.deals.list.useQuery(
    { pipelineId: currentPipeline?.id },
    { enabled: Boolean(currentPipeline?.id) }
  );

  const moveStage = trpc.deals.moveStage.useMutation({
    onSuccess: () => {
      utils.deals.list.invalidate();
      utils.overview.get.invalidate();
      utils.data.listEvents.invalidate();
    },
    onError: err => toast.error(err.message),
  });

  const createView = trpc.savedViews.create.useMutation({
    onSuccess: created => {
      toast.success(`Saved view "${created.name}"`);
      setNewViewName("");
      setSaveViewOpen(false);
      setActiveViewId(created.id);
      utils.savedViews.list.invalidate();
    },
    onError: err => toast.error(err.message),
  });

  const deleteView = trpc.savedViews.delete.useMutation({
    onSuccess: () => {
      toast.success("View removed");
      setActiveViewId(null);
      utils.savedViews.list.invalidate();
    },
  });

  const filteredDeals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = deals.filter(d => {
      if (staleOnly && !d.isStale) return false;
      if (stageFilter !== "all" && d.stageId !== Number(stageFilter)) return false;
      if (minValue !== undefined && d.value < minValue) return false;
      if (q) {
        const hay = [
          d.title,
          d.companyName ?? "",
          d.primaryContactName ?? "",
          d.stageName,
          d.nextStep ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === "value") cmp = a.value - b.value;
      else if (sortBy === "title") cmp = a.title.localeCompare(b.title);
      else if (sortBy === "expectedCloseDate") {
        cmp = (a.expectedCloseDate ?? "9999-12-31").localeCompare(
          b.expectedCloseDate ?? "9999-12-31"
        );
      } else if (sortBy === "lastActivityAt") {
        cmp = new Date(a.lastActivityAt).getTime() - new Date(b.lastActivityAt).getTime();
      } else {
        cmp = new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [deals, searchQuery, staleOnly, stageFilter, minValue, sortBy, sortDir]);

  const handleExportCsv = () => {
    const cfHeaders = customFields.map(f => f.label);
    const headers = [
      "Title",
      "Company",
      "Stage",
      "Value",
      "Currency",
      "Close Date",
      "Owner",
      "Next Step",
      ...cfHeaders,
    ];
    const rows = filteredDeals.map(d => {
      const base: Record<string, unknown> = {
        Title: d.title,
        Company: d.companyName ?? "",
        Stage: d.stageName,
        Value: d.value,
        Currency: d.currency,
        "Close Date": d.expectedCloseDate ?? "",
        Owner: d.ownerName,
        "Next Step": d.nextStep ?? "",
      };
      for (const cf of customFields) {
        base[cf.label] = d.customFields?.[cf.fieldKey] ?? "";
      }
      return base;
    });

    const csv = serializeCsv(headers, rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(currentPipeline?.name ?? "pipeline").toLowerCase().replace(/\s+/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Exported CSV");
  };

  const settings = wsData?.settings;
  const currency = settings?.currency ?? "USD";
  const dealPlural = settings?.dealLabelPlural ?? "Deals";
  const dealSingular = settings?.dealLabelSingular ?? "Deal";
  const hasActiveFilter = Boolean(searchQuery || staleOnly || stageFilter !== "all" || minValue);

  const toggleColumn = (colKey: string) => {
    setVisibleColumns(prev =>
      prev.includes(colKey) ? prev.filter(c => c !== colKey) : [...prev, colKey]
    );
  };

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Sticky 48px Header */}
      <header className="sticky top-0 z-20 flex h-12 items-center justify-between gap-3 border-b border-border bg-background/95 backdrop-blur-xs px-5">
        <div className="flex items-center gap-2.5 min-w-0">
          <h1 className="text-[13px] font-medium text-foreground">{dealPlural}</h1>
          {pipelines.length > 0 && (
            <>
              <span className="text-border">/</span>
              <Select
                value={currentPipeline ? String(currentPipeline.id) : ""}
                onValueChange={val => {
                  setSelectedPipelineId(Number(val));
                  setStageFilter("all");
                }}
              >
                <SelectTrigger className="h-7 w-auto gap-1.5 border-0 bg-transparent px-1.5 text-[13px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground shadow-none">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {pipelines.map(p => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {/* Segmented View Toggle */}
          <div className="inline-flex items-center rounded-md bg-secondary/80 p-0.5 mr-1">
            <button
              type="button"
              onClick={() => setLayout("board")}
              className={`inline-flex h-6 items-center gap-1 rounded-[4px] px-2 text-[12px] font-medium transition-colors ${
                layout === "board"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Kanban className="h-3 w-3" strokeWidth={1.75} />
              Board
            </button>
            <button
              type="button"
              onClick={() => setLayout("table")}
              className={`inline-flex h-6 items-center gap-1 rounded-[4px] px-2 text-[12px] font-medium transition-colors ${
                layout === "table"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <List className="h-3 w-3" strokeWidth={1.75} />
              Table
            </button>
          </div>

          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[12px] text-muted-foreground hover:text-foreground hidden sm:inline-flex"
            onClick={() => setSaveViewOpen(true)}
          >
            <Bookmark className="h-3.5 w-3.5 mr-1" strokeWidth={1.75} />
            Save view
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[12px] text-muted-foreground hover:text-foreground hidden sm:inline-flex"
            onClick={handleExportCsv}
          >
            <Download className="h-3.5 w-3.5 mr-1" strokeWidth={1.75} />
            Export
          </Button>
          <Button
            size="sm"
            className="h-7 px-2.5 text-[12px] bg-foreground text-background hover:bg-foreground/90"
            onClick={() => setCreateModal({ open: true })}
          >
            <Plus className="h-3.5 w-3.5 mr-1" strokeWidth={1.75} />
            New {dealSingular}
          </Button>
        </div>
      </header>

      {/* Quiet 40px Filter & Views Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 px-5 py-1.5 bg-background">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative w-44 sm:w-52">
            <Search
              className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground/70"
              strokeWidth={1.75}
            />
            <input
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={`Filter ${dealPlural.toLowerCase()}...`}
              className="h-7 w-full rounded-[5px] bg-transparent pl-7 pr-2 text-[12px] text-foreground placeholder:text-muted-foreground/70 hover:bg-secondary/60 focus:bg-secondary/70 focus:outline-none transition-colors"
            />
          </div>

          <button
            type="button"
            onClick={() => setStaleOnly(prev => !prev)}
            className={`inline-flex h-7 items-center gap-1.5 rounded-[5px] px-2 text-[12px] font-medium transition-colors ${
              staleOnly
                ? "bg-amber-500/12 text-amber-700 dark:text-amber-300"
                : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            Quiet only
          </button>

          {layout === "table" && currentPipeline && (
            <Select value={stageFilter} onValueChange={setStageFilter}>
              <SelectTrigger className="h-7 w-auto gap-1 border-0 bg-transparent px-2 text-[12px] text-muted-foreground hover:bg-secondary/70 hover:text-foreground shadow-none">
                <SelectValue placeholder="All stages" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All stages</SelectItem>
                {currentPipeline.stages.map(s => (
                  <SelectItem key={s.id} value={String(s.id)}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Select
            value={`${sortBy}:${sortDir}`}
            onValueChange={v => {
              const [field, dir] = v.split(":");
              setSortBy(field);
              setSortDir(dir as "asc" | "desc");
            }}
          >
            <SelectTrigger className="h-7 w-auto gap-1 border-0 bg-transparent px-2 text-[12px] text-muted-foreground hover:bg-secondary/70 hover:text-foreground shadow-none">
              <SlidersHorizontal className="h-3 w-3" strokeWidth={1.75} />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="value:desc">Value (high to low)</SelectItem>
              <SelectItem value="value:asc">Value (low to high)</SelectItem>
              <SelectItem value="expectedCloseDate:asc">Close date</SelectItem>
              <SelectItem value="lastActivityAt:asc">Least recent</SelectItem>
              <SelectItem value="title:asc">Title (A-Z)</SelectItem>
            </SelectContent>
          </Select>

          {layout === "table" && (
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
                <p className="text-[11px] font-medium text-muted-foreground">Core fields</p>
                {CORE_DEAL_COLUMNS.map(col => (
                  <label
                    key={col.key}
                    className="flex items-center gap-2 text-[12px] text-foreground cursor-pointer"
                  >
                    <Checkbox
                      checked={visibleColumns.includes(col.key)}
                      onCheckedChange={() => toggleColumn(col.key)}
                    />
                    {col.label}
                  </label>
                ))}
                {customFields.length > 0 && (
                  <>
                    <p className="pt-2 text-[11px] font-medium text-muted-foreground border-t border-border">
                      Custom fields
                    </p>
                    {customFields.map(cf => {
                      const key = `cf:${cf.fieldKey}`;
                      return (
                        <label
                          key={cf.id}
                          className="flex items-center gap-2 text-[12px] text-foreground cursor-pointer"
                        >
                          <Checkbox
                            checked={visibleColumns.includes(key)}
                            onCheckedChange={() => toggleColumn(key)}
                          />
                          {cf.label}
                        </label>
                      );
                    })}
                  </>
                )}
              </PopoverContent>
            </Popover>
          )}

          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex h-7 items-center gap-1 rounded-[5px] px-2 text-[12px] text-muted-foreground hover:text-foreground"
            >
              <X className="h-3 w-3" strokeWidth={1.75} />
              Clear
            </button>
          )}
        </div>

        {savedViews.length > 0 && (
          <div className="flex items-center gap-1 overflow-x-auto max-w-full">
            {savedViews.map(sv => {
              const isSelected = activeViewId === sv.id;
              return (
                <div
                  key={sv.id}
                  className={`inline-flex h-6 items-center rounded-[5px] text-[12px] transition-colors ${
                    isSelected
                      ? "bg-secondary text-foreground font-medium"
                      : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => applySavedView(sv)}
                    className="px-2 whitespace-nowrap"
                  >
                    {sv.name}
                  </button>
                  {isSelected && (
                    <button
                      type="button"
                      onClick={() => deleteView.mutate({ id: sv.id })}
                      className="pr-1.5 text-muted-foreground hover:text-destructive"
                      title="Delete saved view"
                    >
                      <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Main Content */}
      {isLoading || !currentPipeline ? (
        layout === "board" ? (
          <DealsBoardSkeleton />
        ) : (
          <div className="flex-1 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <tbody className="divide-y divide-border/60">
                <TableRowsSkeleton columns={Math.max(5, visibleColumns.length)} rows={7} />
              </tbody>
            </table>
          </div>
        )
      ) : layout === "board" ? (
        /* Linear-style Open-Lane Kanban */
        <div className="flex-1 overflow-x-auto bg-muted/35 px-5 py-4">
          <div className="flex gap-5 min-w-max pb-4 items-start">
            {currentPipeline.stages.map(stage => {
              const stageDeals = filteredDeals.filter(d => d.stageId === stage.id);
              const stageTotal = stageDeals.reduce((sum, d) => sum + d.value, 0);
              const colorCfg =
                STAGE_COLORS[stage.color as keyof typeof STAGE_COLORS] ?? STAGE_COLORS.slate;
              const isDropTarget = dragOverStageId === stage.id;

              return (
                <div
                  key={stage.id}
                  onDragOver={e => {
                    e.preventDefault();
                    setDragOverStageId(stage.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverStageId === stage.id) setDragOverStageId(null);
                  }}
                  onDrop={e => {
                    e.preventDefault();
                    setDragOverStageId(null);
                    const dealIdStr = e.dataTransfer.getData("text/plain");
                    const dealId = Number(dealIdStr) || draggingDealId;
                    setDraggingDealId(null);
                    if (!dealId) return;
                    const deal = deals.find(d => d.id === dealId);
                    if (deal && deal.stageId !== stage.id) {
                      moveStage.mutate({ id: dealId, stageId: stage.id });
                    }
                  }}
                  className={`w-[280px] shrink-0 rounded-lg transition-colors flex flex-col max-h-[calc(100dvh-132px)] ${
                    isDropTarget ? "bg-primary/6 ring-1 ring-primary/30 p-1.5 -m-1.5" : ""
                  }`}
                >
                  {/* Open lane header */}
                  <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`h-2 w-2 rounded-full shrink-0 ${colorCfg.dot}`} />
                      <span className="text-[13px] font-medium text-foreground truncate">
                        {stage.name}
                      </span>
                      <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                        {stageDeals.length}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                        {formatCurrency(stageTotal, currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCreateModal({ open: true, stageId: stage.id })}
                        className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
                        title={`Add ${dealSingular.toLowerCase()}`}
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>

                  {/* Cards */}
                  <div className="space-y-2 overflow-y-auto flex-1 pr-0.5">
                    {stageDeals.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-border/80 py-8 text-center text-[12px] text-muted-foreground/70">
                        Empty
                      </div>
                    ) : (
                      stageDeals.map(deal => (
                        <div
                          key={deal.id}
                          draggable
                          onDragStart={e => {
                            setDraggingDealId(deal.id);
                            e.dataTransfer.setData("text/plain", String(deal.id));
                            e.dataTransfer.effectAllowed = "move";
                          }}
                          onDragEnd={() => {
                            setDraggingDealId(null);
                            setDragOverStageId(null);
                          }}
                          className={`group rounded-lg border border-border/90 bg-card px-3.5 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-all hover:border-foreground/20 ${
                            draggingDealId === deal.id ? "opacity-45" : ""
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <Link
                              href={`/deals/${deal.id}`}
                              className="text-[13px] font-medium text-foreground hover:text-primary leading-snug line-clamp-2"
                            >
                              {deal.title}
                            </Link>
                            {deal.isStale && (
                              <span
                                className="shrink-0 font-mono text-[10px] font-medium text-amber-600 dark:text-amber-400 tabular-nums"
                                title={`Quiet ${deal.daysSinceActivity}d`}
                              >
                                {deal.daysSinceActivity}d
                              </span>
                            )}
                          </div>

                          <div className="mt-2 flex items-center justify-between text-[12px]">
                            <span className="text-muted-foreground truncate max-w-[140px]">
                              {deal.companyName || "No account"}
                            </span>
                            <span className="font-mono font-medium tabular-nums text-foreground">
                              {formatCurrency(deal.value, deal.currency)}
                            </span>
                          </div>

                          <div className="mt-2.5 flex items-center justify-between text-[11px] text-muted-foreground/85">
                            <span className="truncate max-w-[165px]">
                              {deal.nextStep || deal.ownerName}
                            </span>
                            {deal.expectedCloseDate && (
                              <span className="font-mono tabular-nums shrink-0">
                                {formatShortDate(deal.expectedCloseDate)}
                              </span>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Edge-to-Edge Linear Table */
        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border bg-muted/35 text-[11px] font-medium text-muted-foreground">
                {visibleColumns.includes("title") && <th className="h-9 px-5 font-medium">Title</th>}
                {visibleColumns.includes("company") && (
                  <th className="h-9 px-4 font-medium">
                    {settings?.companyLabelSingular ?? "Company"}
                  </th>
                )}
                {visibleColumns.includes("stage") && <th className="h-9 px-4 font-medium">Stage</th>}
                {visibleColumns.includes("value") && (
                  <th className="h-9 px-4 text-right font-medium">Value</th>
                )}
                {visibleColumns.includes("expectedCloseDate") && (
                  <th className="h-9 px-4 font-medium">Close date</th>
                )}
                {visibleColumns.includes("nextStep") && (
                  <th className="h-9 px-4 font-medium">Next step</th>
                )}
                {visibleColumns.includes("lastActivityAt") && (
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
              {filteredDeals.length === 0 ? (
                <tr>
                  <td
                    colSpan={visibleColumns.length + 1}
                    className="px-5 py-12 text-center text-muted-foreground"
                  >
                    No {dealPlural.toLowerCase()} match your filters.
                  </td>
                </tr>
              ) : (
                filteredDeals.map(deal => (
                  <tr key={deal.id} className="hover:bg-muted/35 transition-colors">
                    {visibleColumns.includes("title") && (
                      <td className="px-5 py-2.5 font-medium text-foreground max-w-[280px]">
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/deals/${deal.id}`}
                            className="hover:text-primary truncate"
                          >
                            {deal.title}
                          </Link>
                          {deal.isStale && (
                            <span className="shrink-0 font-mono text-[10px] text-amber-600 dark:text-amber-400">
                              {deal.daysSinceActivity}d
                            </span>
                          )}
                        </div>
                      </td>
                    )}
                    {visibleColumns.includes("company") && (
                      <td className="px-4 py-2.5 text-muted-foreground whitespace-nowrap">
                        {deal.companyId && deal.companyName ? (
                          <Link
                            href={`/companies/${deal.companyId}`}
                            className="hover:text-foreground"
                          >
                            {deal.companyName}
                          </Link>
                        ) : (
                          "-"
                        )}
                      </td>
                    )}
                    {visibleColumns.includes("stage") && (
                      <td className="px-4 py-2.5">
                        <Select
                          value={String(deal.stageId)}
                          onValueChange={val =>
                            moveStage.mutate({ id: deal.id, stageId: Number(val) })
                          }
                        >
                          <SelectTrigger className="h-7 w-auto min-w-[115px] border-0 bg-transparent px-1.5 text-[12px] text-foreground hover:bg-secondary shadow-none">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {currentPipeline.stages.map(s => (
                              <SelectItem key={s.id} value={String(s.id)}>
                                {s.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </td>
                    )}
                    {visibleColumns.includes("value") && (
                      <td className="px-4 py-2.5 text-right font-mono text-[12px] font-medium tabular-nums whitespace-nowrap">
                        {formatCurrency(deal.value, deal.currency)}
                      </td>
                    )}
                    {visibleColumns.includes("expectedCloseDate") && (
                      <td className="px-4 py-2.5 font-mono text-[12px] text-muted-foreground tabular-nums whitespace-nowrap">
                        {formatShortDate(deal.expectedCloseDate)}
                      </td>
                    )}
                    {visibleColumns.includes("nextStep") && (
                      <td className="px-4 py-2.5 text-[12px] text-muted-foreground max-w-[220px] truncate">
                        {deal.nextStep || "-"}
                      </td>
                    )}
                    {visibleColumns.includes("lastActivityAt") && (
                      <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                        {formatRelativeDays(deal.lastActivityAt)}
                      </td>
                    )}
                    {customFields
                      .filter(cf => visibleColumns.includes(`cf:${cf.fieldKey}`))
                      .map(cf => (
                        <td key={cf.id} className="px-4 py-2.5 whitespace-nowrap">
                          <CustomFieldCell
                            def={cf}
                            value={deal.customFields?.[cf.fieldKey]}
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
      )}

      {/* Save View Dialog */}
      <Dialog open={saveViewOpen} onOpenChange={setSaveViewOpen}>
        <DialogContent className="sm:max-w-[380px]">
          <form
            onSubmit={e => {
              e.preventDefault();
              if (!newViewName.trim()) return;
              createView.mutate({
                name: newViewName.trim(),
                entityType: "deal",
                layout,
                pipelineId: currentPipeline?.id ?? null,
                filters: {
                  ...(searchQuery ? { search: searchQuery } : {}),
                  ...(staleOnly ? { staleOnly: true } : {}),
                  ...(stageFilter !== "all" ? { stageIds: [Number(stageFilter)] } : {}),
                  ...(minValue !== undefined ? { minValue } : {}),
                },
                sortBy,
                sortDir,
                visibleColumns,
                pinned: true,
              });
            }}
            className="space-y-4"
          >
            <DialogHeader>
              <DialogTitle>Save view</DialogTitle>
              <DialogDescription>
                Pin this layout, filter, and column setup to your sidebar.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="sv-name" className="text-xs font-medium">
                Name
              </Label>
              <Input
                id="sv-name"
                autoFocus
                required
                value={newViewName}
                onChange={e => setNewViewName(e.target.value)}
                placeholder="e.g. Closing this quarter"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSaveViewOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!newViewName.trim() || createView.isPending}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <QuickCreateModals
        kind={createModal.open ? "deal" : null}
        initialPipelineId={currentPipeline?.id}
        initialStageId={createModal.stageId}
        onClose={() => setCreateModal({ open: false })}
      />
    </div>
  );
}
