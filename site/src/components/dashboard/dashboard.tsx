"use client";

import { SCENARIOS, type ScenarioId } from "@/lib/scenarios";
import { canKillWorker, killWorker, pin, sendJob, stats, type Sim } from "@/lib/sim";
import { setScenario, useScenario } from "@/lib/use-scenario";
import { useSim } from "@/lib/use-sim";
import { cn } from "@/lib/utils";
import { Check, Cpu, LayoutDashboard, ListChecks, OctagonX, Pause, Play, Power, Search, Send, Unplug, type LucideIcon } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "../ui/button";
import { LogoMark } from "../ui/icons";
import { Segmented } from "../ui/segmented";
import { DeadLetter } from "./dead-letter";
import { JobDetail } from "./job-detail";
import { Jobs } from "./jobs";
import { Overview } from "./overview";
import { PageHeader, type Page, type Screen } from "./parts";
import { Workers } from "./workers";

const PAGES: { id: Page; title: string; icon: LucideIcon; Content: (screen: Screen) => React.ReactNode }[] = [
  { id: "overview", title: "Overview", icon: LayoutDashboard, Content: Overview },
  { id: "jobs", title: "Jobs", icon: ListChecks, Content: Jobs },
  { id: "workers", title: "Workers", icon: Cpu, Content: Workers },
  { id: "dead", title: "Dead letter", icon: OctagonX, Content: DeadLetter },
];

const USE_CASES = (Object.keys(SCENARIOS) as ScenarioId[]).map((value) => ({ value, label: SCENARIOS[value].label }));

/** A working copy of the real dashboard, run by a simulation in the browser. */
export function Dashboard() {
  const scenario = useScenario();
  const [page, setPage] = useState<Page>("overview");
  return <LiveDashboard key={scenario} scenario={scenario} page={page} setPage={setPage} />;
}

function LiveDashboard({ scenario, page, setPage }: { scenario: ScenarioId; page: Page; setPage: (page: Page) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const { sim, playing, toggle, act, change } = useSim(ref, scenario);
  const { title, Content } = PAGES.find((p) => p.id === page)!;
  const openedJob = sim.jobs.find((j) => j.id === sim.pinned);

  const go = (next: Page) => {
    setPage(next);
    change((s) => pin(s));
  };
  const screen: Screen = { sim, act, go, openJob: (id) => change((s) => pin(s, id)) };

  return (
    <div ref={ref} className="relative flex h-[46rem] flex-col overflow-hidden rounded-2xl border bg-[#050505] text-left md:h-[39.5rem]">
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b px-2.5 md:grid md:grid-cols-[1fr_auto_1fr] md:px-4">
        <span className="hidden text-xs text-subtle md:block">Live demo with sample data</span>
        <Segmented label="Use case" options={USE_CASES} value={scenario} onChange={setScenario} />
        <button
          type="button"
          onClick={toggle}
          className="flex h-8 items-center gap-1.5 justify-self-end rounded-lg px-2.5 text-xs text-subtle transition-colors hover:bg-muted hover:text-foreground"
        >
          {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
          <span className="max-sm:sr-only">{playing ? "Pause" : "Play"}</span>
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <Sidebar page={page} dead={stats(sim).dead} go={go} />
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 md:p-6">
          {openedJob ? (
            <JobDetail job={openedJob} {...screen} />
          ) : (
            <>
              <PageHeader title={title}>
                <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
                  <Button size="sm" onClick={() => act(sendJob)}>
                    <Send /> Send a job
                  </Button>
                  <Button size="sm" variant="primary" disabled={!canKillWorker(sim)} onClick={() => act((s) => killWorker(s))}>
                    <Power /> Kill a worker
                  </Button>
                </div>
              </PageHeader>
              <Content {...screen} />
            </>
          )}
        </div>
      </div>
      <Messages sim={sim} />
    </div>
  );
}

function Sidebar({ page, dead, go }: { page: Page; dead: number; go: (page: Page) => void }) {
  return (
    <nav aria-label="Dashboard" className="flex shrink-0 gap-1 overflow-x-auto border-b p-2 md:w-52 md:flex-col md:border-r md:border-b-0 md:p-3">
      <span className="hidden items-center gap-2 px-2.5 pt-1.5 pb-4 font-display text-[15px] font-medium tracking-[-0.03em] md:flex">
        <LogoMark className="size-[18px]" /> TaskFlow
      </span>
      {PAGES.map(({ id, title, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-current={id === page ? "page" : undefined}
          onClick={() => go(id)}
          className={cn(
            "flex h-9 shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-[13px] whitespace-nowrap outline-offset-[-2px] transition-colors",
            id === page ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-raised hover:text-foreground",
          )}
        >
          <Icon className="size-4 max-sm:hidden" strokeWidth={1.7} aria-hidden />
          {title}
          {id === "dead" && dead > 0 && (
            <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-foreground px-1 text-[11px] font-medium text-background tabular-nums md:ml-auto">
              {dead}
            </span>
          )}
        </button>
      ))}
    </nav>
  );
}

const MESSAGE_ICONS = { hit: Unplug, found: Search, ok: Check };

/** What just happened, in words. Each message leaves after a few seconds. */
function Messages({ sim }: { sim: Sim }) {
  const recent = sim.incidents.filter((i) => sim.now - i.at < 7000).slice(0, 3);
  return (
    <div role="status" className="pointer-events-none absolute right-3 bottom-3 left-3 md:left-auto md:w-[22rem]">
      <ol className="flex flex-col-reverse gap-2">
        {recent.map((incident) => {
          const Icon = MESSAGE_ICONS[incident.kind];
          return (
            <li
              key={incident.id}
              className="appear flex gap-3 rounded-xl border border-border-strong bg-raised/95 p-3 text-[13px] leading-snug shadow-2xl shadow-black backdrop-blur"
            >
              <Icon className="mt-px size-4 shrink-0" aria-hidden />
              {incident.text}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
