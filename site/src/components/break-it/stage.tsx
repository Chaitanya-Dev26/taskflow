import { isWaiting, ROWS, type Job, type Sim } from "@/lib/sim";
import { cn } from "@/lib/utils";
import { Check, Cpu, Power, Waypoints } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { Progress } from "../dashboard/overview";
import { BrandIcon } from "../ui/icons";
import "./stage.css";

type Spot = { place: "job-in-postgres" | "job-in-redis" | "job-on-worker"; i: number; look: "waiting" | "running" | "lost" | "gone" | "done" };

/** Where a job is right now, and how it looks there. */
function spotOf(sim: Sim, job: Job): Spot {
  const home = { place: "job-in-postgres", i: job.row } as const;
  if (job.state === "succeeded") return { ...home, look: "done" };

  const diedWith = sim.orphans.find((o) => o.jobId === job.id)?.worker;
  const worker = sim.workers.findIndex((w) => w.jobId === job.id || w.name === diedWith);
  if (worker >= 0) return { place: "job-on-worker", i: worker, look: diedWith ? "lost" : "running" };

  const inLine = sim.redis.indexOf(job.id);
  if (inLine >= 0) return { place: "job-in-redis", i: inLine, look: "waiting" };
  return { ...home, look: sim.outbox.some((o) => o.jobId === job.id) ? "waiting" : "gone" };
}

const looks: Record<Spot["look"], string> = {
  waiting: "border-[#4d4d4d] bg-[#1c1c1c] text-foreground",
  running: "border-[#8a8a8a] bg-[#2e2e2e] text-foreground",
  lost: "hatch border-dashed border-border-strong bg-background text-subtle line-through",
  gone: "job-gone border-border-strong bg-background text-subtle",
  done: "border-foreground bg-foreground text-background",
};

