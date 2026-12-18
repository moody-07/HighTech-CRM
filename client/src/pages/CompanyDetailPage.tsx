import { CustomFieldsEditor } from "@/components/CustomFieldsEditor";
import { DetailSplitSkeleton } from "@/components/PageSkeletons";
import { RecordTimeline } from "@/components/RecordTimeline";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import NotFound from "@/pages/NotFound";
import { formatCurrency } from "@shared/crm";
import { ChevronRight, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { toast } from "sonner";

export default function CompanyDetailPage() {
  const [, params] = useRoute("/companies/:id");
  const [, setLocation] = useLocation();
  const companyId = Number(params?.id);
  const utils = trpc.useUtils();

  const { data: wsData } = trpc.workspace.get.useQuery();
  const { data, isLoading } = trpc.companies.get.useQuery(
    { id: companyId },
    { enabled: Number.isInteger(companyId) && companyId > 0 }
  );
  const { data: customFieldDefs = [] } = trpc.customFields.list.useQuery({ entityType: "company" });

  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [industry, setIndustry] = useState("");
  const [size, setSize] = useState("");
  const [locationStr, setLocationStr] = useState("");
  const [notes, setNotes] = useState("");
  const [customFields, setCustomFields] = useState<Record<string, unknown>>({});
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!data?.company) return;
    setName(data.company.name);
    setDomain(data.company.domain ?? "");
    setIndustry(data.company.industry ?? "");
    setSize(data.company.size ?? "");
    setLocationStr(data.company.location ?? "");
    setNotes(data.company.notes ?? "");
    setCustomFields(data.company.customFields ?? {});
    setDirty(false);
  }, [data]);

  const refresh = () => {
    utils.companies.get.invalidate({ id: companyId });
    utils.companies.list.invalidate();
  };

  const updateCompany = trpc.companies.update.useMutation({
    onSuccess: () => {
      toast.success("Saved");
      setDirty(false);
      refresh();
    },
    onError: err => toast.error(err.message),
  });

  const deleteCompany = trpc.companies.delete.useMutation({
    onSuccess: () => {
      toast.success("Deleted");
      utils.companies.list.invalidate();
      setLocation("/companies");
    },
  });

  if (!Number.isInteger(companyId) || companyId <= 0) return <NotFound />;
  if (isLoading) return <DetailSplitSkeleton variant="company" />;
  if (!data) return <NotFound />;

  const { company, contacts, deals, openPipelineValue, activities, tasks } = data;
  const settings = wsData?.settings;
  const currency = settings?.currency ?? "USD";

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <header className="sticky top-0 z-20 flex h-12 items-center justify-between gap-3 border-b border-border bg-background/95 backdrop-blur-xs px-5">
        <div className="flex items-center gap-1.5 text-[13px] min-w-0">
          <Link href="/companies" className="text-muted-foreground hover:text-foreground">
            {settings?.companyLabelPlural ?? "Companies"}
          </Link>
          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" strokeWidth={1.75} />
          <span className="font-medium text-foreground truncate">{company.name}</span>
        </div>

        <div className="flex items-center gap-1.5">
          {dirty && (
            <Button
              size="sm"
              className="h-7 px-2.5 text-[12px] bg-foreground text-background hover:bg-foreground/90"
              disabled={updateCompany.isPending}
              onClick={() =>
                updateCompany.mutate({
                  id: company.id,
                  name: name.trim() || company.name,
                  domain: domain.trim() || null,
                  industry: industry.trim() || null,
                  size: size.trim() || null,
                  location: locationStr.trim() || null,
                  notes: notes.trim() || null,
                  customFields,
                })
              }
            >
              Save changes
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[12px] text-muted-foreground hover:text-destructive"
            onClick={() => {
              if (window.confirm(`Delete ${company.name}?`)) {
                deleteCompany.mutate({ id: company.id });
              }
            }}
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
          </Button>
        </div>
      </header>

      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        <div className="flex-1 min-w-0 px-6 sm:px-10 py-7 max-w-3xl space-y-6">
          <div className="space-y-1.5">
            <input
              value={name}
              onChange={e => {
                setName(e.target.value);
                setDirty(true);
              }}
              className="w-full bg-transparent text-[22px] font-medium tracking-tight text-foreground focus:outline-none"
            />
            <p className="text-[13px] text-muted-foreground">
              {company.industry || "No industry"} · Open pipeline{" "}
              <span className="font-mono font-medium text-foreground tabular-nums">
                {formatCurrency(openPipelineValue, currency)}
              </span>
            </p>
          </div>

          <div>
            <Textarea
              rows={2}
              value={notes}
              onChange={e => {
                setNotes(e.target.value);
                setDirty(true);
              }}
              placeholder="Add account summary or notes..."
              className="border-0 bg-transparent px-0 text-[13px] text-muted-foreground placeholder:text-muted-foreground/60 shadow-none focus-visible:ring-0 resize-none"
            />
          </div>

          <RecordTimeline
            entityType="company"
            entityId={company.id}
            activities={activities}
            tasks={tasks}
            onMutated={refresh}
          />
        </div>

        <aside className="w-full lg:w-[320px] shrink-0 border-t lg:border-t-0 lg:border-l border-border bg-muted/20 px-5 py-6 space-y-6">
          <div className="space-y-3">
            <p className="text-[11px] font-medium text-muted-foreground">Properties</p>
            <div className="space-y-2.5">
              <div className="grid grid-cols-5 items-center gap-2">
                <span className="col-span-2 text-[12px] text-muted-foreground">Domain</span>
                <Input
                  value={domain}
                  onChange={e => {
                    setDomain(e.target.value);
                    setDirty(true);
                  }}
                  className="col-span-3 h-7 text-[12px] font-mono bg-background"
                />
              </div>
              <div className="grid grid-cols-5 items-center gap-2">
                <span className="col-span-2 text-[12px] text-muted-foreground">Industry</span>
                <Input
                  value={industry}
                  onChange={e => {
                    setIndustry(e.target.value);
                    setDirty(true);
                  }}
                  className="col-span-3 h-7 text-[12px] bg-background"
                />
              </div>
              <div className="grid grid-cols-5 items-center gap-2">
                <span className="col-span-2 text-[12px] text-muted-foreground">Size</span>
                <Input
                  value={size}
                  onChange={e => {
                    setSize(e.target.value);
                    setDirty(true);
                  }}
                  className="col-span-3 h-7 text-[12px] bg-background"
                />
              </div>
              <div className="grid grid-cols-5 items-center gap-2">
                <span className="col-span-2 text-[12px] text-muted-foreground">Location</span>
                <Input
                  value={locationStr}
                  onChange={e => {
                    setLocationStr(e.target.value);
                    setDirty(true);
                  }}
                  className="col-span-3 h-7 text-[12px] bg-background"
                />
              </div>
            </div>
          </div>

          <div className="border-t border-border pt-5 space-y-3">
            <p className="text-[11px] font-medium text-muted-foreground">Custom fields</p>
            <CustomFieldsEditor
              definitions={customFieldDefs}
              values={customFields}
              onChange={next => {
                setCustomFields(next);
                setDirty(true);
              }}
            />
          </div>

          <div className="border-t border-border pt-5 space-y-2">
            <p className="text-[11px] font-medium text-muted-foreground">
              {settings?.contactLabelPlural ?? "Contacts"} ({contacts.length})
            </p>
            {contacts.length === 0 ? (
              <p className="text-[12px] text-muted-foreground/80">None linked</p>
            ) : (
              <div className="space-y-1.5">
                {contacts.map(ct => (
                  <Link
                    key={ct.id}
                    href={`/contacts/${ct.id}`}
                    className="block py-1 hover:text-primary transition-colors"
                  >
                    <p className="text-[12px] font-medium text-foreground truncate">
                      {ct.firstName} {ct.lastName}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {ct.title || ct.email || "-"}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-border pt-5 space-y-2">
            <p className="text-[11px] font-medium text-muted-foreground">
              {settings?.dealLabelPlural ?? "Deals"} ({deals.length})
            </p>
            {deals.length === 0 ? (
              <p className="text-[12px] text-muted-foreground/80">None linked</p>
            ) : (
              <div className="space-y-1.5">
                {deals.map(d => (
                  <Link
                    key={d.id}
                    href={`/deals/${d.id}`}
                    className="flex items-center justify-between gap-2 py-1 hover:text-primary transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-[12px] font-medium text-foreground truncate">{d.title}</p>
                      <p className="text-[11px] text-muted-foreground">{d.stage?.name ?? "-"}</p>
                    </div>
                    <span className="font-mono text-[12px] font-medium tabular-nums shrink-0">
                      {formatCurrency(d.value, d.currency)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
