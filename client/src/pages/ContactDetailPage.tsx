import { CustomFieldsEditor } from "@/components/CustomFieldsEditor";
import { DetailSplitSkeleton } from "@/components/PageSkeletons";
import { RecordTimeline } from "@/components/RecordTimeline";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { trpc } from "@/lib/trpc";
import NotFound from "@/pages/NotFound";
import { formatCurrency, type ContactStatus } from "@shared/crm";
import { Building2, ChevronRight, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { toast } from "sonner";

export default function ContactDetailPage() {
  const [, params] = useRoute("/contacts/:id");
  const [, setLocation] = useLocation();
  const contactId = Number(params?.id);
  const utils = trpc.useUtils();

  const { data: wsData } = trpc.workspace.get.useQuery();
  const { data, isLoading } = trpc.contacts.get.useQuery(
    { id: contactId },
    { enabled: Number.isInteger(contactId) && contactId > 0 }
  );
  const { data: customFieldDefs = [] } = trpc.customFields.list.useQuery({ entityType: "contact" });
  const { data: companies = [] } = trpc.companies.list.useQuery();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [title, setTitle] = useState("");
  const [companyId, setCompanyId] = useState("__none__");
  const [status, setStatus] = useState<ContactStatus>("active");
  const [customFields, setCustomFields] = useState<Record<string, unknown>>({});
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!data?.contact) return;
    setFirstName(data.contact.firstName);
    setLastName(data.contact.lastName);
    setEmail(data.contact.email ?? "");
    setPhone(data.contact.phone ?? "");
    setTitle(data.contact.title ?? "");
    setCompanyId(data.contact.companyId ? String(data.contact.companyId) : "__none__");
    setStatus(data.contact.status);
    setCustomFields(data.contact.customFields ?? {});
    setDirty(false);
  }, [data]);

  const refresh = () => {
    utils.contacts.get.invalidate({ id: contactId });
    utils.contacts.list.invalidate();
  };

  const updateContact = trpc.contacts.update.useMutation({
    onSuccess: () => {
      toast.success("Saved");
      setDirty(false);
      refresh();
    },
    onError: err => toast.error(err.message),
  });

  const deleteContact = trpc.contacts.delete.useMutation({
    onSuccess: () => {
      toast.success("Deleted");
      utils.contacts.list.invalidate();
      setLocation("/contacts");
    },
  });

  if (!Number.isInteger(contactId) || contactId <= 0) return <NotFound />;
  if (isLoading) return <DetailSplitSkeleton variant="contact" />;
  if (!data) return <NotFound />;

  const { contact, company, deals, activities, tasks } = data;
  const settings = wsData?.settings;

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <header className="sticky top-0 z-20 flex h-12 items-center justify-between gap-3 border-b border-border bg-background/95 backdrop-blur-xs px-5">
        <div className="flex items-center gap-1.5 text-[13px] min-w-0">
          <Link href="/contacts" className="text-muted-foreground hover:text-foreground">
            {settings?.contactLabelPlural ?? "Contacts"}
          </Link>
          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" strokeWidth={1.75} />
          <span className="font-medium text-foreground truncate">{contact.fullName}</span>
        </div>

        <div className="flex items-center gap-1.5">
          {dirty && (
            <Button
              size="sm"
              className="h-7 px-2.5 text-[12px] bg-foreground text-background hover:bg-foreground/90"
              disabled={updateContact.isPending}
              onClick={() =>
                updateContact.mutate({
                  id: contact.id,
                  firstName: firstName.trim() || contact.firstName,
                  lastName: lastName.trim(),
                  email: email.trim() || null,
                  phone: phone.trim() || null,
                  title: title.trim() || null,
                  companyId: companyId === "__none__" ? null : Number(companyId),
                  status,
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
              if (window.confirm(`Delete ${contact.fullName}?`)) {
                deleteContact.mutate({ id: contact.id });
              }
            }}
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
          </Button>
        </div>
      </header>

      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        <div className="flex-1 min-w-0 px-6 sm:px-10 py-7 max-w-3xl space-y-6">
          <div>
            <h1 className="text-[22px] font-medium tracking-tight text-foreground">
              {contact.fullName}
            </h1>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {contact.title || "No job title"}
              {company ? ` · ${company.name}` : ""}
            </p>
          </div>

          <RecordTimeline
            entityType="contact"
            entityId={contact.id}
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
                <span className="col-span-2 text-[12px] text-muted-foreground">First</span>
                <Input
                  value={firstName}
                  onChange={e => {
                    setFirstName(e.target.value);
                    setDirty(true);
                  }}
                  className="col-span-3 h-7 text-[12px] bg-background"
                />
              </div>

              <div className="grid grid-cols-5 items-center gap-2">
                <span className="col-span-2 text-[12px] text-muted-foreground">Last</span>
                <Input
                  value={lastName}
                  onChange={e => {
                    setLastName(e.target.value);
                    setDirty(true);
                  }}
                  className="col-span-3 h-7 text-[12px] bg-background"
                />
              </div>

              <div className="grid grid-cols-5 items-center gap-2">
                <span className="col-span-2 text-[12px] text-muted-foreground">Status</span>
                <div className="col-span-3">
                  <Select
                    value={status}
                    onValueChange={val => {
                      setStatus(val as ContactStatus);
                      setDirty(true);
                    }}
                  >
                    <SelectTrigger className="h-7 text-[12px] bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="lead">Lead</SelectItem>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="customer">Customer</SelectItem>
                      <SelectItem value="archived">Archived</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-5 items-center gap-2">
                <span className="col-span-2 text-[12px] text-muted-foreground">Title</span>
                <Input
                  value={title}
                  onChange={e => {
                    setTitle(e.target.value);
                    setDirty(true);
                  }}
                  className="col-span-3 h-7 text-[12px] bg-background"
                />
              </div>

              <div className="grid grid-cols-5 items-center gap-2">
                <span className="col-span-2 text-[12px] text-muted-foreground">Email</span>
                <Input
                  value={email}
                  onChange={e => {
                    setEmail(e.target.value);
                    setDirty(true);
                  }}
                  className="col-span-3 h-7 text-[12px] font-mono bg-background"
                />
              </div>

              <div className="grid grid-cols-5 items-center gap-2">
                <span className="col-span-2 text-[12px] text-muted-foreground">Phone</span>
                <Input
                  value={phone}
                  onChange={e => {
                    setPhone(e.target.value);
                    setDirty(true);
                  }}
                  className="col-span-3 h-7 text-[12px] font-mono bg-background"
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
                  className="inline-flex items-center gap-1.5 pt-1 text-[12px] text-muted-foreground hover:text-foreground"
                >
                  <Building2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Open {company.name}
                </Link>
              )}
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

          <div className="border-t border-border pt-5 space-y-2.5">
            <p className="text-[11px] font-medium text-muted-foreground">
              {settings?.dealLabelPlural ?? "Deals"} ({deals.length})
            </p>
            {deals.length === 0 ? (
              <p className="text-[12px] text-muted-foreground/80">None linked</p>
            ) : (
              <div className="space-y-2">
                {deals.map(d => (
                  <Link
                    key={d.id}
                    href={`/deals/${d.id}`}
                    className="flex items-center justify-between gap-2 py-1 hover:text-primary transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-[12px] font-medium text-foreground truncate">{d.title}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {d.stage?.name ?? "Stage"} · {d.role}
                      </p>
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
