import { QUEUES } from "@/lib/rules";
import { isWaiting, killWorker, stats, type Sim } from "@/lib/sim";
import { cn } from "@/lib/utils";
import { Power } from "lucide-react";
import type { ReactNode } from "react";
import { Panel, type Screen } from "./parts";
import { Throughput } from "./throughput";

export function Overview(screen: Screen) {
  const { sim, go } = screen;
  const now = stats(sim);
  return (
    <div className="grid gap-3 lg:grid-cols-5">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:col-span-5">
        <Stat label="Completed" value={now.completed.toLocaleString("en")} note="last 10 min" />
        <Stat label="Failed tries" value={`${(now.failureRate * 100).toFixed(1)}%`} note="tried again" />
        <Stat label="Waiting" value={now.waiting} note={`${now.busy} of ${now.workers} busy`} />
        <Stat label="Dead letter" value={now.dead} note={now.dead ? "need a fix" : "all clear"} loud={now.dead > 0} onOpen={() => go("dead")} />
      </dl>
      <Throughput history={sim.history} className="lg:col-span-4" />
      <Queues sim={sim} />
      <WorkerStrip {...screen} />
    </div>
  );
}

function Stat({ label, value, note, loud, onOpen }: { label: string; value: ReactNode; note: string; loud?: boolean; onOpen?: () => void }) {
  return (
    <div className={cn("relative rounded-xl border px-4 py-3 transition-colors sm:py-3.5", loud ? "border-foreground bg-foreground text-background" : "bg-card")}>
      <dt className={cn("text-xs", loud ? "text-background/70" : "text-subtle")}>{label}</dt>
      <dd className="mt-1.5">
        <span className="block font-display text-[26px] leading-none font-medium tracking-[-0.03em]">{value}</span>
        <span className={cn("mt-1.5 hidden text-xs sm:block", loud ? "text-background/70" : "text-subtle")}>{note}</span>
        {onOpen && <button type="button" aria-label={`Open ${label}`} onClick={onOpen} className="absolute inset-0 rounded-xl" />}
      </dd>
    </div>
  );
}

function Queues({ sim }: { sim: Sim }) {
  const waiting = sim.jobs.filter(isWaiting);
  return (
    <Panel title="Queues" className="hidden flex-col lg:flex">
      <ul className="flex flex-1 flex-col justify-around px-4 pt-2 pb-3.5">
        {QUEUES.map((queue) => {
          const count = waiting.filter((job) => job.queue === queue).length;
          return (
            <li key={queue}>
              <span className="flex justify-between text-[13px]">
                <span className="text-muted-foreground">{queue}</span>
                <span className="tabular-nums">{count}</span>
              </span>
              <span className="mt-2 flex gap-1">
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className={cn("h-1.5 flex-1 rounded-full transition-colors duration-300", i < count ? "bg-foreground" : "bg-muted")} />
                ))}
              </span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/** One card per worker, or one line per worker on phones. Every one can be killed. */
function WorkerStrip({ sim, act, openJob }: Screen) {
  return (
    <ul className="grid gap-2 sm:grid-cols-3 sm:gap-3 lg:col-span-5">
      {sim.workers.map((worker, i) => {
        const dead = worker.diedAt !== undefined;
        const job = sim.jobs.find((j) => j.id === worker.jobId);
        return (
          <li
            key={i}
            className={cn(
              "grid grid-cols-[4.5rem_1fr_auto] items-center gap-x-3 rounded-xl border bg-card px-4 py-2 text-[13px] transition-colors sm:grid-cols-[1fr_auto] sm:py-3",
              dead && "hatch border-dashed border-border-strong",
            )}
          >
            <span className={cn("font-medium", dead && "text-muted-foreground line-through")}>{worker.name}</span>
            <div className="h-5 truncate font-mono text-xs leading-5 text-muted-foreground sm:order-last sm:col-span-2 sm:mt-1">
              {dead && "no heartbeat, restarting"}
              {job && (
                <button type="button" onClick={() => openJob(job.id)} className="hover:text-foreground hover:underline">
                  {job.type}
                </button>
              )}
              {!dead && !job && "waiting for a job"}
            </div>
            <button
              type="button"
              disabled={dead}
              aria-label={`Kill ${worker.name}`}
              title={`Kill ${worker.name}`}
              onClick={() => act((s) => killWorker(s, worker.name))}
              className="-m-1.5 rounded-md p-1.5 text-subtle transition-colors hover:bg-muted hover:text-foreground disabled:opacity-30"
            >
              <Power className="size-3.5" />
            </button>
            <div className="order-last hidden sm:col-span-2 sm:block">
              <Progress value={job ? worker.elapsed / worker.duration : 0} id={job?.id} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function Progress({ value, id }: { value: number; id?: string }) {
  return (
    <div aria-hidden className="mt-2 h-1 overflow-hidden rounded-full bg-muted">
      {id && (
        <div
          key={id}
          className="h-full origin-left rounded-full bg-foreground transition-transform duration-200 ease-linear"
          style={{ transform: `scaleX(${Math.min(1, value)})` }}
        />
      )}
    </div>
  );
}
