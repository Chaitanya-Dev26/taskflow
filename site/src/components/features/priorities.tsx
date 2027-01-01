"use client";

import { pickQueue, QUEUES, WEIGHTS, type Queue } from "@/lib/rules";
import { cn } from "@/lib/utils";
import { Shuffle } from "lucide-react";
import { useState } from "react";
import { Button } from "../ui/button";
import { FeatureCard } from "./card";

const NEXT = 20;
const FIRST_DRAW = [0.12, 0.66, 0.41, 0.05, 0.97, 0.3, 0.74, 0.22, 0.58, 0.83, 0.01, 0.49, 0.69, 0.35, 0.92, 0.17, 0.62, 0.54, 0.08, 0.45];

const looks: Record<Queue, string> = {
  high: "border-foreground bg-foreground text-background",
  default: "border-[#5c5c5c] bg-[#4a4a4a] text-foreground",
  low: "border-border-strong bg-background text-muted-foreground",
};

export function PrioritiesCard({ className }: { className?: string }) {
  const [filled, setFilled] = useState<Record<Queue, boolean>>({ high: true, default: true, low: true });
  const [draw, setDraw] = useState(FIRST_DRAW);

  const waiting = QUEUES.filter((queue) => filled[queue]);
  const total = waiting.reduce((sum, queue) => sum + WEIGHTS[queue], 0);

  return (
    <FeatureCard
      id="priorities"
      title="Urgent jobs go first"
      text="Most free workers take a job from the high queue. The others still get their turn, so nothing waits forever."
      className={className}
    >
      <div className="grid gap-2.5">
        {QUEUES.map((queue) => {
          const share = filled[queue] ? WEIGHTS[queue] / total : 0;
          return (
            <label
              key={queue}
              className="flex cursor-pointer items-center gap-4 rounded-xl border bg-background px-4 py-3 transition-colors hover:border-border-strong has-focus-visible:outline-2 has-focus-visible:outline-foreground"
            >
              <span className="w-14 text-sm">{queue}</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                <span className="block h-full rounded-full bg-foreground transition-[width] duration-500" style={{ width: `${share * 100}%` }} />
              </span>
              <span className="w-9 text-right text-[13px] text-muted-foreground tabular-nums">{Math.round(share * 100)}%</span>
              <input
                type="checkbox"
                role="switch"
                className="peer sr-only"
                checked={filled[queue]}
                // One queue always has jobs, or there would be nothing to choose from.
                disabled={filled[queue] && waiting.length === 1}
                onChange={(e) => setFilled({ ...filled, [queue]: e.target.checked })}
              />
              <span aria-hidden className="h-5 w-9 rounded-full bg-muted p-0.5 transition-colors peer-checked:bg-foreground peer-disabled:opacity-40 peer-checked:[&>span]:translate-x-4 peer-checked:[&>span]:bg-background">
                <span className="block size-4 rounded-full bg-subtle transition-[translate,background-color]" />
              </span>
            </label>
          );
        })}
      </div>
      <p className="mt-2.5 text-[13px] text-subtle">Switch a queue off when it has no jobs.</p>

      <div className="mt-auto pt-7">
        <div className="mb-3 flex items-center justify-between gap-4">
          <span className="text-[13px] text-subtle">The next {NEXT} jobs could be</span>
          <Button size="sm" onClick={() => setDraw(Array.from({ length: NEXT }, Math.random))}>
            <Shuffle /> Shuffle
          </Button>
        </div>
        <ol className="grid grid-cols-10 gap-1.5">
          {draw.map((r, i) => {
            const queue = pickQueue(waiting, r);
            return (
              <li key={i} title={queue} className={cn("flex h-8 items-center justify-center rounded-md border font-mono text-[11px] font-medium uppercase transition-colors duration-300", looks[queue])}>
                <span aria-hidden>{queue[0]}</span>
                <span className="sr-only">{queue}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </FeatureCard>
  );
}
