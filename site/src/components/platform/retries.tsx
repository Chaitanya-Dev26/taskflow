"use client";

import { useLoop } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { Check, Loader, X } from "lucide-react";
import { Fragment, useRef } from "react";

/** In steps of the loop: when each try starts and ends, and when the next one may start. */
const TRIES = [
  { start: 0, end: 1, ok: false, note: "503 from the bank", time: "09:14:02", next: 2, wait: "waits 2 s" },
  { start: 2, end: 3, ok: false, note: "503 from the bank", time: "09:14:04", next: 5, wait: "waits 5 s" },
  { start: 5, end: 6, ok: true, note: "Paid", time: "09:14:09" },
];
const STEPS = 10;
const MS = 850;

export function Retries() {
  const ref = useRef<HTMLDivElement>(null);
  const step = useLoop(ref, STEPS, MS);
  const paid = step >= TRIES[2].end;

  return (
    <div ref={ref} aria-hidden className="h-full [mask-image:linear-gradient(black_80%,transparent)] pt-9 pl-5 sm:pl-10">
      <div className="h-full rounded-tl-xl border-t border-l bg-card">
        <div className="flex h-11 items-center justify-between border-b pr-5 pl-4 font-mono text-xs">
          <span>
            charge_card <span className="text-subtle">order 1042</span>
          </span>
          <span className={cn("rounded-full px-2 py-1 font-sans text-[11px] font-medium transition-colors", paid ? "bg-foreground text-background" : "bg-muted text-muted-foreground")}>
            {paid ? "Paid" : "Retrying"}
          </span>
        </div>
        <ol className="px-4 pt-5">
          {TRIES.map(({ start, end, ok, note, time, next, wait }, i) => {
            const started = step >= start;
            const ended = step >= end;
            const Icon = !ended ? Loader : ok ? Check : X;
            return (
              <Fragment key={start}>
                <li className={cn("flex items-center gap-3 text-[13px] transition-opacity duration-300", !started && "opacity-25")}>
                  <span className={cn("flex size-6 items-center justify-center rounded-full border", ended && ok ? "border-foreground bg-foreground text-background" : "border-border-strong bg-background")}>
                    <Icon className={cn("size-3.5", started && !ended && "motion-safe:animate-spin")} />
                  </span>
                  <span>Try {i + 1}</span>
                  <span className={cn("text-subtle transition-opacity", !ended && "opacity-0")}>{note}</span>
                  <span className="ml-auto pr-1 font-mono text-[11px] text-subtle">{started && time}</span>
                </li>
                {next !== undefined && (
                  <li className={cn("my-1.5 ml-3 flex h-8 items-center gap-3 border-l pl-6 transition-opacity duration-300", !ended && "opacity-25")}>
                    <span className="h-[3px] w-24 overflow-hidden rounded-full bg-muted">
                      <span
                        className="block h-full origin-left rounded-full bg-[#8a8a8a] ease-linear"
                        style={{ transform: `scaleX(${ended ? 1 : 0})`, transitionProperty: "transform", transitionDuration: ended ? `${(next - end) * MS}ms` : "0ms" }}
                      />
                    </span>
                    <span className="text-xs text-subtle">{wait}</span>
                  </li>
                )}
              </Fragment>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
