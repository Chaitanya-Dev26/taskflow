import { killWorker } from "@/lib/sim";
import { cn } from "@/lib/utils";
import { Power } from "lucide-react";
import { Button } from "../ui/button";
import { Progress } from "./overview";
import type { Screen } from "./parts";

export function Workers({ sim, act, openJob }: Screen) {
  return (
    <>
      <p className="mb-4 max-w-lg text-[13px] leading-relaxed text-muted-foreground">
        Workers run your code. Kill one while it is busy: its job goes back in line and another worker finishes it.
      </p>
      <ul className="grid gap-3">
        {sim.workers.map((worker, i) => {
          const dead = worker.diedAt !== undefined;
          const job = sim.jobs.find((j) => j.id === worker.jobId);
          return (
            <li
              key={i}
              className={cn(
                "grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-1 rounded-xl border bg-card p-4 transition-colors sm:grid-cols-[9rem_1fr_6rem_auto] sm:p-5",
                dead && "hatch border-dashed border-border-strong",
              )}
            >
              <div>
                <span className={cn("text-sm font-medium", dead && "text-muted-foreground line-through")}>{worker.name}</span>
                <span className="block text-xs text-subtle">{dead ? "Killed" : job ? "Busy" : "Free"}</span>
              </div>
              <div className="order-last col-span-2 mt-2 min-w-0 sm:order-none sm:col-span-1 sm:mt-0">
                <div className="h-5 truncate font-mono text-[13px] text-muted-foreground">
                  {dead && "no heartbeat, restarting"}
                  {job && (
                    <button type="button" onClick={() => openJob(job.id)} className="hover:text-foreground hover:underline">
                      {job.type} <span className="text-subtle">{job.id}</span>
                    </button>
                  )}
                  {!dead && !job && "waiting for a job"}
                </div>
                <Progress value={job ? worker.elapsed / worker.duration : 0} id={job?.id} />
              </div>
              <span className="hidden text-right text-[13px] text-subtle tabular-nums sm:block">{worker.finished} done</span>
              <Button size="sm" disabled={dead} aria-label={`Kill ${worker.name}`} onClick={() => act((s) => killWorker(s, worker.name))}>
                <Power /> Kill
              </Button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
