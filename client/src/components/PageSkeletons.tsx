import { Skeleton } from "@/components/ui/skeleton";

export function OverviewSkeleton() {
  return (
    <div className="flex flex-col flex-1">
      <header className="sticky top-0 z-20 flex h-12 items-center justify-between border-b border-border bg-background/95 px-5">
        <Skeleton className="h-3.5 w-20" />
        <div className="flex items-center gap-2">
          <Skeleton className="h-7 w-16 rounded-[5px]" />
          <Skeleton className="h-7 w-24 rounded-[5px]" />
        </div>
      </header>

      {/* Hairline Metric Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border border-b border-border">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="px-6 py-5 space-y-2.5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-6 w-28" />
            <Skeleton className="h-2.5 w-20" />
          </div>
        ))}
      </section>

      {/* Stage bar & legend */}
      <section className="border-b border-border px-6 py-4 space-y-3">
        <div className="flex items-center justify-between">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-3 w-20" />
        </div>
        <Skeleton className="h-1.5 w-full rounded-full" />
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex items-center gap-2">
              <Skeleton className="h-2 w-2 rounded-full" />
              <Skeleton className="h-3 w-14" />
              <Skeleton className="h-3 w-12" />
            </div>
          ))}
        </div>
      </section>

      {/* Two-column hairline split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 flex-1 divide-y lg:divide-y-0 lg:divide-x divide-border">
        <div className="lg:col-span-7 flex flex-col">
          <div className="flex h-10 items-center justify-between border-b border-border/70 px-6">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-3 w-16" />
          </div>
          <div className="divide-y divide-border/60">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-6 py-3">
                <Skeleton className="h-4 w-4 rounded-[3px] shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-3/5" />
                  <Skeleton className="h-2.5 w-2/5" />
                </div>
                <Skeleton className="h-3 w-12 shrink-0" />
                <Skeleton className="h-3 w-10 shrink-0" />
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 flex flex-col divide-y divide-border">
          <div>
            <div className="flex h-10 items-center justify-between border-b border-border/70 px-6">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-3 w-12" />
            </div>
            <div className="divide-y divide-border/60">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="flex items-center justify-between gap-3 px-6 py-3">
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-3/4" />
                    <Skeleton className="h-2.5 w-1/2" />
                  </div>
                  <div className="space-y-1.5 flex flex-col items-end">
                    <Skeleton className="h-3.5 w-16" />
                    <Skeleton className="h-2.5 w-12" />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex-1">
            <div className="flex h-10 items-center border-b border-border/70 px-6">
              <Skeleton className="h-3 w-24" />
            </div>
            <div className="divide-y divide-border/60">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="flex items-start justify-between gap-3 px-6 py-2.5">
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3 w-4/5" />
                    <Skeleton className="h-2.5 w-3/5" />
                  </div>
                  <Skeleton className="h-2.5 w-10 shrink-0" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export function DealsBoardSkeleton() {
  const laneCounts = [2, 3, 2, 1];
  return (
    <div className="flex flex-1 gap-4 overflow-x-auto bg-muted/35 px-5 py-4 min-h-0">
      {laneCounts.map((cardCount, colIdx) => (
        <div key={colIdx} className="flex w-[280px] shrink-0 flex-col">
          <div className="mb-2.5 flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <Skeleton className="h-2 w-2 rounded-full" />
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-3 w-4" />
            </div>
            <Skeleton className="h-3 w-14" />
          </div>
          <div className="space-y-2">
            {Array.from({ length: cardCount }).map((_, rowIdx) => (
              <div
                key={rowIdx}
                className="rounded-md border border-border/80 bg-card p-3 space-y-2.5"
              >
                <Skeleton className="h-3.5 w-4/5" />
                <div className="flex items-center justify-between">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-3 w-14" />
                </div>
                <div className="flex items-center justify-between border-t border-border/60 pt-2">
                  <Skeleton className="h-2.5 w-32" />
                  <Skeleton className="h-2.5 w-12" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function TableRowsSkeleton({
  columns,
  rows = 6,
  withAvatar = false,
}: {
  columns: number;
  rows?: number;
  withAvatar?: boolean;
}) {
  const widths = ["w-40", "w-28", "w-24", "w-32", "w-20", "w-16", "w-24"];
  return (
    <>
      {Array.from({ length: rows }).map((_, rIdx) => (
        <tr key={rIdx} className="border-b border-border/60">
          {Array.from({ length: columns }).map((__, cIdx) => (
            <td
              key={cIdx}
              className={`py-2.5 ${cIdx === 0 ? "pl-5 pr-3" : cIdx === columns - 1 ? "pl-3 pr-5" : "px-3"}`}
            >
              {cIdx === 0 && withAvatar ? (
                <div className="flex items-center gap-2.5">
                  <Skeleton className="h-6 w-6 rounded-full shrink-0" />
                  <div className="space-y-1.5">
                    <Skeleton className="h-3 w-28" />
                    <Skeleton className="h-2.5 w-20" />
                  </div>
                </div>
              ) : (
                <Skeleton
                  className={`h-3 ${widths[(cIdx + rIdx) % widths.length]} ${
                    cIdx === columns - 1 ? "ml-auto" : ""
                  }`}
                />
              )}
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function TasksListSkeleton() {
  return (
    <div className="divide-y divide-border">
      {[3, 4].map((count, gIdx) => (
        <section key={gIdx}>
          <div className="flex h-9 items-center gap-2 border-b border-border/60 bg-muted/25 px-5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-3 w-5" />
          </div>
          <div className="divide-y divide-border/60">
            {Array.from({ length: count }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-5 py-3">
                <Skeleton className="h-4 w-4 rounded-[3px] shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-2/5" />
                  <Skeleton className="h-2.5 w-1/4" />
                </div>
                <Skeleton className="h-3 w-16 hidden sm:block" />
                <Skeleton className="h-3 w-12" />
                <Skeleton className="h-3 w-10" />
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export function DetailSplitSkeleton({
  variant = "deal",
}: {
  variant?: "deal" | "contact" | "company";
}) {
  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Breadcrumb 48px header */}
      <header className="sticky top-0 z-20 flex h-12 items-center justify-between border-b border-border bg-background/95 px-5">
        <div className="flex items-center gap-2">
          <Skeleton className="h-3 w-14" />
          <Skeleton className="h-3 w-3 rounded-full opacity-50" />
          <Skeleton className="h-3 w-44" />
        </div>
        <Skeleton className="h-7 w-7 rounded-[5px]" />
      </header>

      <div className="flex flex-1 flex-col lg:flex-row min-h-0">
        {/* Left main canvas */}
        <div className="flex-1 min-w-0 px-6 sm:px-8 py-6 space-y-6">
          <div className="space-y-3">
            {variant === "contact" ? (
              <div className="flex items-center gap-3">
                <Skeleton className="h-9 w-9 rounded-full shrink-0" />
                <div className="space-y-1.5 flex-1">
                  <Skeleton className="h-5 w-48" />
                  <Skeleton className="h-3 w-32" />
                </div>
              </div>
            ) : (
              <Skeleton className="h-6 w-2/3 max-w-md" />
            )}

            {variant === "deal" && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-6 w-20 rounded-[5px]" />
                ))}
              </div>
            )}
          </div>

          {variant === "deal" && (
            <div className="space-y-2 border-t border-border/70 pt-4">
              <Skeleton className="h-2.5 w-16" />
              <div className="flex items-center gap-2">
                <Skeleton className="h-8 flex-1 rounded-[5px]" />
                <Skeleton className="h-8 w-36 rounded-[5px]" />
              </div>
            </div>
          )}

          {/* Timeline tabs + composer + stream */}
          <div className="space-y-5 pt-2">
            <div className="flex items-center gap-5 border-b border-border pb-2.5">
              <Skeleton className="h-3.5 w-16" />
              <Skeleton className="h-3.5 w-14" />
            </div>

            <div className="rounded-md border border-border p-3 space-y-2.5">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-12 w-full" />
              <div className="flex items-center justify-between pt-1">
                <div className="flex items-center gap-1.5">
                  <Skeleton className="h-6 w-14" />
                  <Skeleton className="h-6 w-12" />
                  <Skeleton className="h-6 w-16" />
                </div>
                <Skeleton className="h-7 w-12 rounded-[5px]" />
              </div>
            </div>

            <div className="divide-y divide-border/60">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="flex gap-3 py-3.5">
                  <Skeleton className="h-4 w-4 mt-0.5 rounded-[3px] shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="flex items-center gap-2">
                      <Skeleton className="h-3.5 w-48" />
                      <Skeleton className="h-3 w-24" />
                    </div>
                    <Skeleton className="h-3 w-full" />
                    <Skeleton className="h-3 w-4/5" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right 320px Properties rail */}
        <aside className="w-full lg:w-[320px] shrink-0 border-t lg:border-t-0 lg:border-l border-border bg-muted/20 px-5 py-6 space-y-6">
          <div className="space-y-3">
            <Skeleton className="h-2.5 w-20" />
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="grid grid-cols-[100px_1fr] items-center gap-2">
                <Skeleton className="h-3 w-16" />
                <Skeleton className="h-7 w-full rounded-[5px]" />
              </div>
            ))}
          </div>

          <div className="space-y-3 border-t border-border pt-5">
            <div className="flex items-center justify-between">
              <Skeleton className="h-2.5 w-24" />
              <Skeleton className="h-2.5 w-8" />
            </div>
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="space-y-1.5">
                <Skeleton className="h-2.5 w-20" />
                <Skeleton className="h-7 w-full rounded-[5px]" />
              </div>
            ))}
          </div>

          <div className="space-y-3 border-t border-border pt-5">
            <Skeleton className="h-2.5 w-20" />
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between py-1">
                <Skeleton className="h-3 w-28" />
                <Skeleton className="h-3 w-16" />
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}

export function SettingsRowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="divide-y divide-border/70 border-y border-border">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center justify-between gap-3 py-3">
          <div className="flex items-center gap-2.5 flex-1">
            <Skeleton className="h-2 w-2 rounded-full shrink-0" />
            <Skeleton className="h-3.5 w-36" />
            <Skeleton className="h-3 w-14" />
          </div>
          <div className="flex items-center gap-1.5">
            <Skeleton className="h-6 w-6 rounded-[4px]" />
            <Skeleton className="h-6 w-6 rounded-[4px]" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function SidebarViewsSkeleton() {
  return (
    <div className="space-y-1 px-2 pt-0.5">
      <Skeleton className="h-2.5 w-10 mb-2" />
      {["w-32", "w-28", "w-36"].map((w, i) => (
        <div key={i} className="flex h-7 items-center gap-2">
          <Skeleton className="h-3.5 w-3.5 rounded-[3px] shrink-0" />
          <Skeleton className={`h-3 ${w}`} />
        </div>
      ))}
    </div>
  );
}
