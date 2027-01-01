"use client";

import { cn } from "@/lib/utils";
import { Check, RotateCcw, X } from "lucide-react";
import { useEffect, useState } from "react";

const ROWS = ["INV-1041", "INV-1042", "INV-1047", "INV-1053", "INV-1060"];
const FAILED = 42;
/** Ticks the finished list stays on screen before the demo starts over. */
const HOLD = 14;
const MS = 200;

/** Press the button and every failed job runs again. */
export function Replay() {
  // Zero until the button is pressed, then one more with every tick.
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!tick) return;
    const timer = setTimeout(() => setTick(tick > ROWS.length + HOLD ? 0 : tick + 1), MS);
    return () => clearTimeout(timer);
  }, [tick]);

  const left = Math.max(0, FAILED - Math.round((tick * FAILED) / (ROWS.length + 1)));
  return (
    <div className="h-full [mask-image:linear-gradient(black_80%,transparent)] pt-9 pl-5 sm:pl-10">
      <div className="h-full rounded-tl-xl border-t border-l bg-card">
        <div className="flex h-[3.25rem] items-center justify-between border-b pr-5 pl-4 text-[13px]">
          <span role="status">
            Failed <span className="ml-1 text-subtle tabular-nums">{left}</span>
          </span>
          <button
            type="button"
            disabled={tick > 0}
            onClick={() => setTick(1)}
            className="relative flex h-8 items-center gap-2 rounded-lg bg-foreground px-3 text-xs font-medium text-background transition-[opacity,scale] active:scale-95 disabled:opacity-40"
          >
            {tick === 0 && <span aria-hidden className="ripple pointer-events-none absolute inset-0 rounded-lg border border-foreground [--grow:1.24_1.9]" />}
            <RotateCcw className={cn("size-3.5", tick > 0 && left > 0 && "motion-safe:animate-spin [animation-direction:reverse]")} aria-hidden />
            Replay all {FAILED}
          </button>
        </div>
        <ul>
          {ROWS.map((id, i) => {
            const done = tick > i + 1;
            const Icon = done ? Check : X;
            return (
              <li key={id} className="flex h-[3.1rem] items-center gap-3 border-b pr-5 pl-4 font-mono text-xs">
                <span className={cn("flex size-5 items-center justify-center rounded-full border transition-colors duration-300", done ? "border-foreground bg-foreground text-background" : "border-border-strong text-muted-foreground")}>
                  <Icon className="size-3" aria-hidden />
                </span>
                send_invoice
                <span className="text-subtle">{id}</span>
                <span className="ml-auto font-sans text-subtle">{done ? "Sent" : "Failed"}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
