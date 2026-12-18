import { CustomFieldsEditor } from "@/components/CustomFieldsEditor";
import { DetailSplitSkeleton } from "@/components/PageSkeletons";
import { RecordTimeline } from "@/components/RecordTimeline";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { trpc } from "@/lib/trpc";
import NotFound from "@/pages/NotFound";
import { formatCurrency, STAGE_COLORS } from "@shared/crm";
import { Building2, ChevronRight, Trash2, UserPlus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { toast } from "sonner";

export default function DealDetailPage() {
  const [, params] = useRoute("/deals/:id");
  const [, setLocation] = useLocation();
  const dealId = Number(params?.id);
  const utils = trpc.useUtils();

  const { data: wsData } = trpc.workspace.get.useQuery();
  const { data, isLoading } = trpc.deals.get.useQuery(
    { id: dealId },
    { enabled: Number.isInteger(dealId) && dealId > 0 }
  );
  const { data: customFieldDefs = [] } = trpc.customFields.list.useQuery({ entityType: "deal" });
  const { data: companies = [] } = trpc.companies.list.useQuery();
  const { data: contacts = [] } = trpc.contacts.list.useQuery();

  const [title, setTitle] = useState("");
  const [value, setValue] = useState("0");
  const [expectedCloseDate, setExpectedCloseDate] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [nextStep, setNextStep] = useState("");
  const [nextStepDueDate, setNextStepDueDate] = useState("");
  const [companyId, setCompanyId] = useState<string>("__none__");
  const [customFields, setCustomFields] = useState<Record<string, unknown>>({});
  const [dirty, setDirty] = useState(false);

  const [newRoleContactId, setNewRoleContactId] = useState<string>("__none__");
  const [newRoleLabel, setNewRoleLabel] = useState("Champion");

  useEffect(() => {
    if (!data?.deal) return;
    setTitle(data.deal.title);
    setValue(String(data.deal.value));
    setExpectedCloseDate(data.deal.expectedCloseDate ?? "");
    setOwnerName(data.deal.ownerName);
    setNextStep(data.deal.nextStep ?? "");
    setNextStepDueDate(data.deal.nextStepDueDate ?? "");
    setCompanyId(data.deal.companyId ? String(data.deal.companyId) : "__none__");
    setCustomFields(data.deal.customFields ?? {});
    setDirty(false);
  }, [data]);

  const refresh = () => {
    utils.deals.get.invalidate({ id: dealId });
    utils.deals.list.invalidate();
    utils.overview.get.invalidate();
  };

  const updateDeal = trpc.deals.update.useMutation({
    onSuccess: () => {
      toast.success("Saved");
      setDirty(false);
      refresh();
    },
    onError: err => toast.error(err.message),
  });

  const moveStage = trpc.deals.moveStage.useMutation({
    onSuccess: () => {
      toast.success("Stage updated");
      refresh();
    },
    onError: err => toast.error(err.message),
  });

  const deleteDeal = trpc.deals.delete.useMutation({
    onSuccess: () => {
      toast.success("Deleted");
      utils.deals.list.invalidate();
      utils.overview.get.invalidate();
      setLocation("/deals");
    },
  });

  const addRole = trpc.deals.addRole.useMutation({
    onSuccess: () => {
      toast.success("Stakeholder linked");
      setNewRoleContactId("__none__");
      refresh();
    },
  });

  const removeRole = trpc.deals.removeRole.useMutation({
    onSuccess: () => refresh(),
  });

  if (!Number.isInteger(dealId) || dealId <= 0) return <NotFound />;
  if (isLoading) return <DetailSplitSkeleton variant="deal" />;
  if (!data) return <NotFound />;

  const { deal, pipeline, stages, currentStage, company, roles, activities, tasks } = data;
  const settings = wsData?.settings;

  const saveAll = () =>
    updateDeal.mutate({
      id: deal.id,
      title: title.trim() || deal.title,
      value: Math.max(0, Math.round(Number(value) || 0)),
      expectedCloseDate: expectedCloseDate || null,
      ownerName: ownerName.trim() || deal.ownerName,
      nextStep: nextStep.trim() || null,
      nextStepDueDate: nextStepDueDate || null,
      companyId: companyId === "__none__" ? null : Number(companyId),
      customFields,
    });

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Breadcrumb Top Bar */}
      <header className="sticky top-0 z-20 flex h-12 items-center justify-between gap-3 border-b border-border bg-background/95 backdrop-blur-xs px-5">
        <div className="flex items-center gap-1.5 text-[13px] min-w-0">
          <Link href="/deals" className="text-muted-foreground hover:text-foreground transition-colors">
            {settings?.dealLabelPlural ?? "Deals"}
          </Link>
          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" strokeWidth={1.75} />
          <span className="font-medium text-foreground truncate">{deal.title}</span>
          {deal.isStale && (
            <span className="ml-1 shrink-0 font-mono text-[11px] text-amber-600 dark:text-amber-400">
              {deal.daysSinceActivity}d quiet
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {dirty && (
            <Button
              size="sm"
              className="h-7 px-2.5 text-[12px] bg-foreground text-background hover:bg-foreground/90"
              disabled={updateDeal.isPending}
              onClick={saveAll}
            >
              Save changes
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[12px] text-muted-foreground hover:text-destructive"
            onClick={() => {
              if (window.confirm(`Delete "${deal.title}"?`)) {
                deleteDeal.mutate({ id: deal.id });
              }
            }}
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
          </Button>
        </div>
      </header>

      {/* Linear Split Pane: Main Canvas + Right Properties Rail */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* Left Main Pane */}
        <div className="flex-1 min-w-0 px-6 sm:px-10 py-7 max-w-3xl space-y-7">
          <div className="space-y-3">
            <input
              value={title}
              onChange={e => {
                setTitle(e.target.value);
                setDirty(true);
              }}
              className="w-full bg-transparent text-[22px] font-medium tracking-tight text-foreground focus:outline-none"
            />

            {/* Quiet inline stage pills */}
            <div className="flex flex-wrap items-center gap-1">
              {stages.map(st => {
                const isCurrent = st.id === deal.stageId;
                const colorCfg =
                  STAGE_COLORS[st.color as keyof typeof STAGE_COLORS] ?? STAGE_COLORS.slate;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      if (!isCurrent) moveStage.mutate({ id: deal.id, stageId: st.id });
                    }}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-[5px] px-2.5 text-[12px] transition-colors ${
                      isCurrent
                        ? "bg-foreground text-background font-medium"
                        : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                    }`}
                  >
                    {!isCurrent && <span className={`h-1.5 w-1.5 rounded-full ${colorCfg.dot}`} />}
                    <span>{st.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Next Step quiet inline block */}
          <div className="space-y-1.5">
            <Label className="text-[11px] font-medium text-muted-foreground">Next step</Label>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                value={nextStep}
                onChange={e => {
                  setNextStep(e.target.value);
                  setDirty(true);
                }}
                placeholder="Write the next concrete action..."
                className="h-8 text-[13px] flex-1"
              />
              <Input
                type="date"
                value={nextStepDueDate}
                onChange={e => {
                  setNextStepDueDate(e.target.value);
                  setDirty(true);
                }}
                className="h-8 text-[12px] sm:w-36"
              />
            </div>
          </div>

          {/* Activity & Tasks Stream */}
          <RecordTimeline
            entityType="deal"
            entityId={deal.id}
            activities={activities}
            tasks={tasks}
            onMutated={refresh}
          />
        </div>

        {/* Right Properties Sidebar */}
        <aside className="w-full lg:w-[320px] shrink-0 border-t lg:border-t-0 lg:border-l border-border bg-muted/20 px-5 py-6 space-y-6">
          <div className="space-y-3">
            <p className="text-[11px] font-medium text-muted-foreground">Properties</p>

            <div className="space-y-2.5">
              <div className="grid grid-cols-5 items-center gap-2">
                <span className="col-span-2 text-[12px] text-muted-foreground">Pipeline</span>
                <span className="col-span-3 text-[12px] font-medium text-foreground truncate">
                  {pipeline?.name ?? "-"}
                </span>
              </div>

              <div className="grid grid-cols-5 items-center gap-2">
                <span className="col-span-2 text-[12px] text-muted-foreground">
                  Value ({deal.currency})
                </span>
                <Input
                  type="number"
                  min={0}
                  value={value}
                  onChange={e => {
                    setValue(e.target.value);
                    setDirty(true);
                  }}
                  className="col-span-3 h-7 text-[12px] font-mono bg-background"
                />
              </div>

              <div className="grid grid-cols-5 items-center gap-2">
                <span className="col-span-2 text-[12px] text-muted-foreground">Weighted</span>
                <span className="col-span-3 font-mono text-[12px] text-muted-foreground tabular-nums">
                  {formatCurrency(deal.weightedValue, deal.currency)} ({currentStage?.probability ?? 0}%)
                </span>
              </div>

              <div className="grid grid-cols-5 items-center gap-2">
                <span className="col-span-2 text-[12px] text-muted-foreground">Close date</span>
                <Input
                  type="date"
                  value={expectedCloseDate}
                  onChange={e => {
                    setExpectedCloseDate(e.target.value);
                    setDirty(true);
                  }}
                  className="col-span-3 h-7 text-[12px] bg-background"
                />
              </div>

              <div className="grid grid-cols-5 items-center gap-2">
                <span className="col-span-2 text-[12px] text-muted-foreground">Owner</span>
                <Input
                  value={ownerName}
                  onChange={e => {
                    setOwnerName(e.target.value);
                    setDirty(true);
                  }}
                  className="col-span-3 h-7 text-[12px] bg-background"
                />
              </div>

              <div className="grid grid-cols-5 items-center gap-2">
                <span className="col-span-2 text-[12px] text-muted-foreground">
                  {settings?.companyLabelSingular ?? "Company"}
                </span>
                <div className="col-span-3">
                  <Select
                    value={companyId}
                    onValueChange={val => {
                      setCompanyId(val);
                      setDirty(true);
                    }}
                  >
                    <SelectTrigger className="h-7 text-[12px] bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">None</SelectItem>
                      {companies.map(co => (
                        <SelectItem key={co.id} value={String(co.id)}>
                          {co.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {company && (
                <Link
                  href={`/companies/${company.id}`}
                  className="inline-flex items-center gap-1.5 pt-1 text-[12px] text-muted-foreground hover:text-foreground transition-colors"
                >
                  <Building2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Open {company.name}
                </Link>
              )}
            </div>
          </div>

          {/* Custom Fields */}
          <div className="border-t border-border pt-5 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium text-muted-foreground">Custom fields</p>
              <Link href="/settings" className="text-[11px] text-muted-foreground hover:text-foreground">
                Edit
              </Link>
            </div>
            <CustomFieldsEditor
              definitions={customFieldDefs}
              values={customFields}
              onChange={next => {
                setCustomFields(next);
                setDirty(true);
              }}
            />
          </div>

          {/* Stakeholders */}
          <div className="border-t border-border pt-5 space-y-3">
            <p className="text-[11px] font-medium text-muted-foreground">
              {settings?.contactLabelPlural ?? "Contacts"} ({roles.length})
            </p>
            {roles.length === 0 ? (
              <p className="text-[12px] text-muted-foreground/80">None linked</p>
            ) : (
              <div className="space-y-1.5">
                {roles.map(r => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-2 py-1 group"
                  >
                    <Link
                      href={`/contacts/${r.contactId}`}
                      className="text-[12px] font-medium text-foreground hover:text-primary truncate"
                    >
                      {r.fullName}
                    </Link>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[11px] text-muted-foreground">{r.role}</span>
                      <button
                        type="button"
                        onClick={() => removeRole.mutate({ id: r.id })}
                        className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-opacity"
                        title="Unlink"
                      >
                        <X className="h-3 w-3" strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-2 space-y-1.5">
              <Select value={newRoleContactId} onValueChange={setNewRoleContactId}>
                <SelectTrigger className="h-7 text-[12px] bg-background">
                  <SelectValue placeholder="Link person..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Choose person...</SelectItem>
                  {contacts.map(c => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.fullName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="flex gap-1.5">
                <Input
                  value={newRoleLabel}
                  onChange={e => setNewRoleLabel(e.target.value)}
                  placeholder="Role"
                  className="h-7 text-[12px] bg-background flex-1"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-[12px]"
                  disabled={newRoleContactId === "__none__" || addRole.isPending}
                  onClick={() =>
                    addRole.mutate({
                      dealId: deal.id,
                      contactId: Number(newRoleContactId),
                      role: newRoleLabel.trim() || "Stakeholder",
                    })
                  }
                >
                  <UserPlus className="h-3.5 w-3.5" strokeWidth={1.75} />
                </Button>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
