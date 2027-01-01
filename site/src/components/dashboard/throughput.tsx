import { BUCKETS, TIMING, type Bucket } from "@/lib/sim";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { Panel } from "./parts";

const TICKS = [20, 10, 0];
const MAX = TICKS[0];

const when = (bars: number) => {
  const seconds = (bars * TIMING.bucket) / 1000;
  if (!seconds) return "right now";
  return seconds < 60 ? `${seconds} s ago` : `${Math.floor(seconds / 60)} min ${seconds % 60 ? `${seconds % 60} s ` : ""}ago`;
};

/** Finished attempts, one bar for every ten seconds. The last bar is still growing. */
export function Throughput({ history, className }: { history: Bucket[]; className?: string }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const total = history.reduce((sum, b) => sum + b.succeeded, 0);

  return (
    <Panel
      title="Throughput"
      className={className}
      note={
        <span className="flex gap-4 text-xs text-subtle">
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-[2px] bg-foreground" /> Succeeded
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-[2px] bg-[#5c5c5c]" /> Failed
          </span>
        </span>
      }
    >
      <div className="flex gap-2.5 px-4 pt-3 pb-3.5" role="img" aria-label={`${total} jobs finished in the last 10 minutes, about ${Math.round(total / BUCKETS)} every 10 seconds`}>
        <div className="flex h-28 flex-col justify-between sm:h-(--chart) text-right text-[10px] leading-none text-subtle tabular-nums">
          {TICKS.map((tick) => (
            <span key={tick}>{tick}</span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-28 sm:h-(--chart)" onPointerLeave={() => setHovered(null)}>
            {TICKS.map((tick) => (
              <span key={tick} className="absolute inset-x-0 border-t" style={{ bottom: `${(tick / MAX) * 100}%` }} />
            ))}
            <div className="absolute inset-0 flex items-end">
              {history.map((bar, i) => (
                <div
                  key={i}
                  onPointerEnter={() => setHovered(i)}
                  className={cn("flex h-full min-w-0 flex-1 flex-col justify-end gap-0.5 px-px transition-opacity", hovered !== null && hovered !== i && "opacity-45")}
                >
                  {bar.failed > 0 && <span className="rounded-t-[2px] bg-[#5c5c5c]" style={{ height: `${(bar.failed / MAX) * 100}%` }} />}
                  <span
                    className={cn("bg-foreground", !bar.failed && "rounded-t-[2px]")}
                    style={{ height: `${Math.min(1 - bar.failed / MAX, bar.succeeded / MAX) * 100}%` }}
                  />
                </div>
              ))}
            </div>
            {hovered !== null && (
              <div
                className="pointer-events-none absolute -top-2 z-10 w-max rounded-lg border border-border-strong bg-raised px-3 py-2 text-xs shadow-xl shadow-black"
                style={hovered < BUCKETS / 2 ? { left: `calc(${((hovered + 1) / BUCKETS) * 100}% + 8px)` } : { right: `calc(${(1 - hovered / BUCKETS) * 100}% + 8px)` }}
              >
                <span className="block font-medium">{history[hovered].succeeded} succeeded</span>
                <span className="block text-muted-foreground">{history[hovered].failed} failed</span>
                <span className="mt-1 block text-subtle">{when(BUCKETS - 1 - hovered)}</span>
              </div>
            )}
          </div>
          <div className="mt-2 flex justify-between text-[10px] leading-none text-subtle">
            <span>10 min ago</span>
            <span>5 min ago</span>
            <span>now</span>
          </div>
        </div>
      </div>
    </Panel>
  );
}
