import { SettingsRowsSkeleton } from "@/components/PageSkeletons";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import {
  FIELD_TYPE_LABELS,
  formatRelativeDays,
  parseCsv,
  STAGE_COLORS,
  type CustomFieldType,
  type EntityType,
  type PresetKey,
  type StageColorKey,
  type StageStatus,
} from "@shared/crm";
import { ArrowDown, ArrowUp, Check, Plus, Trash2, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

type SettingsTab = "pipelines" | "fields" | "vocabulary" | "data";

const CORE_IMPORT_TARGETS: Record<EntityType, { value: string; label: string }[]> = {
  contact: [
    { value: "firstName", label: "First Name" },
    { value: "lastName", label: "Last Name" },
    { value: "fullName", label: "Full Name (auto-split)" },
    { value: "email", label: "Email" },
    { value: "phone", label: "Phone" },
    { value: "title", label: "Job Title" },
    { value: "status", label: "Status" },
  ],
  company: [
    { value: "name", label: "Company Name" },
    { value: "domain", label: "Domain" },
    { value: "industry", label: "Industry" },
    { value: "size", label: "Size" },
    { value: "location", label: "Location" },
    { value: "website", label: "Website" },
    { value: "notes", label: "Notes" },
  ],
  deal: [
    { value: "title", label: "Title" },
    { value: "value", label: "Value" },
    { value: "expectedCloseDate", label: "Close Date (YYYY-MM-DD)" },
    { value: "ownerName", label: "Owner" },
    { value: "nextStep", label: "Next Step" },
  ],
};

export default function SettingsPage() {
  const utils = trpc.useUtils();
  const [tab, setTab] = useState<SettingsTab>("pipelines");

  const { data: wsData, isLoading: wsLoading } = trpc.workspace.get.useQuery();
  const { data: pipelines = [], isLoading: pipelinesLoading } = trpc.pipelines.list.useQuery();
  const { data: allFields = [], isLoading: fieldsLoading } = trpc.customFields.list.useQuery();
  const { data: events = [], isLoading: eventsLoading } = trpc.data.listEvents.useQuery({ limit: 40 });

  const [newPipeName, setNewPipeName] = useState("");
  const [newPipeDesc, setNewPipeDesc] = useState("");
  const [stageDraftByPipe, setStageDraftByPipe] = useState<
    Record<number, { name: string; color: StageColorKey; status: StageStatus; probability: string }>
  >({});

  const [fieldEntityTab, setFieldEntityTab] = useState<EntityType>("deal");
  const [newFieldLabel, setNewFieldLabel] = useState("");
  const [newFieldType, setNewFieldType] = useState<CustomFieldType>("select");
  const [newFieldOptions, setNewFieldOptions] = useState("");
  const [newFieldShowInTable, setNewFieldShowInTable] = useState(true);

  const [wsName, setWsName] = useState("Slate");
  const [currency, setCurrency] = useState("USD");
  const [staleDays, setStaleDays] = useState("14");
  const [dealSingular, setDealSingular] = useState("Deal");
  const [dealPlural, setDealPlural] = useState("Deals");
  const [companySingular, setCompanySingular] = useState("Company");
  const [companyPlural, setCompanyPlural] = useState("Companies");
  const [contactSingular, setContactSingular] = useState("Contact");
  const [contactPlural, setContactPlural] = useState("Contacts");
  const [confirmPreset, setConfirmPreset] = useState<PresetKey | null>(null);

  const [importEntity, setImportEntity] = useState<EntityType>("contact");
  const [csvRaw, setCsvRaw] = useState("");
  const [csvMapping, setCsvMapping] = useState<Record<string, string>>({});
  const parsedCsv = parseCsv(csvRaw);

  useEffect(() => {
    const s = wsData?.settings;
    if (!s) return;
    setWsName(s.name);
    setCurrency(s.currency);
    setStaleDays(String(s.staleDealDays));
    setDealSingular(s.dealLabelSingular);
    setDealPlural(s.dealLabelPlural);
    setCompanySingular(s.companyLabelSingular);
    setCompanyPlural(s.companyLabelPlural);
    setContactSingular(s.contactLabelSingular);
    setContactPlural(s.contactLabelPlural);
  }, [wsData]);

  useEffect(() => {
    if (parsedCsv.headers.length === 0) return;
    const targets = CORE_IMPORT_TARGETS[importEntity];
    const entityFields = allFields.filter(f => f.entityType === importEntity);
    const nextMap: Record<string, string> = {};

    for (const h of parsedCsv.headers) {
      const lower = h.toLowerCase().replace(/[^a-z0-9]/g, "");
      const coreMatch = targets.find(
        t =>
          t.value.toLowerCase() === lower ||
          t.label.toLowerCase().replace(/[^a-z0-9]/g, "") === lower
      );
      if (coreMatch) {
        nextMap[h] = coreMatch.value;
        continue;
      }
      const cfMatch = entityFields.find(
        f =>
          f.fieldKey.toLowerCase().replace(/[^a-z0-9]/g, "") === lower ||
          f.label.toLowerCase().replace(/[^a-z0-9]/g, "") === lower
      );
      nextMap[h] = cfMatch ? `cf:${cfMatch.fieldKey}` : "__ignore__";
    }
    setCsvMapping(nextMap);
  }, [csvRaw, importEntity, allFields.length]);

  const invalidateEverything = () => {
    utils.workspace.get.invalidate();
    utils.pipelines.list.invalidate();
    utils.customFields.list.invalidate();
    utils.deals.list.invalidate();
    utils.contacts.list.invalidate();
    utils.companies.list.invalidate();
    utils.tasks.list.invalidate();
    utils.savedViews.list.invalidate();
    utils.overview.get.invalidate();
    utils.data.listEvents.invalidate();
  };

  const createPipeline = trpc.pipelines.create.useMutation({
    onSuccess: () => {
      toast.success("Pipeline created");
      setNewPipeName("");
      setNewPipeDesc("");
      invalidateEverything();
    },
    onError: err => toast.error(err.message),
  });

  const deletePipeline = trpc.pipelines.delete.useMutation({
    onSuccess: () => {
      toast.success("Pipeline deleted");
      invalidateEverything();
    },
    onError: err => toast.error(err.message),
  });

  const createStage = trpc.pipelines.createStage.useMutation({
    onSuccess: (_, vars) => {
      toast.success("Stage added");
      setStageDraftByPipe(prev => ({
        ...prev,
        [vars.pipelineId]: { name: "", color: "blue", status: "open", probability: "50" },
      }));
      invalidateEverything();
    },
    onError: err => toast.error(err.message),
  });

  const reorderStages = trpc.pipelines.reorderStages.useMutation({
    onSuccess: () => invalidateEverything(),
  });

  const deleteStage = trpc.pipelines.deleteStage.useMutation({
    onSuccess: () => {
      toast.success("Stage removed");
      invalidateEverything();
    },
    onError: err => toast.error(err.message),
  });

  const createField = trpc.customFields.create.useMutation({
    onSuccess: () => {
      toast.success("Field added");
      setNewFieldLabel("");
      setNewFieldOptions("");
      invalidateEverything();
    },
    onError: err => toast.error(err.message),
  });

  const updateField = trpc.customFields.update.useMutation({
    onSuccess: () => invalidateEverything(),
  });

  const deleteField = trpc.customFields.delete.useMutation({
    onSuccess: () => {
      toast.success("Field removed");
      invalidateEverything();
    },
  });

  const updateWorkspace = trpc.workspace.update.useMutation({
    onSuccess: () => {
      toast.success("Saved");
      invalidateEverything();
    },
    onError: err => toast.error(err.message),
  });

  const applyPreset = trpc.workspace.applyPreset.useMutation({
    onSuccess: () => {
      toast.success("Preset loaded");
      setConfirmPreset(null);
      invalidateEverything();
    },
    onError: err => toast.error(err.message),
  });

  const importCsv = trpc.data.importCsv.useMutation({
    onSuccess: res => {
      toast.success(`Imported ${res.imported} (${res.skipped} skipped)`);
      setCsvRaw("");
      invalidateEverything();
    },
    onError: err => toast.error(err.message),
  });

  const tabs: { key: SettingsTab; label: string }[] = [
    { key: "pipelines", label: "Pipelines & stages" },
    { key: "fields", label: "Custom fields" },
    { key: "vocabulary", label: "Vocabulary & presets" },
    { key: "data", label: "CSV & event log" },
  ];

  const filteredFields = allFields.filter(f => f.entityType === fieldEntityTab);
  const importEntityFields = allFields.filter(f => f.entityType === importEntity);

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <header className="sticky top-0 z-20 flex h-12 items-center border-b border-border bg-background/95 backdrop-blur-xs px-5">
        <h1 className="text-[13px] font-medium text-foreground">Schema & Settings</h1>
      </header>

      <div className="flex items-center gap-6 border-b border-border px-6 bg-background overflow-x-auto">
        {tabs.map(t => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`relative py-3 text-[13px] font-medium whitespace-nowrap transition-colors ${
                active
                  ? "text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-[1.5px] after:bg-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div className="flex-1 px-6 sm:px-8 py-7 max-w-4xl space-y-8">
        {tab === "pipelines" && (
          <div className="space-y-8">
            <form
              onSubmit={e => {
                e.preventDefault();
                if (!newPipeName.trim()) return;
                createPipeline.mutate({
                  name: newPipeName.trim(),
                  description: newPipeDesc.trim() || undefined,
                });
              }}
              className="space-y-3 pb-6 border-b border-border"
            >
              <p className="text-[12px] font-medium text-foreground">New pipeline</p>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <Input
                  value={newPipeName}
                  onChange={e => setNewPipeName(e.target.value)}
                  placeholder="Pipeline name (e.g. Enterprise)"
                  className="sm:col-span-5 h-8 text-[13px]"
                />
                <Input
                  value={newPipeDesc}
                  onChange={e => setNewPipeDesc(e.target.value)}
                  placeholder="Description (optional)"
                  className="sm:col-span-5 h-8 text-[13px]"
                />
                <Button
                  type="submit"
                  size="sm"
                  className="sm:col-span-2 h-8 text-[12px] bg-foreground text-background hover:bg-foreground/90"
                  disabled={!newPipeName.trim() || createPipeline.isPending}
                >
                  <Plus className="h-3.5 w-3.5 mr-1" strokeWidth={1.75} />
                  Create
                </Button>
              </div>
            </form>

            {pipelinesLoading ? (
              <SettingsRowsSkeleton rows={5} />
            ) : pipelines.map(pipe => {
              const draft = stageDraftByPipe[pipe.id] ?? {
                name: "",
                color: "blue" as StageColorKey,
                status: "open" as StageStatus,
                probability: "50",
              };
              const setDraft = (patch: Partial<typeof draft>) =>
                setStageDraftByPipe(prev => ({
                  ...prev,
                  [pipe.id]: { ...draft, ...patch },
                }));

              const moveOrder = (idx: number, dir: -1 | 1) => {
                const target = idx + dir;
                if (target < 0 || target >= pipe.stages.length) return;
                const ids = pipe.stages.map(s => s.id);
                const tmp = ids[idx];
                ids[idx] = ids[target];
                ids[target] = tmp;
                reorderStages.mutate({ pipelineId: pipe.id, orderedIds: ids });
              };

              return (
                <div key={pipe.id} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-[14px] font-medium text-foreground">{pipe.name}</h2>
                      {pipe.description && (
                        <p className="text-[12px] text-muted-foreground">{pipe.description}</p>
                      )}
                    </div>
                    {pipelines.length > 1 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-[12px] text-muted-foreground hover:text-destructive"
                        onClick={() => deletePipeline.mutate({ id: pipe.id })}
                      >
                        Delete
                      </Button>
                    )}
                  </div>

                  <div className="divide-y divide-border/70 border-y border-border">
                    {pipe.stages.map((st, idx) => {
                      const colorCfg =
                        STAGE_COLORS[st.color as StageColorKey] ?? STAGE_COLORS.slate;
                      return (
                        <div
                          key={st.id}
                          className="flex items-center justify-between gap-2 py-2.5 text-[13px]"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className={`h-2 w-2 rounded-full ${colorCfg.dot}`} />
                            <span className="font-medium text-foreground">{st.name}</span>
                            <span className="text-[11px] capitalize text-muted-foreground">
                              {st.status}
                            </span>
                            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                              {st.probability}%
                            </span>
                          </div>
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveOrder(idx, -1)}
                              className="rounded p-1 text-muted-foreground hover:bg-secondary disabled:opacity-30"
                            >
                              <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.75} />
                            </button>
                            <button
                              type="button"
                              disabled={idx === pipe.stages.length - 1}
                              onClick={() => moveOrder(idx, 1)}
                              className="rounded p-1 text-muted-foreground hover:bg-secondary disabled:opacity-30"
                            >
                              <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.75} />
                            </button>
                            {pipe.stages.length > 1 && (
                              <button
                                type="button"
                                onClick={() => deleteStage.mutate({ id: st.id })}
                                className="rounded p-1 text-muted-foreground hover:text-destructive"
                              >
                                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <form
                    onSubmit={e => {
                      e.preventDefault();
                      if (!draft.name.trim()) return;
                      createStage.mutate({
                        pipelineId: pipe.id,
                        name: draft.name.trim(),
                        color: draft.color,
                        status: draft.status,
                        probability: Math.min(100, Math.max(0, Number(draft.probability) || 0)),
                      });
                    }}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1"
                  >
                    <Input
                      value={draft.name}
                      onChange={e => setDraft({ name: e.target.value })}
                      placeholder="Add stage..."
                      className="sm:col-span-4 h-8 text-[12px]"
                    />
                    <Select
                      value={draft.color}
                      onValueChange={val => setDraft({ color: val as StageColorKey })}
                    >
                      <SelectTrigger className="sm:col-span-2 h-8 text-[12px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(STAGE_COLORS).map(([k, v]) => (
                          <SelectItem key={k} value={k}>
                            {v.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select
                      value={draft.status}
                      onValueChange={val => setDraft({ status: val as StageStatus })}
                    >
                      <SelectTrigger className="sm:col-span-2 h-8 text-[12px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="open">Open</SelectItem>
                        <SelectItem value="won">Won</SelectItem>
                        <SelectItem value="lost">Lost</SelectItem>
                      </SelectContent>
                    </Select>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={draft.probability}
                      onChange={e => setDraft({ probability: e.target.value })}
                      className="sm:col-span-2 h-8 text-[12px] font-mono"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      variant="outline"
                      className="sm:col-span-2 h-8 text-[12px]"
                      disabled={!draft.name.trim() || createStage.isPending}
                    >
                      Add stage
                    </Button>
                  </form>
                </div>
              );
            })}
          </div>
        )}

        {tab === "fields" && (
          <div className="space-y-6">
            <div className="inline-flex items-center rounded-md bg-secondary/80 p-0.5">
              {(
                [
                  { key: "deal", label: dealPlural },
                  { key: "contact", label: contactPlural },
                  { key: "company", label: companyPlural },
                ] as const
              ).map(item => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setFieldEntityTab(item.key)}
                  className={`rounded-[4px] px-3 py-1 text-[12px] font-medium transition-colors ${
                    fieldEntityTab === item.key
                      ? "bg-background text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={e => {
                e.preventDefault();
                if (!newFieldLabel.trim()) return;
                const options =
                  newFieldType === "select" || newFieldType === "multiselect"
                    ? newFieldOptions
                        .split(",")
                        .map(s => s.trim())
                        .filter(Boolean)
                    : [];
                createField.mutate({
                  entityType: fieldEntityTab,
                  label: newFieldLabel.trim(),
                  fieldType: newFieldType,
                  options,
                  showInTable: newFieldShowInTable,
                });
              }}
              className="space-y-3 pb-6 border-b border-border"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <Input
                  value={newFieldLabel}
                  onChange={e => setNewFieldLabel(e.target.value)}
                  placeholder="Field label (e.g. Renewal Date)"
                  className="sm:col-span-5 h-8 text-[13px]"
                />
                <Select
                  value={newFieldType}
                  onValueChange={v => setNewFieldType(v as CustomFieldType)}
                >
                  <SelectTrigger className="sm:col-span-4 h-8 text-[12px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(FIELD_TYPE_LABELS).map(([k, lbl]) => (
                      <SelectItem key={k} value={k}>
                        {lbl}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="submit"
                  size="sm"
                  className="sm:col-span-3 h-8 text-[12px] bg-foreground text-background hover:bg-foreground/90"
                  disabled={!newFieldLabel.trim() || createField.isPending}
                >
                  <Plus className="h-3.5 w-3.5 mr-1" strokeWidth={1.75} />
                  Add field
                </Button>
              </div>

              {(newFieldType === "select" || newFieldType === "multiselect") && (
                <Input
                  value={newFieldOptions}
                  onChange={e => setNewFieldOptions(e.target.value)}
                  placeholder="Options separated by commas (Inbound, Outbound, Referral)"
                  className="h-8 text-[12px]"
                />
              )}

              <label className="inline-flex items-center gap-2 text-[12px] text-muted-foreground cursor-pointer">
                <Checkbox
                  checked={newFieldShowInTable}
                  onCheckedChange={c => setNewFieldShowInTable(Boolean(c))}
                />
                Show in table by default
              </label>
            </form>

            <div className="divide-y divide-border/70 border-b border-border">
              {fieldsLoading ? (
                <SettingsRowsSkeleton rows={4} />
              ) : filteredFields.length === 0 ? (
                <p className="py-8 text-[13px] text-muted-foreground">No custom fields yet.</p>
              ) : (
                filteredFields.map(field => (
                  <div
                    key={field.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-[13px]"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-foreground">{field.label}</span>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {field.fieldKey}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          · {FIELD_TYPE_LABELS[field.fieldType]}
                        </span>
                      </div>
                      {field.options.length > 0 && (
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {field.options.join(", ")}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground cursor-pointer">
                        <Checkbox
                          checked={field.showInTable}
                          onCheckedChange={checked =>
                            updateField.mutate({ id: field.id, showInTable: Boolean(checked) })
                          }
                        />
                        In table
                      </label>
                      <button
                        type="button"
                        onClick={() => deleteField.mutate({ id: field.id })}
                        className="text-muted-foreground hover:text-destructive p-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === "vocabulary" && (
          <div className="space-y-8">
            <div className="space-y-4 pb-7 border-b border-border">
              <div className="flex items-center justify-between">
                <h2 className="text-[14px] font-medium text-foreground">Workspace vocabulary</h2>
                <Button
                  size="sm"
                  className="h-7 px-3 text-[12px] bg-foreground text-background hover:bg-foreground/90"
                  disabled={updateWorkspace.isPending}
                  onClick={() =>
                    updateWorkspace.mutate({
                      name: wsName.trim() || "Slate",
                      currency,
                      staleDealDays: Math.max(1, Number(staleDays) || 14),
                      dealLabelSingular: dealSingular.trim() || "Deal",
                      dealLabelPlural: dealPlural.trim() || "Deals",
                      companyLabelSingular: companySingular.trim() || "Company",
                      companyLabelPlural: companyPlural.trim() || "Companies",
                      contactLabelSingular: contactSingular.trim() || "Contact",
                      contactLabelPlural: contactPlural.trim() || "Contacts",
                    })
                  }
                >
                  Save
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">Workspace name</Label>
                  <Input value={wsName} onChange={e => setWsName(e.target.value)} className="h-8 text-[13px]" />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">Currency</Label>
                  <Select value={currency} onValueChange={setCurrency}>
                    <SelectTrigger className="h-8 text-[12px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="USD">USD ($)</SelectItem>
                      <SelectItem value="EUR">EUR</SelectItem>
                      <SelectItem value="GBP">GBP</SelectItem>
                      <SelectItem value="SGD">SGD</SelectItem>
                      <SelectItem value="CAD">CAD</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">Quiet threshold (days)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={180}
                    value={staleDays}
                    onChange={e => setStaleDays(e.target.value)}
                    className="h-8 text-[12px] font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <div className="space-y-1.5">
                  <Label className="text-[11px] text-muted-foreground">Pipeline record</Label>
                  <Input value={dealSingular} onChange={e => setDealSingular(e.target.value)} className="h-8 text-[12px]" />
                  <Input value={dealPlural} onChange={e => setDealPlural(e.target.value)} className="h-8 text-[12px]" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[11px] text-muted-foreground">Organization</Label>
                  <Input value={companySingular} onChange={e => setCompanySingular(e.target.value)} className="h-8 text-[12px]" />
                  <Input value={companyPlural} onChange={e => setCompanyPlural(e.target.value)} className="h-8 text-[12px]" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[11px] text-muted-foreground">Person</Label>
                  <Input value={contactSingular} onChange={e => setContactSingular(e.target.value)} className="h-8 text-[12px]" />
                  <Input value={contactPlural} onChange={e => setContactPlural(e.target.value)} className="h-8 text-[12px]" />
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <h2 className="text-[14px] font-medium text-foreground">Vertical presets</h2>
              <div className="divide-y divide-border border-y border-border">
                {wsLoading ? (
                  <SettingsRowsSkeleton rows={4} />
                ) : (wsData?.presets ?? []).map(preset => {
                  const isCurrent = wsData?.settings.presetKey === preset.key;
                  return (
                    <div
                      key={preset.key}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-4"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] font-medium text-foreground">
                            {preset.title}
                          </span>
                          {isCurrent && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-primary font-medium">
                              <Check className="h-3 w-3" strokeWidth={2} /> Active
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[12px] text-muted-foreground">
                          {preset.summary}
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-muted-foreground/80">
                          {preset.labels.dealPlural} · {preset.labels.companyPlural} · {preset.labels.contactPlural}
                        </p>
                      </div>
                      <Button
                        variant={isCurrent ? "ghost" : "outline"}
                        size="sm"
                        className="h-7 px-3 text-[12px] shrink-0"
                        onClick={() => setConfirmPreset(preset.key)}
                      >
                        {isCurrent ? "Reload" : "Load preset"}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {tab === "data" && (
          <div className="space-y-8">
            <div className="space-y-3 pb-7 border-b border-border">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[14px] font-medium text-foreground">CSV import</h2>
                <Select
                  value={importEntity}
                  onValueChange={v => setImportEntity(v as EntityType)}
                >
                  <SelectTrigger className="h-7 w-36 text-[12px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="contact">{contactPlural}</SelectItem>
                    <SelectItem value="company">{companyPlural}</SelectItem>
                    <SelectItem value="deal">{dealPlural}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-2">
                <label className="inline-flex h-7 items-center gap-1.5 rounded-[5px] border border-border px-2.5 text-[12px] font-medium hover:bg-secondary cursor-pointer transition-colors">
                  <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Choose file
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={e => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => setCsvRaw(String(reader.result ?? ""));
                      reader.readAsText(file);
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="text-[12px] text-muted-foreground hover:text-foreground px-2"
                  onClick={() => {
                    if (importEntity === "contact") {
                      setCsvRaw(
                        "First Name,Last Name,Email,Title,Status\nSoren,Keller,soren@vanguardops.io,Head of Procurement,lead\nAmara,Mensah,amara@solsticegrid.com,VP Operations,active"
                      );
                    } else if (importEntity === "company") {
                      setCsvRaw(
                        "Company Name,Domain,Industry,Location\nSolstice Grid,solsticegrid.com,Energy Infrastructure,Boston MA\nVanguard Ops,vanguardops.io,Logistics,Toronto ON"
                      );
                    } else {
                      setCsvRaw(
                        "Title,Value,Close Date,Next Step\nSolstice Grid - Annual Seat Rollout,64000,2026-06-30,Send technical proposal"
                      );
                    }
                  }}
                >
                  Load sample
                </button>
              </div>

              <Textarea
                rows={4}
                value={csvRaw}
                onChange={e => setCsvRaw(e.target.value)}
                placeholder="Paste CSV text with header row..."
                className="font-mono text-[12px]"
              />

              {parsedCsv.headers.length > 0 && (
                <div className="space-y-3 pt-2">
                  <p className="text-[12px] font-medium text-foreground">
                    Column mapping ({parsedCsv.rows.length} rows)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {parsedCsv.headers.map(header => (
                      <div
                        key={header}
                        className="flex items-center justify-between gap-2 py-1 border-b border-border/60"
                      >
                        <span className="font-mono text-[12px] truncate">{header}</span>
                        <Select
                          value={csvMapping[header] ?? "__ignore__"}
                          onValueChange={val =>
                            setCsvMapping(prev => ({ ...prev, [header]: val }))
                          }
                        >
                          <SelectTrigger className="h-7 w-44 text-[12px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__ignore__">Ignore</SelectItem>
                            {CORE_IMPORT_TARGETS[importEntity].map(t => (
                              <SelectItem key={t.value} value={t.value}>
                                {t.label}
                              </SelectItem>
                            ))}
                            {importEntityFields.map(cf => (
                              <SelectItem key={cf.id} value={`cf:${cf.fieldKey}`}>
                                Custom: {cf.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                  </div>
                  <Button
                    size="sm"
                    className="h-7 px-3 text-[12px] bg-foreground text-background hover:bg-foreground/90"
                    disabled={parsedCsv.rows.length === 0 || importCsv.isPending}
                    onClick={() =>
                      importCsv.mutate({
                        entityType: importEntity,
                        rows: parsedCsv.rows,
                        mapping: csvMapping,
                      })
                    }
                  >
                    Import {parsedCsv.rows.length} rows
                  </Button>
                </div>
              )}
            </div>

            <div className="space-y-3">
              <h2 className="text-[14px] font-medium text-foreground">Domain event log</h2>
              <div className="divide-y divide-border/70 border-y border-border max-h-[420px] overflow-y-auto">
                {eventsLoading ? (
                  <SettingsRowsSkeleton rows={5} />
                ) : events.length === 0 ? (
                  <p className="py-6 text-[12px] text-muted-foreground">No events yet.</p>
                ) : (
                  events.map(ev => (
                    <div key={ev.id} className="py-3 space-y-1.5 text-[12px]">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[11px] font-medium text-primary shrink-0">
                            {ev.eventType}
                          </span>
                          <span className="text-foreground truncate">{ev.summary}</span>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                          {formatRelativeDays(ev.createdAt)}
                        </span>
                      </div>
                      <pre className="font-mono text-[11px] text-muted-foreground overflow-x-auto">
                        {JSON.stringify(ev.payload)}
                      </pre>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <Dialog open={confirmPreset !== null} onOpenChange={open => !open && setConfirmPreset(null)}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Switch preset?</DialogTitle>
            <DialogDescription>
              This replaces current pipelines, custom fields, saved views, and sample records with the selected preset.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmPreset(null)}>
              Cancel
            </Button>
            <Button
              disabled={applyPreset.isPending}
              onClick={() => {
                if (confirmPreset) applyPreset.mutate({ presetKey: confirmPreset });
              }}
            >
              {applyPreset.isPending ? "Applying..." : "Load preset"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
