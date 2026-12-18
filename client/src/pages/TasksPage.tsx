import { TasksListSkeleton } from "@/components/PageSkeletons";
import { QuickCreateModals } from "@/components/QuickCreateModals";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { trpc } from "@/lib/trpc";
import { classifyTaskBucket, formatShortDate } from "@shared/crm";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";

export default function TasksPage() {
  const utils = trpc.useUtils();
  const { data: tasks = [], isLoading } = trpc.tasks.list.useQuery();
  const [createOpen, setCreateOpen] = useState(false);

  const toggleTask = trpc.tasks.toggleComplete.useMutation({
    onSuccess: () => {
      utils.tasks.list.invalidate();
      utils.overview.get.invalidate();
    },
  });

  const deleteTask = trpc.tasks.delete.useMutation({
    onSuccess: () => {
      utils.tasks.list.invalidate();
      utils.overview.get.invalidate();
    },
  });

  const buckets = {
    overdue: tasks.filter(t => classifyTaskBucket(t.dueDate, t.completed) === "overdue"),
    today: tasks.filter(t => classifyTaskBucket(t.dueDate, t.completed) === "today"),
    upcoming: tasks.filter(t => classifyTaskBucket(t.dueDate, t.completed) === "upcoming"),
    completed: tasks.filter(t => t.completed),
  };

  const groups = [
    { key: "overdue", title: "Overdue", dot: "bg-amber-500", items: buckets.overdue },
    { key: "today", title: "Due today", dot: "bg-primary", items: buckets.today },
    { key: "upcoming", title: "Upcoming", dot: "bg-zinc-400", items: buckets.upcoming },
    { key: "completed", title: "Completed", dot: "bg-emerald-500", items: buckets.completed },
  ];

  const openCount = buckets.overdue.length + buckets.today.length + buckets.upcoming.length;

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <header className="sticky top-0 z-20 flex h-12 items-center justify-between border-b border-border bg-background/95 backdrop-blur-xs px-5">
        <div className="flex items-center gap-2">
          <h1 className="text-[13px] font-medium text-foreground">Tasks</h1>
          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
            {openCount}
          </span>
        </div>
        <Button
          size="sm"
          className="h-7 px-2.5 text-[12px] bg-foreground text-background hover:bg-foreground/90"
          onClick={() => setCreateOpen(true)}
        >
          <Plus className="h-3.5 w-3.5 mr-1" strokeWidth={1.75} />
          New task
        </Button>
      </header>

      {isLoading ? (
        <TasksListSkeleton />
      ) : (
        <div className="flex-1">
          {groups.map(group => (
            <section key={group.key}>
              <div className="flex h-8 items-center gap-2 border-b border-border bg-muted/40 px-5">
                <span className={`h-1.5 w-1.5 rounded-full ${group.dot}`} />
                <h2 className="text-[12px] font-medium text-foreground">{group.title}</h2>
                <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                  {group.items.length}
                </span>
              </div>

              {group.items.length === 0 ? (
                <p className="border-b border-border/60 px-5 py-3 text-[12px] text-muted-foreground/75">
                  No tasks
                </p>
              ) : (
                <div className="divide-y divide-border/60 border-b border-border/60">
                  {group.items.map(task => {
                    const entityHref =
                      task.entityType && task.entityId
                        ? `/${task.entityType === "company" ? "companies" : `${task.entityType}s`}/${task.entityId}`
                        : null;
                    return (
                      <div
                        key={task.id}
                        className="flex items-center justify-between gap-4 px-5 py-2.5 hover:bg-muted/35 group transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Checkbox
                            checked={task.completed}
                            onCheckedChange={checked =>
                              toggleTask.mutate({ id: task.id, completed: Boolean(checked) })
                            }
                          />
                          <span
                            className={`text-[13px] truncate ${
                              task.completed
                                ? "line-through text-muted-foreground"
                                : "font-medium text-foreground"
                            }`}
                          >
                            {task.title}
                          </span>
                          {entityHref && task.entityLabel && (
                            <Link
                              href={entityHref}
                              className="hidden sm:inline text-[12px] text-muted-foreground hover:text-foreground truncate"
                            >
                              {task.entityLabel}
                            </Link>
                          )}
                        </div>

                        <div className="flex items-center gap-4 shrink-0 text-[12px] text-muted-foreground">
                          <span className="hidden md:inline text-[12px]">{task.assigneeName}</span>
                          {task.dueDate && (
                            <span
                              className={`font-mono text-[11px] tabular-nums ${
                                group.key === "overdue"
                                  ? "text-amber-600 dark:text-amber-400 font-medium"
                                  : ""
                              }`}
                            >
                              {formatShortDate(task.dueDate)}
                            </span>
                          )}
                          <span
                            className={`w-12 text-right text-[11px] capitalize ${
                              task.priority === "high"
                                ? "text-rose-600 dark:text-rose-400 font-medium"
                                : ""
                            }`}
                          >
                            {task.priority}
                          </span>
                          <button
                            type="button"
                            onClick={() => deleteTask.mutate({ id: task.id })}
                            className="opacity-0 group-hover:opacity-100 hover:text-destructive transition-opacity"
                            title="Delete task"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      <QuickCreateModals kind={createOpen ? "task" : null} onClose={() => setCreateOpen(false)} />
    </div>
  );
}