/** PostgreSQL, the coordinators, Redis and the workers, with every job drawn on top of them. */
export function Stage({ sim, running, onKillWorker }: { sim: Sim; running: boolean; onKillWorker: (name: string) => void }) {
  const jobs = Array.from({ length: ROWS }, (_, row) => sim.jobs.findLast((j) => j.row === row)).filter((j) => j !== undefined);
  return (
    <div className="stage">
      <div className="map">
        <Wires sim={sim} running={running} />
        <Postgres jobs={jobs} />
        <Coordinators sim={sim} />
        <Redis wiped={sim.wipe !== undefined} />
        <Workers sim={sim} onKill={onKillWorker} />
        {jobs.map((job) => {
          const { place, i, look } = spotOf(sim, job);
          return (
            <span
              key={job.id}
              aria-hidden
              className={cn("job flex items-center justify-center rounded-md border font-mono text-[11px] font-medium", place, looks[look])}
              style={{ "--i": i, "--column": i % 2, "--line": Math.floor(i / 2) } as CSSProperties}
            >
              {job.id}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function Place({ name, text, icon, className, children }: { name: string; text: string; icon: ReactNode; className: string; children: ReactNode }) {
  return (
    <div className={cn("place", className)}>
      <div className="absolute bottom-full left-0 flex w-full items-center gap-2.5 pb-3 whitespace-nowrap @min-[56rem]:pb-4">
        {icon}
        <span className="text-sm font-medium @min-[56rem]:text-[15px]">
          {name}
          <span className="ml-2 text-[13px] font-normal text-subtle @min-[56rem]:mt-0.5 @min-[56rem]:ml-0 @min-[56rem]:block">{text}</span>
        </span>
      </div>
      {children}
    </div>
  );
}

const iconLook = "size-[18px] shrink-0 @min-[56rem]:size-6";

function Postgres({ jobs }: { jobs: Job[] }) {
  return (
    <Place name="PostgreSQL" text="Every job is saved here first" icon={<BrandIcon name="postgresql" className={iconLook} />} className="place-postgres">
      <ul className="grid h-full grid-cols-2 rounded-xl border bg-card py-1 @min-[56rem]:grid-cols-1">
        {jobs.map((job) => (
          <li key={job.row} className="flex h-9 min-w-0 items-center gap-3 px-2 text-xs text-subtle">
            {/* What stays in PostgreSQL while the job itself is somewhere else. */}
            <span className="flex h-7 w-(--chip) shrink-0 items-center justify-center rounded-md border border-dashed font-mono text-[11px] text-subtle">{job.id}</span>
            <span className="hidden min-w-0 flex-1 truncate font-mono text-muted-foreground @min-[56rem]:block">{job.type}</span>
            <span className="flex items-center gap-1 @min-[56rem]:pr-1.5">
              {job.state === "succeeded" && <Check className="size-3 text-foreground" />}
              {isWaiting(job) ? "waiting" : job.state === "running" ? "running" : "done"}
            </span>
          </li>
        ))}
      </ul>
    </Place>
  );
}

function Coordinators({ sim }: { sim: Sim }) {
  return (
    <ul className="place place-coordinators grid grid-cols-2 gap-2 @min-[56rem]:grid-cols-1 @min-[56rem]:gap-8">
      {sim.coordinators.map((c, i) => {
        const dead = c.diedAt !== undefined;
        const leads = sim.leader === i;
        return (
          <li
            key={c.name}
            className={cn(
              "flex items-center gap-2 rounded-xl border bg-card px-2.5 text-xs transition-colors duration-300 @min-[56rem]:flex-col @min-[56rem]:justify-center @min-[56rem]:gap-1 @min-[56rem]:px-2",
              leads ? "border-[#8a8a8a] text-foreground" : "text-subtle",
              dead && "hatch jolt border-dashed border-border-strong",
            )}
          >
            <Waypoints className="size-4 shrink-0" strokeWidth={1.7} aria-hidden />
            <span className="min-w-0 @min-[56rem]:text-center">
              <span className={cn("block truncate font-medium", dead && "line-through")}>{c.name}</span>
              <span className="block text-[11px] text-subtle">{dead ? "stopped" : leads ? "leader" : "standby"}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Redis({ wiped }: { wiped: boolean }) {
  return (
    <Place name="Redis" text="The waiting line" icon={<BrandIcon name="redis" className={iconLook} />} className="place-redis">
      <div className={cn("relative grid h-full grid-cols-6 rounded-xl border bg-card transition-colors @min-[56rem]:grid-cols-1 @min-[56rem]:py-1", wiped && "hatch jolt border-dashed border-border-strong")}>
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className="flex items-center justify-center">
            <span className="h-7 w-(--chip) rounded-md border border-dashed" />
          </span>
        ))}
        {wiped && (
          <span className="label absolute inset-0 m-auto flex h-8 w-20 items-center justify-center rounded-md bg-foreground text-background">Wiped</span>
        )}
      </div>
    </Place>
  );
}

function Workers({ sim, onKill }: { sim: Sim; onKill: (name: string) => void }) {
  return (
    <Place name="Workers" text="They run your code" icon={<Cpu className={iconLook} strokeWidth={1.6} />} className="place-workers">
      <ul className="grid h-full grid-cols-3 gap-2 @min-[56rem]:grid-cols-1 @min-[56rem]:gap-3">
        {sim.workers.map((worker, i) => {
          const dead = worker.diedAt !== undefined;
          const job = sim.jobs.find((j) => j.id === worker.jobId);
          return (
            <li
              key={i}
              className={cn("relative min-w-0 rounded-xl border bg-card px-3 pt-2.5 transition-colors @min-[56rem]:px-4", dead && "hatch jolt border-dashed border-border-strong")}
            >
              <span className="flex items-center justify-between text-xs">
                <span className={cn("truncate font-medium", dead && "text-subtle line-through")}>{worker.name}</span>
                <button
                  type="button"
                  disabled={dead}
                  aria-label={`Kill ${worker.name}`}
                  title={`Kill ${worker.name}`}
                  onClick={() => onKill(worker.name)}
                  className="-m-1.5 rounded-md p-1.5 text-subtle transition-colors hover:bg-muted hover:text-foreground disabled:opacity-30"
                >
                  <Power className="size-3.5" />
                </button>
              </span>
              <span className="absolute top-9 right-4 left-[calc(1rem+var(--chip)+0.75rem)] hidden truncate font-mono text-xs leading-7 text-muted-foreground @min-[56rem]:block">
                {dead ? "restarting" : (job?.type ?? "free")}
              </span>
              <span className="absolute inset-x-3 bottom-2.5 @min-[56rem]:inset-x-4">
                <Progress value={job ? worker.elapsed / worker.duration : 0} id={job?.id} />
              </span>
            </li>
          );
        })}
      </ul>
    </Place>
  );
}

/** The ways between the places on wide screens. A way stands still when nobody uses it. */
function Wires({ sim, running }: { sim: Sim; running: boolean }) {
  const coordinators = sim.coordinators.map((c, i) => ({ y: [25, 75][i], on: sim.leader === i && c.diedAt === undefined }));
  const workers = sim.workers.map((w, i) => ({ y: [15.5, 50, 84.5][i], on: w.diedAt === undefined }));
  return (
    <div aria-hidden className="hidden @min-[56rem]:block">
      <Wire className="left-[31cqw] w-[21cqw]">
        {coordinators.map(({ y, on }) => (
          <Path key={y} on={on} moving={on && running} d={`M0 50 C 22 50 22 ${25 + y / 2} 50 ${25 + y / 2} S 78 50 100 50`} />
        ))}
      </Wire>
      <Wire className="left-[67cqw] w-[9cqw]">
        {workers.map(({ y, on }) => (
          <Path key={y} on={on} moving={on && running} d={`M0 50 C 50 50 50 ${y} 100 ${y}`} />
        ))}
      </Wire>
    </div>
  );
}

const Wire = ({ className, children }: { className: string; children: ReactNode }) => (
  <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={cn("absolute top-[5.25rem] h-[18.5rem] overflow-visible", className)}>
    {children}
  </svg>
);

const Path = ({ d, on, moving }: { d: string; on: boolean; moving: boolean }) => (
  <path
    d={d}
    fill="none"
    vectorEffect="non-scaling-stroke"
    strokeDasharray="3 5"
    className={cn("transition-[stroke] duration-300", on ? "stroke-[#7a7a7a]" : "stroke-[#2a2a2a]", moving && "flow")}
  />
);
