"use client";

import { useLoop } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { useRef, useState } from "react";

/** Workers in every hour of a day. */
const DAY = [4, 3, 2, 2, 2, 3, 6, 11, 18, 25, 29, 31, 27, 25, 28, 32, 37, 42, 40, 33, 23, 14, 8, 5];
const MOST = Math.max(...DAY);

/** A day of traffic. Point at an hour to see how many workers it needed. */
export function Scaling() {
  const ref = useRef<HTMLDivElement>(null);
  const now = useLoop(ref, DAY.length, 620, DAY.indexOf(MOST));
  const [hovered, setHovered] = useState<number | null>(null);
  const hour = hovered ?? now;

  return (
    <div ref={ref} aria-hidden className="flex h-full flex-col px-5 pt-10 sm:px-10">
      <div className="flex items-end justify-between">
        <span className="font-display text-[52px] leading-none tracking-[-0.05em] tabular-nums">{DAY[hour]}</span>
        <span className="pb-1 text-right text-xs leading-relaxed text-subtle">
          workers
          <span className="block font-mono">{String(hour).padStart(2, "0")}:00</span>
        </span>
      </div>
      <div className="mt-6 flex min-h-0 flex-1 items-end" onPointerLeave={() => setHovered(null)}>
        {DAY.map((workers, i) => (
          <span key={i} onPointerEnter={() => setHovered(i)} className="flex h-full flex-1 items-end px-[2px]">
            <span
              className={cn("w-full rounded-t-[3px] transition-colors duration-500", i === hour ? "bg-foreground duration-100" : "bg-[#333]")}
              style={{ height: `${(workers / MOST) * 100}%` }}
            />
          </span>
        ))}
      </div>
      <div className="flex justify-between border-t py-2.5 font-mono text-[10px] text-subtle">
        {["00:00", "06:00", "12:00", "18:00", "24:00"].map((time) => (
          <span key={time}>{time}</span>
        ))}
      </div>
    </div>
  );
}
