"use client";

import { useLoop } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { useRef } from "react";

const SLOTS = 4;
/** How many jobs each customer has running, step by step. The first one always wants more than its share. */
const CUSTOMERS = [
  { name: "Brontide", running: [4], waiting: 1284 },
  { name: "Ostrevia", running: [2, 3, 1, 2, 3, 2, 1, 1], waiting: 0 },
  { name: "Tavorell", running: [1, 1, 2, 3, 2, 1, 0, 2], waiting: 0 },
  { name: "Vondrel", running: [3, 2, 2, 1, 1, 3, 2, 1], waiting: 0 },
];
const STEPS = 64;

/** Everyone gets the same number of places, so a flood of jobs from one customer stays their own. */
export function Limits() {
  const ref = useRef<HTMLDivElement>(null);
  const step = useLoop(ref, STEPS, 700, 0);
  return (
    <div ref={ref} aria-hidden className="flex h-full flex-col justify-center px-5 sm:px-10">
      <div className="flex justify-between pb-4 text-xs text-subtle">
        <span>Customer</span>
        <span>Running now, {SLOTS} at most</span>
      </div>
      <ul>
        {CUSTOMERS.map(({ name, running, waiting }, i) => {
          const busy = running[step % running.length];
          return (
            <li key={name} className="flex h-[3.4rem] items-center gap-3 border-t text-[13px]">
              <span>{name}</span>
              <span className={cn("text-xs tabular-nums", i === 0 ? "text-muted-foreground" : "text-subtle")}>
                {waiting ? `${(waiting - step * 3).toLocaleString("en")} waiting` : "no wait"}
              </span>
              <span className="ml-auto flex gap-1.5">
                {Array.from({ length: SLOTS }, (_, slot) => (
                  <span
                    key={slot}
                    className={cn("size-[22px] rounded-[6px] border transition-colors duration-500", slot < busy ? "border-foreground bg-foreground" : "border-dashed border-border-strong")}
                  />
                ))}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
