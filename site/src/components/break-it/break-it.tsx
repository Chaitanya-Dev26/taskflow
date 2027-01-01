"use client";

import { lostJobs, type Incident, type Sim } from "@/lib/sim";
import { useSim } from "@/lib/use-sim";
import { cn } from "@/lib/utils";
import { Check, Pause, Play, Search, Zap, type LucideIcon } from "lucide-react";
import { useRef } from "react";
import { Section } from "../ui/layout";
import { Toggle } from "./power-switch";
import { Stage } from "./stage";

export function BreakIt() {
  const ref = useRef<HTMLDivElement>(null);
  const { sim, playing, running, toggle, act } = useSim(ref, "crash");

  return (
    <Section id="break-it" title="Go ahead, break it." text="Switch off anything you see. Not one job gets lost.">
      <div ref={ref} className="overflow-hidden border-t bg-[radial-gradient(60%_80%_at_50%_0%,#141414,#000)]">
        <Stage sim={sim} running={running} act={act} />
        <div className="grid border-t bg-background lg:grid-cols-[1fr_26rem]">
          <Log incidents={sim.incidents} playing={playing} toggle={toggle} />
          <Count sim={sim} />
        </div>
      </div>
    </Section>
  );
}

const KINDS: Record<Incident["kind"], LucideIcon> = { hit: Zap, found: Search, ok: Check };
const LINES = 4;

/** What happened, newest first. */
function Log({ incidents, playing, toggle }: { incidents: Incident[]; playing: boolean; toggle: () => void }) {
  return (
    <div className="min-h-[21rem] p-5 sm:min-h-[14rem] sm:px-10 sm:py-7">
      <div className="flex items-center justify-between">
        <h3 className="text-[13px] font-medium">What happened</h3>
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? "Pause the demo" : "Play the demo"}
          className="-m-2 flex size-8 items-center justify-center rounded-lg text-subtle transition-colors hover:bg-muted hover:text-foreground"
        >
          {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
        </button>
      </div>
      {incidents.length === 0 && (
        <p className="mt-3.5 text-sm leading-6 text-muted-foreground">
          Everything is running. Flip any{" "}
          <span role="img" aria-label="switch" className="mx-0.5 inline-block align-[-2px]">
            <Toggle on />
          </span>{" "}
          to take that part down.
        </p>
      )}
      <div role="log">
        <ol className="mt-3.5 grid gap-2.5">
          {incidents.slice(0, LINES).map((incident, i) => {
            const Icon = KINDS[incident.kind];
            return (
              <li key={incident.id} className={cn("appear flex items-start gap-3 text-sm leading-6", i > 0 && "text-muted-foreground")}>
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full border",
                    incident.kind === "ok" ? "border-foreground bg-foreground text-background" : "border-border-strong text-foreground",
                  )}
                >
                  <Icon className="size-3.5" aria-hidden />
                </span>
                {incident.text}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

/** Accepted minus finished is what is still on its way. Lost has to stay at zero. */
function Count({ sim }: { sim: Sim }) {
  const number = "font-display leading-none font-medium tracking-[-0.04em]";
  return (
    <dl className="grid grid-cols-2 border-t lg:border-t-0 lg:border-l">
      <div className="px-6 pt-7 pb-3">
        <dt className="text-[13px] text-subtle">Accepted</dt>
        <dd className={cn(number, "mt-1.5 text-[34px]")}>{sim.accepted}</dd>
      </div>
      <div className="row-span-2 flex flex-col justify-between bg-foreground p-6 text-background">
        <dt className="text-[13px] font-medium">Jobs lost</dt>
        <dd className={cn(number, "text-[7rem] tracking-[-0.06em]")}>{lostJobs(sim)}</dd>
      </div>
      <div className="px-6 pt-3 pb-7">
        <dt className="text-[13px] text-subtle">Finished</dt>
        <dd className={cn(number, "mt-1.5 text-[34px]")}>{sim.finished}</dd>
      </div>
    </dl>
  );
}
