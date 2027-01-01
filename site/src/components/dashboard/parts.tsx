import type { JobState, Sim } from "@/lib/sim";
import { cn } from "@/lib/utils";
import { Check, Clock3, Loader, OctagonX, RotateCw, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export type Page = "overview" | "jobs" | "workers" | "dead";

/** What every page of the dashboard gets. */
export type Screen = {
  sim: Sim;
  act: (action: (s: Sim) => Sim) => void;
  go: (page: Page) => void;
  openJob: (id: string) => void;
};

export const STATES: Record<JobState, { label: string; icon: LucideIcon }> = {
  queued: { label: "Waiting", icon: Clock3 },
  running: { label: "Running", icon: Loader },
  retrying: { label: "Retrying", icon: RotateCw },
  succeeded: { label: "Succeeded", icon: Check },
  dead: { label: "Dead", icon: OctagonX },
};

export function StateBadge({ state }: { state: JobState }) {
  const { label, icon: Icon } = STATES[state];
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 rounded-full text-xs",
        state === "dead" ? "bg-foreground px-2 font-medium text-background" : "text-muted-foreground",
        state === "running" && "text-foreground",
      )}
    >
      <Icon className={cn("size-3.5", state === "running" && "motion-safe:animate-spin")} aria-hidden />
      {label}
    </span>
  );
}

export function Panel({ title, note, className, children }: { title: string; note?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={cn("rounded-xl border bg-card", className)}>
      <div className="flex items-center justify-between gap-3 px-4 pt-3.5">
        <h3 className="text-[13px] font-medium">{title}</h3>
        {note}
      </div>
      {children}
    </section>
  );
}

/** The title of a page, with its buttons on the right. */
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-4 flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <h2 className="font-display text-xl font-medium tracking-[-0.03em]">{title}</h2>
      {children}
    </div>
  );
}

export function ago(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  if (seconds < 2) return "now";
  return seconds < 60 ? `${seconds} s ago` : `${Math.floor(seconds / 60)} min ago`;
}

export const took = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
