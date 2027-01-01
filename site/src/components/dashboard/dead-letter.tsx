import { replay } from "@/lib/sim";
import { CheckCheck, RotateCcw } from "lucide-react";
import { Button } from "../ui/button";
import { ago, type Screen } from "./parts";

export function DeadLetter({ sim, act, openJob }: Screen) {
  const jobs = sim.jobs.filter((j) => j.state === "dead").sort((a, b) => b.finishedAt! - a.finishedAt!);
  return (
    <>
      <div className="mb-4 flex min-h-9 items-center justify-between gap-4">
        <p className="max-w-md text-[13px] leading-relaxed text-muted-foreground">
          These jobs ran out of attempts. Fix what broke them, then replay them.
        </p>
        <Button size="sm" variant="primary" disabled={!jobs.length} onClick={() => act((s) => replay(s, jobs.map((j) => j.id)))}>
          <RotateCcw /> Replay all
        </Button>
      </div>
      <ul className="overflow-hidden rounded-xl border bg-card">
        {jobs.map((job) => (
          <li key={job.id} className="appear flex items-center gap-4 border-b px-4 py-3.5 last:border-0">
            <div className="min-w-0 flex-1">
              <button type="button" onClick={() => openJob(job.id)} className="font-mono text-[13px] hover:underline">
                {job.type} <span className="text-subtle">{job.id}</span>
              </button>
              <p className="mt-1 truncate text-xs text-muted-foreground">{job.error}</p>
            </div>
            <span className="hidden text-xs text-subtle tabular-nums sm:block">{ago(sim.now - job.finishedAt!)}</span>
            <Button size="sm" aria-label={`Replay ${job.type} ${job.id}`} onClick={() => act((s) => replay(s, [job.id]))}>
              Replay
            </Button>
          </li>
        ))}
        {!jobs.length && (
          <li className="flex flex-col items-center gap-3 px-4 py-14 text-center text-[13px] text-muted-foreground">
            <CheckCheck className="size-6 text-foreground" strokeWidth={1.5} />
            Nothing left here. Your replayed jobs are running now.
          </li>
        )}
      </ul>
    </>
  );
}
