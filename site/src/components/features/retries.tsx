"use client";

import { longestWait } from "@/lib/rules";
import { Dices, Minus, Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "../ui/button";
import { controlLabel, FeatureCard } from "./card";

const MIN = 2;
const MAX = 10;
// The first example has to be the same on the server and in the browser. After that, they are random.
const FIRST_ROLL = [0.72, 0.55, 0.9, 0.38, 0.66, 0.47, 0.81, 0.59, 0.74];

function duration(ms: number): string {
  if (ms < 10_000 && ms % 1000) return `${(ms / 1000).toFixed(1)} s`;
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} s`;
  return seconds % 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds / 60} min`;
}

export function RetriesCard({ className }: { className?: string }) {
  const [attempts, setAttempts] = useState(6);
  const [roll, setRoll] = useState(FIRST_ROLL);

  const waits = roll.slice(0, attempts - 1).map((r, i) => ({ longest: longestWait(i + 1), actual: r * longestWait(i + 1) }));
  const total = waits.reduce((sum, w) => sum + w.actual, 0);

  return (
    <FeatureCard
      id="retries"
      title="Retries that back off"
      text="A failed job waits before it tries again, and the limit doubles each time. The wait is random, so jobs don't all come back at once."
      className={className}
    >
      <div role="img" aria-label={`${attempts - 1} waits, up to ${duration(waits.at(-1)!.longest)} for the last one`} className="flex h-56 items-end gap-1.5 sm:gap-2.5 lg:flex-1">
        {waits.map(({ longest, actual }, i) => (
          <div key={i} className="appear flex h-full min-w-0 flex-1 flex-col justify-end text-center">
            <span className="truncate pb-2 text-xs text-muted-foreground tabular-nums">{duration(actual)}</span>
            <span
              className="flex flex-col justify-end overflow-hidden rounded-lg border border-border-strong bg-background transition-[height] duration-500"
              style={{ height: `${22 + (56 * (i + 1)) / waits.length}%` }}
            >
              <span className="bg-linear-to-t from-[#8f8f8f] to-white transition-[height] duration-500" style={{ height: `${(actual / longest) * 100}%` }} />
            </span>
            <span className="truncate pt-2 text-[11px] text-subtle tabular-nums">max {duration(longest)}</span>
          </div>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-t pt-5">
        <div className="flex items-center gap-3">
          <span className={controlLabel}>Attempts</span>
          <Stepper value={attempts} onChange={setAttempts} />
        </div>
        <p className="order-last w-full text-[13px] text-subtle sm:order-none sm:w-auto">
          Gives up after <span className="text-foreground tabular-nums">{duration(total)}</span> of waiting
        </p>
        <Button size="sm" onClick={() => setRoll(FIRST_ROLL.map(() => 0.08 + Math.random() * 0.92))}>
          <Dices /> Roll again
        </Button>
      </div>
    </FeatureCard>
  );
}

function Stepper({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const look = "flex size-9 items-center justify-center text-muted-foreground transition-colors hover:text-foreground disabled:opacity-30";
  return (
    <div className="flex items-center rounded-lg border border-border-strong bg-background">
      <button type="button" aria-label="Fewer attempts" disabled={value === MIN} onClick={() => onChange(value - 1)} className={look}>
        <Minus className="size-3.5" />
      </button>
      <output className="w-6 text-center text-sm tabular-nums">{value}</output>
      <button type="button" aria-label="More attempts" disabled={value === MAX} onClick={() => onChange(value + 1)} className={look}>
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}
