"use client";

import { LINKS } from "@/lib/links";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { Section, SectionHeader, textLink } from "./ui/layout";

/** docs/benchmarks.md, section 1: jobs that take 10 ms each. */
const SPEED = [
  { workers: 1, jobs: 70 },
  { workers: 2, jobs: 140 },
  { workers: 4, jobs: 280 },
  { workers: 8, jobs: 446 },
];
const FASTEST = SPEED[SPEED.length - 1].jobs;

const FACTS = [
  { value: "6", unit: "ms", text: "is how long a job usually waits before a worker starts it." },
  { value: "12", unit: "s", text: "is how long it usually takes to notice a dead worker and hand its job on." },
  { value: "5", unit: "ways", text: "to crash it are tested automatically on every change." },
];

export function Numbers() {
  const [chosen, setChosen] = useState(SPEED.length - 1);
  const { workers, jobs } = SPEED[chosen];

  return (
    <Section id="numbers">
      <SectionHeader title="Measured on a small laptop">
        One laptop with 8 GB of memory ran all of TaskFlow at once. Your numbers will differ, so{" "}
        <a href={LINKS.benchmarks} className={textLink}>
          see how it was measured
        </a>
        .
      </SectionHeader>

      <div className="enter grid overflow-hidden rounded-3xl border bg-[linear-gradient(180deg,#0d0d0d,#060606)] lg:grid-cols-[3fr_2fr]">
        <div className="p-6 sm:p-10">
          <p aria-live="polite">
            <span className="headline shine block text-[6.5rem] sm:text-[9.5rem]">{jobs}</span>
            <span className="mt-1 block text-[15px] text-muted-foreground">
              jobs finished per second by {workers} {workers === 1 ? "worker" : "workers"}, at 10 ms of work each
            </span>
          </p>
          <div role="group" aria-label="Number of workers" className="mt-10 grid gap-1">
            {SPEED.map((row, i) => (
              <button
                key={row.workers}
                type="button"
                aria-pressed={i === chosen}
                onClick={() => setChosen(i)}
                className="group -mx-3 flex items-center gap-4 rounded-xl px-3 py-2.5 text-left text-[13px] transition-colors hover:bg-muted/60"
              >
                <span className={cn("w-[4.5rem] shrink-0 transition-colors", i === chosen ? "text-foreground" : "text-subtle")}>
                  {row.workers} {row.workers === 1 ? "worker" : "workers"}
                </span>
                <span className="flex flex-1 items-center gap-3">
                  <span
                    className={cn("h-5 rounded-r-md transition-colors", i === chosen ? "bg-foreground" : "bg-[#3a3a3a] group-hover:bg-[#5c5c5c]")}
                    style={{ width: `${(row.jobs / FASTEST) * 85}%` }}
                  />
                  <span className={cn("tabular-nums", i === chosen ? "text-foreground" : "text-subtle")}>{row.jobs}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
        <ul className="grid divide-y border-t lg:border-t-0 lg:border-l">
          {FACTS.map(({ value, unit, text }) => (
            <li key={unit} className="flex flex-col justify-center p-6 sm:px-10 sm:py-8">
              <span className="font-display text-6xl leading-none tracking-[-0.045em]">
                {value}
                <span className="ml-2 text-3xl text-subtle">{unit}</span>
              </span>
              <span className="mt-3 max-w-sm text-[15px] leading-relaxed text-pretty text-muted-foreground">{text}</span>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
