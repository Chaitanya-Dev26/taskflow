import { cn } from "@/lib/utils";
import type { JobState } from "@/lib/types";
import {
  Ban,
  CalendarClock,
  CircleCheck,
  CircleDashed,
  Clock3,
  LoaderCircle,
  OctagonX,
  RotateCw,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

export function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 rounded-full border px-2 text-[11px] font-medium leading-none whitespace-nowrap [&_svg]:size-3",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Monochrome state language: fill and icon carry meaning, not color.
 *  Final-bad states (dead) are inverted so they still pop on a grey page. */
const STATE: Record<JobState, { icon: LucideIcon; label: string; className: string; spin?: boolean }> = {
  succeeded: { icon: CircleCheck, label: "Succeeded", className: "bg-muted border-transparent text-foreground" },
  running: { icon: LoaderCircle, label: "Running", className: "bg-card text-foreground border-foreground/40", spin: true },
  queued: { icon: Clock3, label: "Queued", className: "bg-card text-muted-foreground" },
  scheduled: { icon: CalendarClock, label: "Scheduled", className: "bg-card text-muted-foreground border-dashed" },
  retrying: { icon: RotateCw, label: "Retrying", className: "bg-card text-foreground border-dashed border-foreground/50" },
  dead: { icon: OctagonX, label: "Dead", className: "bg-foreground text-background border-foreground" },
  cancelled: { icon: Ban, label: "Cancelled", className: "bg-card text-subtle line-through decoration-1" },
};

export function StateBadge({ state }: { state: JobState }) {
  const s = STATE[state] ?? { icon: CircleDashed, label: state, className: "" };
  const Icon = s.icon;
  return (
    <Badge className={s.className}>
      <Icon className={s.spin ? "animate-spin" : undefined} />
      {s.label}
    </Badge>
  );
}

export function StateIcon({ state, className }: { state: JobState; className?: string }) {
  const s = STATE[state];
  const Icon = s?.icon ?? CircleDashed;
  return <Icon className={cn(s?.spin && "animate-spin", className)} />;
}

export function QueueBadge({ queue }: { queue: string }) {
  const bars = queue === "high" ? 3 : queue === "default" ? 2 : 1;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <span className="flex items-end gap-[2px]" aria-hidden>
        {[1, 2, 3].map((b) => (
          <span key={b} className={cn("w-[3px] rounded-sm", b <= bars ? "bg-foreground" : "bg-border")} style={{ height: 4 + b * 3 }} />
        ))}
      </span>
      {queue}
    </span>
  );
}
