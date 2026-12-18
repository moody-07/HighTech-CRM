import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { trpc } from "@/lib/trpc";
import { formatCurrency } from "@shared/crm";
import {
  Bookmark,
  Briefcase,
  Building2,
  CheckSquare,
  Plus,
  Settings2,
  Users,
} from "lucide-react";
import { useState } from "react";
import { useLocation } from "wouter";
import type { QuickCreateKind } from "./QuickCreateModals";
import { Skeleton } from "./ui/skeleton";

export function CommandBar({
  open,
  onOpenChange,
  onQuickCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onQuickCreate: (kind: QuickCreateKind) => void;
}) {
  const [, setLocation] = useLocation();
  const [query, setQuery] = useState("");
  const { data: wsData } = trpc.workspace.get.useQuery();
  const { data: results, isLoading: searchLoading } = trpc.search.global.useQuery(
    { query },
    { enabled: open }
  );

  const settings = wsData?.settings;

  const go = (path: string) => {
    onOpenChange(false);
    setQuery("");
    setLocation(path);
  };

  const triggerCreate = (kind: QuickCreateKind) => {
    onOpenChange(false);
    setQuery("");
    onQuickCreate(kind);
  };

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput
        placeholder="Search deals, contacts, companies, or saved views..."
        value={query}
        onValueChange={setQuery}
      />
      <CommandList>
        {!searchLoading && <CommandEmpty>No matching records found.</CommandEmpty>}

        <CommandGroup heading="Quick Actions">
          <CommandItem onSelect={() => triggerCreate("deal")}>
            <Plus className="mr-2 h-4 w-4 text-primary" />
            <span>New {settings?.dealLabelSingular ?? "Deal"}</span>
          </CommandItem>
          <CommandItem onSelect={() => triggerCreate("contact")}>
            <Plus className="mr-2 h-4 w-4 text-primary" />
            <span>New {settings?.contactLabelSingular ?? "Contact"}</span>
          </CommandItem>
          <CommandItem onSelect={() => triggerCreate("company")}>
            <Plus className="mr-2 h-4 w-4 text-primary" />
            <span>New {settings?.companyLabelSingular ?? "Company"}</span>
          </CommandItem>
          <CommandItem onSelect={() => triggerCreate("task")}>
            <CheckSquare className="mr-2 h-4 w-4 text-primary" />
            <span>New Follow-Up Task</span>
          </CommandItem>
          <CommandItem onSelect={() => go("/settings")}>
            <Settings2 className="mr-2 h-4 w-4 text-muted-foreground" />
            <span>Schema, Pipelines & Presets</span>
          </CommandItem>
        </CommandGroup>

        {searchLoading && (
          <>
            <CommandSeparator />
            <div className="px-3 py-2.5 space-y-2.5">
              <Skeleton className="h-2.5 w-16" />
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="flex items-center justify-between gap-2 py-0.5">
                  <div className="flex items-center gap-2 flex-1">
                    <Skeleton className="h-3.5 w-3.5 rounded-[3px] shrink-0" />
                    <Skeleton className={`h-3 ${i === 1 ? "w-48" : "w-36"}`} />
                  </div>
                  <Skeleton className="h-3 w-12" />
                </div>
              ))}
            </div>
          </>
        )}

        {results && results.deals.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading={settings?.dealLabelPlural ?? "Deals"}>
              {results.deals.map(d => (
                <CommandItem key={`deal-${d.id}`} onSelect={() => go(`/deals/${d.id}`)}>
                  <Briefcase className="mr-2 h-4 w-4 text-muted-foreground" />
                  <span className="flex-1 truncate">{d.title}</span>
                  <span className="ml-2 font-mono text-xs text-muted-foreground tabular-nums">
                    {formatCurrency(d.value, d.currency)}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {results && results.contacts.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading={settings?.contactLabelPlural ?? "Contacts"}>
              {results.contacts.map(c => (
                <CommandItem key={`contact-${c.id}`} onSelect={() => go(`/contacts/${c.id}`)}>
                  <Users className="mr-2 h-4 w-4 text-muted-foreground" />
                  <span className="flex-1 truncate">{c.fullName}</span>
                  {c.companyName && (
                    <span className="ml-2 text-xs text-muted-foreground truncate max-w-[140px]">
                      {c.companyName}
                    </span>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {results && results.companies.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading={settings?.companyLabelPlural ?? "Companies"}>
              {results.companies.map(co => (
                <CommandItem key={`company-${co.id}`} onSelect={() => go(`/companies/${co.id}`)}>
                  <Building2 className="mr-2 h-4 w-4 text-muted-foreground" />
                  <span className="flex-1 truncate">{co.name}</span>
                  {co.industry && (
                    <span className="ml-2 text-xs text-muted-foreground truncate max-w-[140px]">
                      {co.industry}
                    </span>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {results && results.savedViews.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Saved Views">
              {results.savedViews.map(sv => (
                <CommandItem
                  key={`view-${sv.id}`}
                  onSelect={() => {
                    const base =
                      sv.entityType === "deal"
                        ? "/deals"
                        : sv.entityType === "contact"
                          ? "/contacts"
                          : "/companies";
                    go(`${base}?viewId=${sv.id}`);
                  }}
                >
                  <Bookmark className="mr-2 h-4 w-4 text-muted-foreground" />
                  <span className="flex-1 truncate">{sv.name}</span>
                  <span className="text-[11px] text-muted-foreground capitalize">{sv.layout}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}
      </CommandList>
    </CommandDialog>
  );
}
