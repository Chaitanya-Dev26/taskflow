import { replay, type Attempt, type Job } from "@/lib/sim";
import { cn } from "@/lib/utils";
import { ArrowLeft, Check, Inbox, Loader, RotateCcw, TriangleAlert, Unplug, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "../ui/button";
import { ago, Panel, StateBadge, took, type Screen } from "./parts";

const OUTCOMES: Record<NonNullable<Attempt["outcome"]> | "running", { label: string; icon: LucideIcon }> = {
  running: { label: "Running", icon: Loader },
  succeeded: { label: "Succeeded", icon: Check },
  failed: { label: "Failed", icon: TriangleAlert },
  lost: { label: "Lost", icon: Unplug },
};

/** One job's whole story: every attempt, which worker ran it, and what went wrong. */
export function JobDetail({ job, sim, act, go }: Screen & { job: Job }) {
  const details = [
    ["Queue", job.queue],
    ["Attempts", `${job.attempts.length} of ${job.maxAttempts}`],
    ["Created", ago(sim.now - job.createdAt)],
    ["Worker", job.attempts.at(-1)?.worker ?? "none yet"],
  ];

  return (
    <>
      <button type="button" onClick={() => go("jobs")} className="mb-3 flex items-center gap-1.5 text-[13px] text-subtle transition-colors hover:text-foreground">
        <ArrowLeft className="size-3.5" /> All jobs
      </button>
      <div className="mb-4 flex min-h-9 flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="font-mono text-[17px] font-medium tracking-tight">{job.type}</h2>
        <span className="font-mono text-[13px] text-subtle">{job.id}</span>
        <StateBadge state={job.state} />
        {job.state === "dead" && (
          <Button size="sm" variant="primary" className="ml-auto" onClick={() => act((s) => replay(s, [job.id]))}>
            <RotateCcw /> Replay
          </Button>
        )}
      </div>
      <div className="grid gap-3 md:grid-cols-[3fr_2fr]">
        <Panel title="Timeline">
          <ol className="px-4 pt-3 pb-4">
            <Step icon={Inbox} title="Accepted and saved" note="Your app gets its answer at this point" />
            {job.attempts.map((attempt, i) => {
              const { label, icon } = OUTCOMES[attempt.outcome ?? "running"];
              const note = attempt.endedAt ? `${took(attempt.endedAt - attempt.startedAt)} on ${attempt.worker}` : `on ${attempt.worker}`;
              return (
                <Step key={i} icon={icon} title={`Attempt ${i + 1}: ${label.toLowerCase()}`} note={note} spin={!attempt.outcome} loud={attempt.outcome === "succeeded"}>
                  {attempt.outcome === "failed" && job.error}
                  {attempt.outcome === "lost" && `${attempt.worker} stopped answering. The job goes to another worker.`}
                </Step>
              );
            })}
          </ol>
        </Panel>
        <div className="grid content-start gap-3">
          <Panel title="Details">
            <dl className="px-4 pt-2 pb-2.5 text-[13px]">
              {details.map(([label, value]) => (
                <div key={label} className="flex justify-between border-b py-2 last:border-0">
                  <dt className="text-subtle">{label}</dt>
                  <dd className="tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          <Panel title="Payload">
            <pre className="overflow-x-auto px-4 pt-2.5 pb-4 font-mono text-xs leading-relaxed text-muted-foreground">{JSON.stringify(job.payload, null, 2)}</pre>
          </Panel>
        </div>
      </div>
    </>
  );
}

function Step({
  icon: Icon,
  title,
  note,
  spin,
  loud,
  children,
}: {
  icon: LucideIcon;
  title: string;
  note: string;
  spin?: boolean;
  loud?: boolean;
  children?: ReactNode;
}) {
  return (
    <li className="appear relative flex gap-3 pb-4 before:absolute before:top-7 before:bottom-0 before:left-[13px] before:border-l last:pb-0 last:before:hidden">
      <span className={cn("flex size-[27px] shrink-0 items-center justify-center rounded-full border", loud ? "border-foreground bg-foreground text-background" : "bg-raised")}>
        <Icon className={cn("size-3.5", spin && "motion-safe:animate-spin")} aria-hidden />
      </span>
      <div className="min-w-0 pt-1 text-[13px]">
        <span className="font-medium">{title}</span>
        <span className="block text-xs text-subtle">{note}</span>
        {children && <p className="mt-2 rounded-md border bg-background px-2.5 py-1.5 font-mono text-[11.5px] leading-relaxed text-muted-foreground">{children}</p>}
      </div>
    </li>
  );
}
