import { OverviewSkeleton } from "@/components/PageSkeletons";
import { QuickCreateModals, type QuickCreateKind } from "@/components/QuickCreateModals";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { trpc } from "@/lib/trpc";
import {
  classifyTaskBucket,
  formatCurrency,
  formatRelativeDays,
  formatShortDate,
  STAGE_COLORS,
} from "@shared/crm";
import { ArrowRight, CheckCircle2, Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";

export default function Overview() {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.overview.get.useQuery();
  const [quickCreate, setQuickCreate] = useState<QuickCreateKind>(null);

  const toggleTask = trpc.tasks.toggleComplete.useMutation({
    onSuccess: () => {
      utils.overview.get.invalidate();
      utils.tasks.list.invalidate();
    },
  });

  if (isLoading || !data) {
    return <OverviewSkeleton />;
  }

  const { settings, metrics, stageBreakdown, staleDeals, actionTasks, recentActivities } = data;
  const openStageBreakdown = stageBreakdown.filter(s => s.status === "open");
  const totalStageValue = openStageBreakdown.reduce((sum, s) => sum + s.totalValue, 0);

  return (
    <div className="flex flex-col flex-1">
      {/* Sticky 48px Linear Header */}
      <header className="sticky top-0 z-20 flex h-12 items-center justify-between border-b border-border bg-background/95 backdrop-blur-xs px-5">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-[13px] font-medium text-foreground truncate">Overview</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="h-7 px-2.5 text-[12px] text-muted-foreground hover:text-foreground"
          >
            <Link href="/settings">Schema</Link>
          </Button>
          <Button
            size="sm"
            className="h-7 px-2.5 text-[12px] bg-foreground text-background hover:bg-foreground/90"
            onClick={() => setQuickCreate("deal")}
          >
            <Plus className="h-3.5 w-3.5 mr-1" strokeWidth={1.75} />
            New {settings.dealLabelSingular}
          </Button>
        </div>
      </header>

      {/* Hairline Metric Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border border-b border-border">
        <div className="px-6 py-5">
          <p className="text-[12px] text-muted-foreground">Open {settings.dealLabelPlural}</p>
          <p className="mt-1.5 text-[22px] font-medium tracking-tight tabular-nums text-foreground">
            {formatCurrency(metrics.openPipelineValue, settings.currency)}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {metrics.openDealCount} active
          </p>
        </div>

        <div className="px-6 py-5">
          <p className="text-[12px] text-muted-foreground">Weighted forecast</p>
          <p className="mt-1.5 text-[22px] font-medium tracking-tight tabular-nums text-foreground">
            {formatCurrency(metrics.weightedForecast, settings.currency)}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">Stage-weighted</p>
        </div>

        <div className="px-6 py-5">
          <p className="text-[12px] text-muted-foreground">Closed won</p>
          <p className="mt-1.5 text-[22px] font-medium tracking-tight tabular-nums text-foreground">
            {formatCurrency(metrics.wonValue, settings.currency)}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {metrics.wonDealCount} won · {metrics.winRate}% rate
          </p>
        </div>

        <div className="px-6 py-5">
          <p className="text-[12px] text-muted-foreground">Needs attention</p>
          <p className="mt-1.5 text-[22px] font-medium tracking-tight tabular-nums text-foreground">
            {metrics.staleDealCount}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Quiet {settings.staleDealDays}+ days
          </p>
        </div>
      </section>

      {/* Slim Stage Distribution Strip */}
      <section className="border-b border-border px-6 py-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-foreground">
            {data.defaultPipelineName}
          </span>
          <Link
            href="/deals"
            className="inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground transition-colors"
          >
            Open board
            <ArrowRight className="h-3 w-3" strokeWidth={1.75} />
          </Link>
        </div>

        {openStageBreakdown.length > 0 && totalStageValue > 0 && (
          <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted gap-[2px]">
            {openStageBreakdown.map(st => {
              const pct = Math.max(0, (st.totalValue / totalStageValue) * 100);
              if (pct <= 0) return null;
              return (
                <div
                  key={st.id}
                  style={{ width: `${pct}%` }}
                  className={`${STAGE_COLORS[st.color]?.bar ?? "bg-primary"} rounded-full opacity-85 transition-all`}
                  title={`${st.name}: ${formatCurrency(st.totalValue, settings.currency)}`}
                />
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          {stageBreakdown.map(st => {
            const colorCfg = STAGE_COLORS[st.color] ?? STAGE_COLORS.slate;
            return (
              <div key={st.id} className="flex items-center gap-2 text-[12px]">
                <span className={`h-2 w-2 rounded-full ${colorCfg.dot}`} />
                <span className="text-muted-foreground">{st.name}</span>
                <span className="font-mono text-[11px] font-medium tabular-nums text-foreground">
                  {formatCurrency(st.totalValue, settings.currency)}
                </span>
                <span className="font-mono text-[11px] tabular-nums text-muted-foreground/75">
                  {st.count}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Hairline-divided Two-Column Workspace */}
      <section className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-border flex-1">
        {/* Left: Follow-ups */}
        <div className="lg:col-span-7 flex flex-col">
          <div className="flex h-10 items-center justify-between border-b border-border/70 px-6">
            <span className="text-[12px] font-medium text-foreground">
              Today & overdue
              <span className="ml-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                {actionTasks.length}
              </span>
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setQuickCreate("task")}
                className="text-[12px] text-muted-foreground hover:text-foreground transition-colors"
              >
                + Add task
              </button>
              <Link
                href="/tasks"
                className="text-[12px] text-muted-foreground hover:text-foreground transition-colors"
              >
                All tasks
              </Link>
            </div>
          </div>

          <div className="divide-y divide-border/60 flex-1">
            {actionTasks.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14 text-center px-6">
                <CheckCircle2 className="h-5 w-5 text-muted-foreground/60 mb-2" strokeWidth={1.75} />
                <p className="text-[13px] font-medium text-foreground">All caught up</p>
                <p className="text-[12px] text-muted-foreground mt-0.5">
                  No overdue or due-today follow-ups.
                </p>
              </div>
            ) : (
              actionTasks.map(task => {
                const bucket = classifyTaskBucket(task.dueDate, task.completed);
                const entityHref =
                  task.entityType && task.entityId
                    ? `/${task.entityType === "company" ? "companies" : `${task.entityType}s`}/${task.entityId}`
                    : null;
                return (
                  <div
                    key={task.id}
                    className="flex items-center justify-between gap-4 px-6 py-2.5 hover:bg-muted/40 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Checkbox
                        checked={task.completed}
                        onCheckedChange={checked =>
                          toggleTask.mutate({ id: task.id, completed: Boolean(checked) })
                        }
                      />
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-foreground truncate">
                          {task.title}
                        </p>
                        {entityHref && task.entityLabel && (
                          <Link
                            href={entityHref}
                            className="text-[11px] text-muted-foreground hover:text-foreground truncate block"
                          >
                            {task.entityLabel}
                          </Link>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {task.dueDate && (
                        <span
                          className={`font-mono text-[11px] tabular-nums ${
                            bucket === "overdue"
                              ? "text-amber-600 dark:text-amber-400 font-medium"
                              : "text-muted-foreground"
                          }`}
                        >
                          {formatShortDate(task.dueDate)}
                        </span>
                      )}
                      <span
                        className={`text-[11px] capitalize ${
                          task.priority === "high"
                            ? "text-rose-600 dark:text-rose-400 font-medium"
                            : "text-muted-foreground"
                        }`}
                      >
                        {task.priority}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Quiet Deals + Recent Activity */}
        <div className="lg:col-span-5 flex flex-col divide-y divide-border">
          <div>
            <div className="flex h-10 items-center justify-between border-b border-border/70 px-6">
              <span className="text-[12px] font-medium text-foreground">
                Quiet records
                <span className="ml-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                  {staleDeals.length}
                </span>
              </span>
              <Link
                href="/deals"
                className="text-[12px] text-muted-foreground hover:text-foreground transition-colors"
              >
                View all
              </Link>
            </div>

            <div className="divide-y divide-border/60">
              {staleDeals.length === 0 ? (
                <p className="px-6 py-8 text-[12px] text-muted-foreground">
                  All active records have recent activity.
                </p>
              ) : (
                staleDeals.map(deal => (
                  <Link
                    key={deal.id}
                    href={`/deals/${deal.id}`}
                    className="flex items-center justify-between gap-3 px-6 py-2.5 hover:bg-muted/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-foreground truncate">
                        {deal.title}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {deal.stageName}
                        {deal.nextStep ? ` · ${deal.nextStep}` : ""}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-[12px] font-medium tabular-nums text-foreground">
                        {formatCurrency(deal.value, deal.currency)}
                      </p>
                      <p className="font-mono text-[11px] tabular-nums text-amber-600 dark:text-amber-400">
                        {deal.daysSinceActivity}d quiet
                      </p>
                    </div>
                  </Link>
                ))
              )}
            </div>
          </div>

          <div className="flex-1">
            <div className="flex h-10 items-center justify-between border-b border-border/70 px-6">
              <span className="text-[12px] font-medium text-foreground">Recent activity</span>
            </div>
            <div className="divide-y divide-border/60">
              {recentActivities.slice(0, 6).map(act => {
                const href = `/${act.entityType === "company" ? "companies" : `${act.entityType}s`}/${act.entityId}`;
                return (
                  <Link
                    key={act.id}
                    href={href}
                    className="flex items-baseline justify-between gap-3 px-6 py-2.5 hover:bg-muted/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] text-foreground truncate">{act.title}</p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {act.entityLabel} · {act.authorName}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                      {formatRelativeDays(act.occurredAt)}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <QuickCreateModals kind={quickCreate} onClose={() => setQuickCreate(null)} />
    </div>
  );
}
