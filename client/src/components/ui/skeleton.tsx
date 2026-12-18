import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn(
        "bg-foreground/[0.065] dark:bg-foreground/[0.09] animate-pulse rounded-[4px]",
        className
      )}
      {...props}
    />
  );
}

export { Skeleton };
