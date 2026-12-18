import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/_core/hooks/useAuth";
import { startLogin } from "@/const";
import { useTheme } from "@/contexts/ThemeContext";
import { trpc } from "@/lib/trpc";
import {
  Bookmark,
  Briefcase,
  Building2,
  CheckSquare,
  LayoutGrid,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Plus,
  Search,
  Settings2,
  SquarePen,
  Sun,
  Users,
  X,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { CommandBar } from "./CommandBar";
import { SidebarViewsSkeleton } from "./PageSkeletons";
import { QuickCreateModals, type QuickCreateKind } from "./QuickCreateModals";
import { Skeleton } from "./ui/skeleton";

function SlateMark() {
  return (
    <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] bg-foreground text-background">
      <div className="flex flex-col gap-[2px] w-2.5">
        <span className="h-[1.5px] w-2 rounded-full bg-current opacity-55" />
        <span className="h-[1.5px] w-2.5 rounded-full bg-current" />
        <span className="h-[1.5px] w-2 translate-x-[2px] rounded-full bg-current opacity-80" />
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [location, setLocation] = useLocation();
  const { theme, toggleTheme } = useTheme();
  const { user, logout, loading: authLoading } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [quickCreate, setQuickCreate] = useState<QuickCreateKind>(null);

  const { data: wsData, isLoading: wsLoading } = trpc.workspace.get.useQuery();
  const { data: savedViews = [], isLoading: viewsLoading } = trpc.savedViews.list.useQuery();
  const { data: overviewData } = trpc.overview.get.useQuery();

  const settings = wsData?.settings;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen(prev => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location]);

  const navItems = [
    { href: "/", label: "Overview", icon: LayoutGrid },
    {
      href: "/deals",
      label: settings?.dealLabelPlural ?? "Deals",
      icon: Briefcase,
      count: overviewData?.metrics.openDealCount,
    },
    {
      href: "/contacts",
      label: settings?.contactLabelPlural ?? "Contacts",
      icon: Users,
    },
    {
      href: "/companies",
      label: settings?.companyLabelPlural ?? "Companies",
      icon: Building2,
    },
    {
      href: "/tasks",
      label: "Tasks",
      icon: CheckSquare,
      count: overviewData?.metrics.overdueTaskCount || undefined,
      warn: Boolean(overviewData?.metrics.overdueTaskCount),
    },
  ];

  const isActive = (href: string) => {
    if (href === "/") return location === "/";
    return location === href || location.startsWith(`${href}/`);
  };

  const pinnedViews = savedViews.filter(v => v.pinned).slice(0, 6);

  const sidebarContent = (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground select-none">
      {/* Workspace top row */}
      <div className="flex h-12 items-center justify-between px-3">
        <Link
          href="/"
          className="flex items-center gap-2 min-w-0 rounded-md px-1.5 py-1 hover:bg-sidebar-accent/70 transition-colors"
        >
          <SlateMark />
          <span className="text-[13px] font-medium tracking-tight text-foreground truncate">
            {settings?.name ?? "Slate"}
          </span>
        </Link>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-accent hover:text-foreground transition-colors"
            title="Search (⌘K)"
            aria-label="Search workspace"
          >
            <Search className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-accent hover:text-foreground transition-colors"
                title="Quick create"
                aria-label="Quick create"
              >
                <SquarePen className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onClick={() => setQuickCreate("deal")}>
                <Briefcase className="mr-2 h-3.5 w-3.5" strokeWidth={1.75} />
                New {settings?.dealLabelSingular ?? "Deal"}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setQuickCreate("contact")}>
                <Users className="mr-2 h-3.5 w-3.5" strokeWidth={1.75} />
                New {settings?.contactLabelSingular ?? "Contact"}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setQuickCreate("company")}>
                <Building2 className="mr-2 h-3.5 w-3.5" strokeWidth={1.75} />
                New {settings?.companyLabelSingular ?? "Company"}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setQuickCreate("task")}>
                <CheckSquare className="mr-2 h-3.5 w-3.5" strokeWidth={1.75} />
                New Task
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-accent"
            aria-label="Close menu"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-2 py-2 space-y-5">
        <div className="space-y-0.5">
          {navItems.map(item => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex h-7 items-center justify-between rounded-[5px] px-2 text-[13px] transition-colors ${
                  active
                    ? "bg-sidebar-accent text-foreground font-medium"
                    : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-foreground"
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Icon
                    className={`h-3.5 w-3.5 shrink-0 ${
                      active ? "text-foreground" : "text-muted-foreground"
                    }`}
                    strokeWidth={1.75}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span
                    className={`ml-2 font-mono text-[11px] tabular-nums ${
                      item.warn
                        ? "text-amber-600 dark:text-amber-400 font-medium"
                        : "text-muted-foreground/80"
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </Link>
            );
          })}
        </div>

        {viewsLoading ? (
          <SidebarViewsSkeleton />
        ) : pinnedViews.length > 0 ? (
          <div className="space-y-0.5">
            <p className="px-2 pb-1 text-[11px] font-medium text-muted-foreground/80">
              Views
            </p>
            {pinnedViews.map(view => {
              const base =
                view.entityType === "deal"
                  ? "/deals"
                  : view.entityType === "contact"
                    ? "/contacts"
                    : "/companies";
              return (
                <button
                  key={view.id}
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    setLocation(`${base}?viewId=${view.id}`);
                  }}
                  className="flex h-7 w-full items-center gap-2 rounded-[5px] px-2 text-left text-[13px] text-sidebar-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                >
                  <Bookmark
                    className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70"
                    strokeWidth={1.75}
                  />
                  <span className="truncate">{view.name}</span>
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="space-y-0.5">
          <p className="px-2 pb-1 text-[11px] font-medium text-muted-foreground/80">
            Workspace
          </p>
          <Link
            href="/settings"
            className={`flex h-7 items-center gap-2 rounded-[5px] px-2 text-[13px] transition-colors ${
              isActive("/settings")
                ? "bg-sidebar-accent text-foreground font-medium"
                : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-foreground"
            }`}
          >
            <Settings2
              className={`h-3.5 w-3.5 shrink-0 ${
                isActive("/settings") ? "text-foreground" : "text-muted-foreground"
              }`}
              strokeWidth={1.75}
            />
            <span>Schema & Settings</span>
          </Link>
        </div>
      </nav>

      {/* Quiet footer */}
      <div className="border-t border-sidebar-border px-3 py-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          {authLoading ? (
            <Skeleton className="h-3.5 w-24" />
          ) : user ? (
            <div className="flex items-center justify-between gap-1.5 min-w-0 flex-1">
              <span
                className="text-[11px] text-foreground/85 truncate"
                title={user.email ?? user.name ?? "Signed in"}
              >
                {user.name || "Signed in"}
                {user.role !== "admin" ? " · View only" : ""}
              </span>
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] text-muted-foreground hover:bg-sidebar-accent hover:text-foreground transition-colors"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => startLogin()}
              className="inline-flex items-center gap-1.5 rounded-[5px] px-1.5 py-0.5 -ml-1.5 text-[11px] text-muted-foreground hover:bg-sidebar-accent hover:text-foreground transition-colors"
              title="Sign in as workspace owner to edit"
            >
              <LogIn className="h-3 w-3 shrink-0" strokeWidth={1.75} />
              <span>Owner sign in</span>
            </button>
          )}
          {toggleTheme && (
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] text-muted-foreground hover:bg-sidebar-accent hover:text-foreground transition-colors"
              title={theme === "dark" ? "Light mode" : "Dark mode"}
              aria-label="Toggle color theme"
            >
              {theme === "dark" ? (
                <Sun className="h-3.5 w-3.5" strokeWidth={1.75} />
              ) : (
                <Moon className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
            </button>
          )}
        </div>
        <div className="flex items-center justify-between gap-2">
          {wsLoading ? (
            <Skeleton className="h-3 w-16" />
          ) : (
            <Link
              href="/settings"
              className="text-[11px] text-muted-foreground/80 hover:text-foreground truncate transition-colors"
            >
              {wsData?.presets.find(p => p.key === settings?.presetKey)?.title ?? "Custom"}
            </Link>
          )}
          {!authLoading && !user && (
            <span className="text-[10px] text-muted-foreground/70">Read-only</span>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-[100dvh] flex bg-background text-foreground">
      {/* Desktop sidebar rail */}
      <aside className="hidden lg:block w-[220px] shrink-0 border-r border-sidebar-border sticky top-0 h-[100dvh]">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/35 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-[248px] max-w-[82vw] h-full border-r border-sidebar-border shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main canvas */}
      <div className="flex-1 min-w-0 flex flex-col bg-background">
        {/* Mobile header */}
        <header className="lg:hidden flex h-12 items-center justify-between border-b border-border bg-background px-3 sticky top-0 z-30">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" strokeWidth={1.75} />
            </button>
            <SlateMark />
            <span className="text-[13px] font-medium">{settings?.name ?? "Slate"}</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary"
              aria-label="Search"
            >
              <Search className="h-4 w-4" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={() => setQuickCreate("deal")}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-foreground text-background"
              aria-label="Quick create"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </header>

        <main className="flex-1 min-w-0 flex flex-col">{children}</main>
      </div>

      <CommandBar open={cmdOpen} onOpenChange={setCmdOpen} onQuickCreate={setQuickCreate} />
      <QuickCreateModals kind={quickCreate} onClose={() => setQuickCreate(null)} />
    </div>
  );
}
