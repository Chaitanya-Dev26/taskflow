"use client";

import { cn } from "@/lib/utils";
import { BellRing, Check, CheckCheck, OctagonX, RotateCw, Timer, type LucideIcon } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Section } from "../ui/layout";
import { Segmented } from "../ui/segmented";
import { RUNS, type Run, type State } from "./runs";

const STATES: Record<State, { icon: LucideIcon; label: string }> = {
  recovered: { icon: RotateCw, label: "Recovered" },
  failed: { icon: OctagonX, label: "Failed" },
  slow: { icon: Timer, label: "Slow" },
  done: { icon: Check, label: "Done" },
};

const FILTERS = [
  { value: "all", label: "All" },
  { value: "failed", label: "Failed" },
  { value: "slow", label: "Slow" },
] as const;
type Filter = (typeof FILTERS)[number]["value"];

export function Monitoring() {
  const [filter, setFilter] = useState<Filter>("all");
  const [opened, setOpened] = useState(RUNS[0]);
  const detail = useRef<HTMLDivElement>(null);
  const runs = RUNS.filter((run) => filter === "all" || run.state === filter);

  function show(next: Filter) {
    setFilter(next);
    setOpened(RUNS.find((run) => next === "all" || run.state === next)!);
  }

  /** On small screens the details are below the list, so they come into view. */
  function open(run: Run) {
    setOpened(run);
    if (!matchMedia("(width >= 64rem)").matches) detail.current?.scrollIntoView();
  }

  return (
    <Section id="monitoring" title="Know before your customers do." text="Every job has a timeline, a log and an alert.">
      <div className="grid border-t lg:grid-cols-[24rem_1fr]">
        <div className="border-b lg:border-r lg:border-b-0">
          <div className="flex h-16 items-center justify-between border-b px-5 sm:px-10 lg:pr-5">
            <h3 className="text-[13px] font-medium">Runs</h3>
            <Segmented label="Show runs" options={FILTERS} value={filter} onChange={show} />
          </div>
          <ul>
            {runs.map((run) => {
              const { icon: Icon, label } = STATES[run.state];
              const isOpen = run === opened;
              return (
                <li key={run.type} className={cn("border-b last:border-b-0", filter !== "all" && "lg:last:border-b")}>
                  <button
                    type="button"
                    aria-pressed={isOpen}
                    onClick={() => open(run)}
                    className={cn(
                      "flex h-[4.6rem] w-full items-center gap-4 border-l-2 border-transparent pr-5 pl-[18px] text-left outline-offset-[-2px] transition-colors sm:pl-[38px]",
                      isOpen ? "border-foreground bg-raised" : "hover:bg-card",
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono text-[13px]">{run.type}</span>
                      <span className="mt-1 block truncate text-xs text-subtle">{run.about}</span>
                    </span>
                    <span className="text-right text-xs">
                      <span className={cn("flex items-center justify-end gap-1.5", run.state === "done" ? "text-subtle" : "text-foreground")}>
                        <Icon className="size-3.5" aria-hidden /> {label}
                      </span>
                      <span className="mt-1 block text-subtle tabular-nums">{run.took}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        <div ref={detail} className="min-w-0 scroll-mt-20">
          <Detail key={opened.type} run={opened} />
        </div>
      </div>
    </Section>
  );
}

function Detail({ run }: { run: Run }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-3 border-b px-5 font-mono text-[13px] sm:px-10 lg:px-8">
        {run.type} <span className="truncate text-subtle">{run.about}</span>
        <span className="ml-auto font-sans text-xs whitespace-nowrap text-subtle">{run.took}</span>
      </div>
      <Part title="Timeline" className="min-h-[18.5rem] border-b">
        <Timeline run={run} />
      </Part>
      <div className="grid flex-1 md:grid-cols-2">
        <Part title="Log" className="min-h-[13.5rem] border-b md:border-r md:border-b-0">
          <ol className="grid gap-2 font-mono text-xs leading-relaxed">
            {run.log.map(({ at, text }) => (
              <li key={at + text} className="flex gap-4">
                <span className="text-subtle">{at}</span>
                <span className="text-muted-foreground">{text}</span>
              </li>
            ))}
          </ol>
        </Part>
        <Part title="Alert">
          <Alert run={run} />
        </Part>
      </div>
    </div>
  );
}

const Part = ({ title, className, children }: { title: string; className?: string; children: ReactNode }) => (
  <section className={cn("px-5 pt-5 pb-7 sm:px-10 lg:px-8", className)}>
    <h4 className="mb-4 text-xs text-subtle">{title}</h4>
    {children}
  </section>
);

const BARS = {
  wait: "border border-dashed border-border-strong",
  ok: "bg-foreground",
  failed: "hatch border border-[#6b6b6b]",
};

const seconds = (s: number) => (s < 60 ? `${Number(s.toFixed(1))} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);

function Timeline({ run }: { run: Run }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const total = Math.max(...run.bars.map((bar) => bar.to));
  const percent = (s: number) => `${(s / total) * 100}%`;
  return (
    <div className="grid grid-cols-[6.5rem_1fr] sm:grid-cols-[8rem_1fr]">
      <ol className="contents">
        {run.bars.map(({ name, from, to, kind }, i) => (
          <li key={name} className="contents" onPointerEnter={() => setHovered(i)} onPointerLeave={() => setHovered(null)}>
            <span className={cn("flex h-10 items-center text-[13px] transition-colors", hovered === i ? "text-foreground" : "text-muted-foreground")}>{name}</span>
            <span className="relative h-10 border-l">
              <span
                className={cn("bar absolute top-2.5 h-5 min-w-[5px] rounded-[5px]", BARS[kind])}
                style={{ left: percent(from), width: percent(to - from), animationDelay: `${i * 110}ms` }}
              />
              <span
                className={cn("absolute top-1/2 -translate-y-1/2 px-2.5 text-xs whitespace-nowrap text-subtle tabular-nums transition-opacity", hovered !== i && "sm:opacity-0", "max-sm:hidden")}
                style={from / total > 0.5 ? { right: percent(total - from) } : { left: percent(to) }}
              >
                {seconds(to - from)}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <span />
      <span className="flex justify-between border-t border-l pt-2 font-mono text-[10px] text-subtle">
        {[0, total / 2, total].map((s) => (
          <span key={s}>{seconds(s)}</span>
        ))}
      </span>
    </div>
  );
}

function Alert({ run }: { run: Run }) {
  if (!run.alert) {
    return (
      <p className="flex items-center gap-2.5 text-[13px] text-muted-foreground">
        <CheckCheck className="size-4" aria-hidden /> All good, so nobody was woken up.
      </p>
    );
  }
  const { to, at, text } = run.alert;
  return (
    <div className="appear rounded-xl border border-border-strong bg-raised p-4 shadow-[0_0_50px_-12px_rgb(255_255_255/0.25)]">
      <p className="flex items-center gap-2 text-[13px] font-medium">
        <span className="flex size-7 items-center justify-center rounded-lg bg-foreground text-background">
          <BellRing className="size-3.5" aria-hidden />
        </span>
        {to}
        <span className="ml-auto text-xs font-normal text-subtle">{at}</span>
      </p>
      <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">{text}</p>
    </div>
  );
}
