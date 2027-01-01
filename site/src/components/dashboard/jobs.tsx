import { isWaiting, type Job } from "@/lib/sim";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { Segmented } from "../ui/segmented";
import { ago, StateBadge, type Screen } from "./parts";

const FILTERS = {
  all: { label: "All", keep: () => true },
  waiting: { label: "Waiting", keep: isWaiting },
  running: { label: "Running", keep: (job: Job) => job.state === "running" },
  done: { label: "Done", keep: (job: Job) => job.state === "succeeded" },
  dead: { label: "Dead", keep: (job: Job) => job.state === "dead" },
};
type Filter = keyof typeof FILTERS;
const OPTIONS = (Object.keys(FILTERS) as Filter[]).map((value) => ({ value, label: FILTERS[value].label }));

const ROWS = 10;

export function Jobs({ sim, openJob }: Screen) {
  const [filter, setFilter] = useState<Filter>("all");
  // New jobs arrive every second. The list holds still while someone points at it, so they can click.
  const [held, setHeld] = useState<string[] | null>(null);

  const jobs = held
    ? held.flatMap((id) => sim.jobs.find((j) => j.id === id) ?? [])
    : sim.jobs.filter(FILTERS[filter].keep).sort((a, b) => b.createdAt - a.createdAt).slice(0, ROWS);
  const hold = () => setHeld(jobs.map((j) => j.id));

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="min-w-0 overflow-x-auto">
          <Segmented
            label="Show jobs"
            options={OPTIONS}
            value={filter}
            onChange={(next) => {
              setFilter(next);
              setHeld(null);
            }}
            className="w-max"
          />
        </div>
        <span className="hidden text-xs text-subtle sm:block">{held ? "Holding still so you can click" : "Newest first"}</span>
      </div>
      <div className="overflow-hidden rounded-xl border bg-card" onPointerEnter={hold} onPointerLeave={() => setHeld(null)}>
        <table className="w-full table-fixed text-left text-[13px]">
          <thead className="border-b text-xs text-subtle">
            <tr className="[&>th]:px-4 [&>th]:py-2.5 [&>th]:font-normal">
              <th>Job</th>
              <th className="hidden w-24 md:table-cell">Queue</th>
              <th className="hidden w-24 sm:table-cell">Attempt</th>
              <th className="w-[7.5rem]">State</th>
              <th className="hidden w-28 text-right sm:table-cell">Created</th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((job) => (
              <tr
                key={job.id}
                className={cn("relative border-b transition-colors last:border-0 hover:bg-raised [&>td]:px-4 [&>td]:py-[7px]", job.yours && "bg-muted/70")}
              >
                <td className="truncate">
                  <button type="button" onClick={() => openJob(job.id)} className="font-mono text-[12.5px] outline-offset-[-2px] after:absolute after:inset-0">
                    {job.type}
                    <span className="ml-2 text-subtle">{job.id}</span>
                  </button>
                  {job.yours && <span className="ml-2 rounded bg-foreground px-1.5 py-0.5 text-[11px] font-medium text-background">yours</span>}
                </td>
                <td className="hidden text-muted-foreground md:table-cell">{job.queue}</td>
                <td className="hidden text-muted-foreground tabular-nums sm:table-cell">
                  {job.attempts.length} of {job.maxAttempts}
                </td>
                <td>
                  <StateBadge state={job.state} />
                </td>
                <td className="hidden text-right text-subtle tabular-nums sm:table-cell">{ago(sim.now - job.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!jobs.length && <p className="px-4 py-10 text-center text-[13px] text-subtle">No job is in this state right now.</p>}
      </div>
    </>
  );
}
