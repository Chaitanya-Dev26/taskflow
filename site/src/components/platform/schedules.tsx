"use client";

import { useLoop } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { Check } from "lucide-react";
import { useRef } from "react";

/** Nine in the morning in each city, in hours after midnight UTC (winter time). */
const CITIES = [
  { city: "Mumbai", hour: 3.5 },
  { city: "Berlin", hour: 8 },
  { city: "New York", hour: 14 },
  { city: "Los Angeles", hour: 17 },
];
const STEPS = 54;
const MS = 260;
const at = (hour: number) => `${(hour / 24) * 100}%`;

/** One day passes, and the same report goes out at nine in every city. */
export function Schedules() {
  const ref = useRef<HTMLDivElement>(null);
  const step = useLoop(ref, STEPS, MS);
  const hour = Math.min(24, step / 2);

  return (
    <div ref={ref} aria-hidden className="flex h-full flex-col justify-center px-5 sm:px-10">
      <div className="flex justify-between font-mono text-xs">
        <span>daily_report</span>
        <span className="text-subtle">every day at 09:00</span>
      </div>
      <div className="relative mt-5 ml-[6.25rem]">
        <ul>
          {CITIES.map(({ city, hour: due }) => {
            const sent = hour >= due;
            return (
              <li key={city} className="relative flex h-11 items-center justify-end border-t text-[13px] before:absolute before:-top-px before:right-full before:w-[6.25rem] before:border-t">
                <span className={cn("absolute right-full w-[6.25rem] transition-colors duration-300", sent ? "text-foreground" : "text-subtle")}>{city}</span>
                <span className={cn("flex items-center gap-1.5 text-xs transition-opacity duration-300", sent ? "text-muted-foreground" : "opacity-0")}>
                  <Check className="size-3.5 text-foreground" /> Sent
                </span>
                <span
                  className={cn(
                    "absolute bottom-0 h-full w-[3px] -translate-x-1/2 transition-[background-color,box-shadow] duration-300",
                    sent ? "bg-foreground shadow-[0_0_18px_2px_rgb(255_255_255/0.45)]" : "bg-[#444]",
                  )}
                  style={{ left: at(due) }}
                />
              </li>
            );
          })}
        </ul>
        {/* Now. It jumps back to midnight without gliding. */}
        <span
          className="absolute inset-y-0 w-px bg-linear-to-b from-transparent via-white/70 to-white/70 ease-linear"
          style={{ left: at(hour), transition: step ? `left ${MS}ms linear` : "none" }}
        />
        <div className="flex h-7 items-end justify-between border-t">
          {Array.from({ length: 25 }, (_, i) => (
            <span key={i} className={cn("w-px self-start bg-border-strong", i % 6 ? "h-1.5" : "h-2.5")} />
          ))}
        </div>
        <div className="flex justify-between font-mono text-[10px] text-subtle">
          {["00", "06", "12", "18", "24"].map((h) => (
            <span key={h}>{h}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
