import { Button } from "@/components/ui/button";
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
import type { ContactStatus, EntityType, TaskPriority } from "@shared/crm";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CustomFieldsEditor } from "./CustomFieldsEditor";

export type QuickCreateKind = "deal" | "contact" | "company" | "task" | null;

export function QuickCreateModals({
  kind,
  initialPipelineId,
  initialStageId,
  onClose,
}: {
  kind: QuickCreateKind;
  initialPipelineId?: number;
  initialStageId?: number;
  onClose: () => void;
}) {
  const utils = trpc.useUtils();
  const { data: wsData } = trpc.workspace.get.useQuery();
  const { data: pipelines = [] } = trpc.pipelines.list.useQuery(undefined, {
    enabled: kind === "deal",
  });
  const { data: companies = [] } = trpc.companies.list.useQuery(undefined, {
    enabled: kind === "deal" || kind === "contact" || kind === "task",
  });
  const { data: contacts = [] } = trpc.contacts.list.useQuery(undefined, {
    enabled: kind === "deal" || kind === "task",
  });
  const { data: deals = [] } = trpc.deals.list.useQuery(undefined, {
    enabled: kind === "task",
  });

  const fieldEntityType: EntityType | undefined =
    kind === "deal" || kind === "contact" || kind === "company" ? kind : undefined;
  const { data: fieldDefs = [] } = trpc.customFields.list.useQuery(
    { entityType: fieldEntityType },
    { enabled: Boolean(fieldEntityType) }
  );

  // Shared custom fields state
  const [customFields, setCustomFields] = useState<Record<string, unknown>>({});

  // Deal form
  const [dealTitle, setDealTitle] = useState("");
  const [dealPipelineId, setDealPipelineId] = useState<number | null>(null);
  const [dealStageId, setDealStageId] = useState<number | null>(null);
  const [dealCompanyId, setDealCompanyId] = useState<string>("__none__");
  const [dealContactId, setDealContactId] = useState<string>("__none__");
  const [dealValue, setDealValue] = useState("");
  const [dealCloseDate, setDealCloseDate] = useState("");
  const [dealNextStep, setDealNextStep] = useState("");

  // Contact form
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [contactTitle, setContactTitle] = useState("");
  const [contactCompanyId, setContactCompanyId] = useState<string>("__none__");
  const [contactStatus, setContactStatus] = useState<ContactStatus>("active");

  // Company form
  const [companyName, setCompanyName] = useState("");
  const [companyDomain, setCompanyDomain] = useState("");
  const [companyIndustry, setCompanyIndustry] = useState("");
  const [companySize, setCompanySize] = useState("");
  const [companyLocation, setCompanyLocation] = useState("");
  const [companyNotes, setCompanyNotes] = useState("");

  // Task form
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDesc, setTaskDesc] = useState("");
  const [taskDue, setTaskDue] = useState("");
  const [taskPriority, setTaskPriority] = useState<TaskPriority>("medium");
  const [taskEntityType, setTaskEntityType] = useState<string>("__none__");
  const [taskEntityId, setTaskEntityId] = useState<string>("__none__");

  useEffect(() => {
    if (!kind) return;
    setCustomFields({});
    if (kind === "deal") {
      const targetPipe =
        pipelines.find(p => p.id === initialPipelineId) ??
        pipelines.find(p => p.isDefault) ??
        pipelines[0];
      if (targetPipe) {
        setDealPipelineId(targetPipe.id);
        const targetStage =
          targetPipe.stages.find(s => s.id === initialStageId) ?? targetPipe.stages[0];
        setDealStageId(targetStage?.id ?? null);
      }
    }
  }, [kind, initialPipelineId, initialStageId, pipelines]);

  const invalidateAll = () => {
    utils.deals.list.invalidate();
    utils.contacts.list.invalidate();
    utils.companies.list.invalidate();
    utils.tasks.list.invalidate();
    utils.overview.get.invalidate();
    utils.data.listEvents.invalidate();
  };

  const createDeal = trpc.deals.create.useMutation({
    onSuccess: () => {
      toast.success(`${wsData?.settings.dealLabelSingular ?? "Deal"} created`);
      setDealTitle("");
      setDealValue("");
      setDealCloseDate("");
      setDealNextStep("");
      setDealCompanyId("__none__");
      setDealContactId("__none__");
      invalidateAll();
      onClose();
    },
    onError: err => toast.error(err.message),
  });

  const createContact = trpc.contacts.create.useMutation({
    onSuccess: () => {
      toast.success(`${wsData?.settings.contactLabelSingular ?? "Contact"} created`);
      setFirstName("");
      setLastName("");
      setEmail("");
      setPhone("");
      setContactTitle("");
      setContactCompanyId("__none__");
      invalidateAll();
      onClose();
    },
    onError: err => toast.error(err.message),
  });

  const createCompany = trpc.companies.create.useMutation({
    onSuccess: () => {
      toast.success(`${wsData?.settings.companyLabelSingular ?? "Company"} created`);
      setCompanyName("");
      setCompanyDomain("");
      setCompanyIndustry("");
      setCompanySize("");
      setCompanyLocation("");
      setCompanyNotes("");
      invalidateAll();
      onClose();
    },
    onError: err => toast.error(err.message),
  });

  const createTask = trpc.tasks.create.useMutation({
    onSuccess: () => {
      toast.success("Task added");
      setTaskTitle("");
      setTaskDesc("");
      setTaskDue("");
      setTaskEntityType("__none__");
      setTaskEntityId("__none__");
      invalidateAll();
      onClose();
    },
    onError: err => toast.error(err.message),
  });

  const selectedPipeline = pipelines.find(p => p.id === dealPipelineId) ?? pipelines[0];
  const labels = wsData?.settings;

  return (
    <Dialog open={kind !== null} onOpenChange={open => !open && onClose()}>
      <DialogContent className="sm:max-w-[540px] max-h-[88vh] overflow-y-auto">
        {kind === "deal" && (
          <form
            onSubmit={e => {
              e.preventDefault();
              if (!dealTitle.trim() || !dealPipelineId || !dealStageId) return;
              createDeal.mutate({
                title: dealTitle.trim(),
                pipelineId: dealPipelineId,
                stageId: dealStageId,
                companyId: dealCompanyId === "__none__" ? null : Number(dealCompanyId),
                primaryContactId: dealContactId === "__none__" ? null : Number(dealContactId),
                value: dealValue ? Math.max(0, Math.round(Number(dealValue))) : 0,
                expectedCloseDate: dealCloseDate || null,
                nextStep: dealNextStep.trim() || null,
                customFields,
              });
            }}
            className="space-y-4"
          >
            <DialogHeader>
              <DialogTitle>New {labels?.dealLabelSingular ?? "Deal"}</DialogTitle>
              <DialogDescription>
                Only a title is required. Add value, relationships, or custom attributes now or later.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="deal-title" className="text-xs font-medium">
                  Title
                </Label>
                <Input
                  id="deal-title"
                  autoFocus
                  required
                  value={dealTitle}
                  onChange={e => setDealTitle(e.target.value)}
                  placeholder={`e.g. ${labels?.companyLabelSingular ?? "Company"} - Annual Expansion`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Pipeline</Label>
                  <Select
                    value={dealPipelineId ? String(dealPipelineId) : ""}
                    onValueChange={val => {
                      const nextId = Number(val);
                      setDealPipelineId(nextId);
                      const nextPipe = pipelines.find(p => p.id === nextId);
                      setDealStageId(nextPipe?.stages[0]?.id ?? null);
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Select pipeline" />
                    </SelectTrigger>
                    <SelectContent>
                      {pipelines.map(p => (
                        <SelectItem key={p.id} value={String(p.id)}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Stage</Label>
                  <Select
                    value={dealStageId ? String(dealStageId) : ""}
                    onValueChange={val => setDealStageId(Number(val))}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Select stage" />
                    </SelectTrigger>
                    <SelectContent>
                      {(selectedPipeline?.stages ?? []).map(s => (
                        <SelectItem key={s.id} value={String(s.id)}>
                          {s.name} ({s.probability}%)
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="deal-value" className="text-xs font-medium">
                    Value ({labels?.currency ?? "USD"})
                  </Label>
                  <Input
                    id="deal-value"
                    type="number"
                    min={0}
                    value={dealValue}
                    onChange={e => setDealValue(e.target.value)}
                    placeholder="45000"
                    className="font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="deal-close" className="text-xs font-medium">
                    Expected Close Date
                  </Label>
                  <Input
                    id="deal-close"
                    type="date"
                    value={dealCloseDate}
                    onChange={e => setDealCloseDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">
                    {labels?.companyLabelSingular ?? "Company"}
                  </Label>
                  <Select value={dealCompanyId} onValueChange={setDealCompanyId}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Optional" />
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
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">
                    Primary {labels?.contactLabelSingular ?? "Contact"}
                  </Label>
                  <Select value={dealContactId} onValueChange={setDealContactId}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Optional" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">None</SelectItem>
                      {contacts.map(ct => (
                        <SelectItem key={ct.id} value={String(ct.id)}>
                          {ct.fullName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="deal-next" className="text-xs font-medium">
                  Next Step
                </Label>
                <Input
                  id="deal-next"
                  value={dealNextStep}
                  onChange={e => setDealNextStep(e.target.value)}
                  placeholder="e.g. Send tailored scope deck by Friday"
                />
              </div>

              {fieldDefs.length > 0 && (
                <div className="border-t border-border pt-3 space-y-2">
                  <p className="text-xs font-semibold text-foreground">Custom Fields</p>
                  <CustomFieldsEditor
                    definitions={fieldDefs}
                    values={customFields}
                    onChange={setCustomFields}
                    compact
                  />
                </div>
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={!dealTitle.trim() || createDeal.isPending}>
                Create {labels?.dealLabelSingular ?? "Deal"}
              </Button>
            </DialogFooter>
          </form>
        )}

        {kind === "contact" && (
          <form
            onSubmit={e => {
              e.preventDefault();
              if (!firstName.trim()) return;
              createContact.mutate({
                firstName: firstName.trim(),
                lastName: lastName.trim(),
                email: email.trim() || undefined,
                phone: phone.trim() || undefined,
                title: contactTitle.trim() || undefined,
                companyId: contactCompanyId === "__none__" ? null : Number(contactCompanyId),
                status: contactStatus,
                customFields,
              });
            }}
            className="space-y-4"
          >
            <DialogHeader>
              <DialogTitle>New {labels?.contactLabelSingular ?? "Contact"}</DialogTitle>
              <DialogDescription>
                Only a first name is required to save immediately.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ct-first" className="text-xs font-medium">
                    First Name
                  </Label>
                  <Input
                    id="ct-first"
                    autoFocus
                    required
                    value={firstName}
                    onChange={e => setFirstName(e.target.value)}
                    placeholder="Hannah"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ct-last" className="text-xs font-medium">
                    Last Name
                  </Label>
                  <Input
                    id="ct-last"
                    value={lastName}
                    onChange={e => setLastName(e.target.value)}
                    placeholder="Lindholm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ct-email" className="text-xs font-medium">
                    Email
                  </Label>
                  <Input
                    id="ct-email"
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="name@company.com"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ct-phone" className="text-xs font-medium">
                    Phone
                  </Label>
                  <Input
                    id="ct-phone"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    placeholder="+1 (312) 555-0148"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ct-title" className="text-xs font-medium">
                    Job Title
                  </Label>
                  <Input
                    id="ct-title"
                    value={contactTitle}
                    onChange={e => setContactTitle(e.target.value)}
                    placeholder="VP of Operations"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Status</Label>
                  <Select
                    value={contactStatus}
                    onValueChange={v => setContactStatus(v as ContactStatus)}
                  >
                    <SelectTrigger className="h-9 text-xs">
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

              <div className="space-y-1.5">
                <Label className="text-xs font-medium">
                  {labels?.companyLabelSingular ?? "Company"}
                </Label>
                <Select value={contactCompanyId} onValueChange={setContactCompanyId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Optional" />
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

              {fieldDefs.length > 0 && (
                <div className="border-t border-border pt-3 space-y-2">
                  <p className="text-xs font-semibold text-foreground">Custom Fields</p>
                  <CustomFieldsEditor
                    definitions={fieldDefs}
                    values={customFields}
                    onChange={setCustomFields}
                    compact
                  />
                </div>
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={!firstName.trim() || createContact.isPending}>
                Create {labels?.contactLabelSingular ?? "Contact"}
              </Button>
            </DialogFooter>
          </form>
        )}

        {kind === "company" && (
          <form
            onSubmit={e => {
              e.preventDefault();
              if (!companyName.trim()) return;
              createCompany.mutate({
                name: companyName.trim(),
                domain: companyDomain.trim() || undefined,
                industry: companyIndustry.trim() || undefined,
                size: companySize.trim() || undefined,
                location: companyLocation.trim() || undefined,
                notes: companyNotes.trim() || undefined,
                customFields,
              });
            }}
            className="space-y-4"
          >
            <DialogHeader>
              <DialogTitle>New {labels?.companyLabelSingular ?? "Company"}</DialogTitle>
              <DialogDescription>
                Group people, active pipeline records, and account notes under one organization.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="co-name" className="text-xs font-medium">
                  Name
                </Label>
                <Input
                  id="co-name"
                  autoFocus
                  required
                  value={companyName}
                  onChange={e => setCompanyName(e.target.value)}
                  placeholder="Northbridge Logistics"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="co-domain" className="text-xs font-medium">
                    Domain
                  </Label>
                  <Input
                    id="co-domain"
                    value={companyDomain}
                    onChange={e => setCompanyDomain(e.target.value)}
                    placeholder="northbridge.com"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="co-industry" className="text-xs font-medium">
                    Industry
                  </Label>
                  <Input
                    id="co-industry"
                    value={companyIndustry}
                    onChange={e => setCompanyIndustry(e.target.value)}
                    placeholder="Supply Chain"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="co-size" className="text-xs font-medium">
                    Size
                  </Label>
                  <Input
                    id="co-size"
                    value={companySize}
                    onChange={e => setCompanySize(e.target.value)}
                    placeholder="100-250"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="co-loc" className="text-xs font-medium">
                    Location
                  </Label>
                  <Input
                    id="co-loc"
                    value={companyLocation}
                    onChange={e => setCompanyLocation(e.target.value)}
                    placeholder="Chicago, IL"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="co-notes" className="text-xs font-medium">
                  Notes
                </Label>
                <Textarea
                  id="co-notes"
                  rows={2}
                  value={companyNotes}
                  onChange={e => setCompanyNotes(e.target.value)}
                  placeholder="Key context or procurement details..."
                />
              </div>

              {fieldDefs.length > 0 && (
                <div className="border-t border-border pt-3 space-y-2">
                  <p className="text-xs font-semibold text-foreground">Custom Fields</p>
                  <CustomFieldsEditor
                    definitions={fieldDefs}
                    values={customFields}
                    onChange={setCustomFields}
                    compact
                  />
                </div>
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={!companyName.trim() || createCompany.isPending}>
                Create {labels?.companyLabelSingular ?? "Company"}
              </Button>
            </DialogFooter>
          </form>
        )}

        {kind === "task" && (
          <form
            onSubmit={e => {
              e.preventDefault();
              if (!taskTitle.trim()) return;
              createTask.mutate({
                title: taskTitle.trim(),
                description: taskDesc.trim() || undefined,
                dueDate: taskDue || null,
                priority: taskPriority,
                entityType:
                  taskEntityType === "__none__" ? null : (taskEntityType as EntityType),
                entityId: taskEntityId === "__none__" ? null : Number(taskEntityId),
              });
            }}
            className="space-y-4"
          >
            <DialogHeader>
              <DialogTitle>New Follow-Up Task</DialogTitle>
              <DialogDescription>
                Attach a next step to any record so nothing goes quiet.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="tk-title" className="text-xs font-medium">
                  Task
                </Label>
                <Input
                  id="tk-title"
                  autoFocus
                  required
                  value={taskTitle}
                  onChange={e => setTaskTitle(e.target.value)}
                  placeholder="Follow up on contract redlines"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="tk-due" className="text-xs font-medium">
                    Due Date
                  </Label>
                  <Input
                    id="tk-due"
                    type="date"
                    value={taskDue}
                    onChange={e => setTaskDue(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Priority</Label>
                  <Select
                    value={taskPriority}
                    onValueChange={v => setTaskPriority(v as TaskPriority)}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="high">High</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="low">Low</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Link To</Label>
                  <Select
                    value={taskEntityType}
                    onValueChange={val => {
                      setTaskEntityType(val);
                      setTaskEntityId("__none__");
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">General (unlinked)</SelectItem>
                      <SelectItem value="deal">{labels?.dealLabelSingular ?? "Deal"}</SelectItem>
                      <SelectItem value="contact">
                        {labels?.contactLabelSingular ?? "Contact"}
                      </SelectItem>
                      <SelectItem value="company">
                        {labels?.companyLabelSingular ?? "Company"}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {taskEntityType !== "__none__" && (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Record</Label>
                    <Select value={taskEntityId} onValueChange={setTaskEntityId}>
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue placeholder="Choose record" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">None</SelectItem>
                        {taskEntityType === "deal" &&
                          deals.map(d => (
                            <SelectItem key={d.id} value={String(d.id)}>
                              {d.title}
                            </SelectItem>
                          ))}
                        {taskEntityType === "contact" &&
                          contacts.map(c => (
                            <SelectItem key={c.id} value={String(c.id)}>
                              {c.fullName}
                            </SelectItem>
                          ))}
                        {taskEntityType === "company" &&
                          companies.map(co => (
                            <SelectItem key={co.id} value={String(co.id)}>
                              {co.name}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tk-desc" className="text-xs font-medium">
                  Notes
                </Label>
                <Textarea
                  id="tk-desc"
                  rows={2}
                  value={taskDesc}
                  onChange={e => setTaskDesc(e.target.value)}
                  placeholder="Optional details..."
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={!taskTitle.trim() || createTask.isPending}>
                Create Task
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
