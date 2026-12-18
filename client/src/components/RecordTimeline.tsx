import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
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
  classifyTaskBucket,
  formatRelativeDays,
  formatShortDate,
  type ActivityType,
  type EntityType,
  type TaskPriority,
} from "@shared/crm";
import {
  ArrowRight,
  Calendar,
  Mail,
  MessageSquare,
  Phone,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

interface TimelineActivity {
  id: number;
  type: ActivityType;
  title: string;
  body: string | null;
  authorName: string;
  occurredAt: Date | string;
}

interface TimelineTask {
  id: number;
  title: string;
  description: string | null;
  dueDate: string | null;
  priority: TaskPriority;
  completed: boolean;
  assigneeName: string;
}

const ACTIVITY_META: Record<ActivityType, { label: string; icon: typeof MessageSquare }> = {
  note: { label: "Note", icon: MessageSquare },
  call: { label: "Call", icon: Phone },
  meeting: { label: "Meeting", icon: Calendar },
  email: { label: "Email", icon: Mail },
  stage_change: { label: "Stage", icon: ArrowRight },
  system: { label: "System", icon: Sparkles },
};

export function RecordTimeline({
  entityType,
  entityId,
  activities,
  tasks,
  onMutated,
}: {
  entityType: EntityType;
  entityId: number;
  activities: TimelineActivity[];
  tasks: TimelineTask[];
  onMutated: () => void;
}) {
  const [tab, setTab] = useState<"timeline" | "tasks">("timeline");
  const [activityType, setActivityType] = useState<"note" | "call" | "meeting" | "email">("note");
  const [actTitle, setActTitle] = useState("");
  const [actBody, setActBody] = useState("");

  const [taskTitle, setTaskTitle] = useState("");
  const [taskDue, setTaskDue] = useState("");
  const [taskPriority, setTaskPriority] = useState<TaskPriority>("medium");

  const createActivity = trpc.activities.create.useMutation({
    onSuccess: () => {
      setActTitle("");
      setActBody("");
      toast.success("Activity logged");
      onMutated();
    },
    onError: err => toast.error(err.message),
  });

  const deleteActivity = trpc.activities.delete.useMutation({
    onSuccess: () => onMutated(),
  });

  const createTask = trpc.tasks.create.useMutation({
    onSuccess: () => {
      setTaskTitle("");
      setTaskDue("");
      toast.success("Task added");
      onMutated();
    },
    onError: err => toast.error(err.message),
  });

  const toggleTask = trpc.tasks.toggleComplete.useMutation({
    onSuccess: () => onMutated(),
  });

  const deleteTask = trpc.tasks.delete.useMutation({
    onSuccess: () => onMutated(),
  });

  const openTaskCount = tasks.filter(t => !t.completed).length;

  return (
    <div className="space-y-5">
      {/* Quiet underline tabs */}
      <div className="flex items-center gap-5 border-b border-border">
        <button
          type="button"
          onClick={() => setTab("timeline")}
          className={`relative pb-2.5 text-[13px] font-medium transition-colors ${
            tab === "timeline"
              ? "text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-[1.5px] after:bg-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Activity
          <span className="ml-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
            {activities.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setTab("tasks")}
          className={`relative pb-2.5 text-[13px] font-medium transition-colors ${
            tab === "tasks"
              ? "text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-[1.5px] after:bg-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Tasks
          <span className="ml-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
            {openTaskCount}
          </span>
        </button>
      </div>

      {tab === "timeline" ? (
        <div className="space-y-6">
          {/* Linear-style quiet composer */}
          <form
            onSubmit={e => {
              e.preventDefault();
              if (!actTitle.trim()) return;
              createActivity.mutate({
                entityType,
                entityId,
                type: activityType,
                title: actTitle.trim(),
                body: actBody.trim() || undefined,
              });
            }}
            className="rounded-lg border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden focus-within:border-foreground/25 transition-colors"
          >
            <div className="px-3.5 pt-3 space-y-1.5">
              <input
                value={actTitle}
                onChange={e => setActTitle(e.target.value)}
                placeholder={`Log a ${activityType}...`}
                className="w-full bg-transparent text-[13px] font-medium text-foreground placeholder:text-muted-foreground/70 focus:outline-none"
              />
              <Textarea
                value={actBody}
                onChange={e => setActBody(e.target.value)}
                placeholder="Add details, takeaways, or next steps..."
                rows={2}
                className="min-h-[44px] border-0 bg-transparent px-0 py-1 text-[13px] text-muted-foreground placeholder:text-muted-foreground/60 shadow-none focus-visible:ring-0 resize-none"
              />
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-border/70 bg-muted/30 px-3 py-2">
              <div className="flex items-center gap-1">
                {(["note", "call", "meeting", "email"] as const).map(kind => {
                  const Meta = ACTIVITY_META[kind];
                  const Icon = Meta.icon;
                  const active = activityType === kind;
                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => setActivityType(kind)}
                      className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[12px] font-medium transition-colors ${
                        active
                          ? "bg-background text-foreground border border-border shadow-2xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Icon className="h-3 w-3" strokeWidth={1.75} />
                      {Meta.label}
                    </button>
                  );
                })}
              </div>
              <Button
                type="submit"
                size="sm"
                className="h-7 px-2.5 text-[12px] bg-foreground text-background hover:bg-foreground/90"
                disabled={!actTitle.trim() || createActivity.isPending}
              >
                Log
              </Button>
            </div>
          </form>

          {/* Feed */}
          {activities.length === 0 ? (
            <p className="py-6 text-[13px] text-muted-foreground">No activity yet.</p>
          ) : (
            <div className="relative space-y-5 before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-px before:bg-border/80">
              {activities.map(item => {
                const meta = ACTIVITY_META[item.type] ?? ACTIVITY_META.note;
                const Icon = meta.icon;
                return (
                  <div key={item.id} className="relative flex gap-3 group">
                    <div className="relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border bg-background text-muted-foreground">
                      <Icon className="h-3 w-3" strokeWidth={1.75} />
                    </div>
                    <div className="flex-1 min-w-0 pt-0.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[13px] leading-snug">
                          <span className="font-medium text-foreground">{item.title}</span>
                          <span className="ml-2 text-[12px] text-muted-foreground">
                            {item.authorName} · {formatRelativeDays(item.occurredAt)}
                          </span>
                        </p>
                        {item.type !== "system" && (
                          <button
                            type="button"
                            onClick={() => deleteActivity.mutate({ id: item.id })}
                            className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-opacity p-0.5"
                            title="Delete entry"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        )}
                      </div>
                      {item.body && (
                        <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground whitespace-pre-wrap">
                          {item.body}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <form
            onSubmit={e => {
              e.preventDefault();
              if (!taskTitle.trim()) return;
              createTask.mutate({
                title: taskTitle.trim(),
                dueDate: taskDue || null,
                priority: taskPriority,
                entityType,
                entityId,
              });
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <Input
              value={taskTitle}
              onChange={e => setTaskTitle(e.target.value)}
              placeholder="Add follow-up task..."
              className="h-8 text-[13px] flex-1"
            />
            <Input
              type="date"
              value={taskDue}
              onChange={e => setTaskDue(e.target.value)}
              className="h-8 text-[12px] sm:w-36"
            />
            <Select
              value={taskPriority}
              onValueChange={v => setTaskPriority(v as TaskPriority)}
            >
              <SelectTrigger className="h-8 text-[12px] sm:w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="high">High</SelectItem>
                <SelectItem value="medium">Medium</SelectItem>
                <SelectItem value="low">Low</SelectItem>
              </SelectContent>
            </Select>
            <Button
              type="submit"
              size="sm"
              className="h-8 px-3 text-[12px] bg-foreground text-background hover:bg-foreground/90"
              disabled={!taskTitle.trim() || createTask.isPending}
            >
              Add
            </Button>
          </form>

          {tasks.length === 0 ? (
            <p className="py-6 text-[13px] text-muted-foreground">No tasks scheduled.</p>
          ) : (
            <div className="divide-y divide-border/70 border-t border-border/70">
              {tasks.map(task => {
                const bucket = classifyTaskBucket(task.dueDate, task.completed);
                return (
                  <div
                    key={task.id}
                    className="flex items-center justify-between gap-3 py-2.5 group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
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
                            : "text-foreground font-medium"
                        }`}
                      >
                        {task.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 text-[12px] text-muted-foreground">
                      {task.dueDate && (
                        <span
                          className={`font-mono text-[11px] tabular-nums ${
                            bucket === "overdue"
                              ? "text-amber-600 dark:text-amber-400 font-medium"
                              : ""
                          }`}
                        >
                          {formatShortDate(task.dueDate)}
                        </span>
                      )}
                      <span className="capitalize text-[11px]">{task.priority}</span>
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
        </div>
      )}
    </div>
  );
}
