"use client";

import { LINKS } from "@/lib/links";
import { canKillCoordinator, canKillWorker, canWipeRedis, killCoordinator, killWorker, lostJobs, wipeRedis, type Incident, type Sim } from "@/lib/sim";
import { useSim } from "@/lib/use-sim";
import { cn } from "@/lib/utils";
import { Check, Eraser, OctagonPause, Pause, Play, Power, Search, Zap, type LucideIcon } from "lucide-react";
import { useRef } from "react";
import { Section, SectionHeader, textLink } from "../ui/layout";
import { Stage } from "./stage";

const ATTACKS: { icon: LucideIcon; title: string; text: string; run: (s: Sim) => Sim; possible: (s: Sim) => boolean }[] = [
  { icon: Power, title: "Kill a worker", text: "In the middle of a job", run: (s) => killWorker(s), possible: canKillWorker },
  { icon: Eraser, title: "Wipe Redis", text: "The waiting line is gone", run: wipeRedis, possible: canWipeRedis },
  { icon: OctagonPause, title: "Stop the coordinator", text: "Nobody hands out jobs", run: killCoordinator, possible: canKillCoordinator },
];

export function BreakIt() {
  const ref = useRef<HTMLDivElement>(null);
  const { sim, playing, running, toggle, act } = useSim(ref, "crash");

  return (
    <Section id="break-it">
      <SectionHeader title="Go ahead, break it">
        This is TaskFlow, simulated in your browser with sample jobs. Take parts of it down and see who steps in.
      </SectionHeader>

      <div ref={ref} className="enter">
        <div className="grid gap-2.5 sm:grid-cols-3 sm:gap-3">
          {ATTACKS.map(({ icon: Icon, title, text, run, possible }) => (
            <button
              key={title}
              type="button"
              disabled={!possible(sim)}
              onClick={() => act(run)}
              className="key group flex items-center gap-4 rounded-2xl p-4 text-left transition-[border-color,opacity,transform] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 sm:p-5"
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-foreground text-background transition-transform group-hover:scale-105">
                <Icon className="size-5" strokeWidth={1.8} aria-hidden />
              </span>
              <span>
                <span className="block text-[15px] font-medium">{title}</span>
                <span className="mt-0.5 block text-[13px] text-subtle">{text}</span>
              </span>
            </button>
          ))}
        </div>

        <div className="relative mt-3 overflow-hidden rounded-2xl border bg-[radial-gradient(60%_80%_at_50%_0%,#141414,#050505)]">
          <Stage sim={sim} running={running} onKillWorker={(name) => act((s) => killWorker(s, name))} />
          <button
            type="button"
            onClick={toggle}
            aria-label={playing ? "Pause the demo" : "Play the demo"}
            className="absolute top-3 right-3 flex size-8 items-center justify-center rounded-lg text-subtle transition-colors hover:bg-muted hover:text-foreground"
          >
            {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
          </button>
          <div className="grid border-t bg-background/60 lg:grid-cols-[1fr_24rem]">
            <Log incidents={sim.incidents} />
            <Count sim={sim} />
          </div>
        </div>

        <p className="mt-5 text-sm leading-relaxed text-pretty text-subtle">
          Sped up so you can follow it: a real dead worker is noticed after 10 to 20 seconds. The same crashes run as{" "}
          <a href={LINKS.chaos} className={textLink}>
            automatic tests
          </a>{" "}
          against the real thing.
        </p>
      </div>
    </Section>
  );
}

const KINDS: Record<Incident["kind"], LucideIcon> = { hit: Zap, found: Search, ok: Check };
const LINES = 4;

/** What happened, newest first, with the seconds since the last thing that broke. */
function Log({ incidents }: { incidents: Incident[] }) {
  return (
    <div className="min-h-[21rem] p-5 sm:min-h-[14rem] sm:p-6">
      <h3 className="text-[13px] font-medium">What happened</h3>
      {incidents.length === 0 && <p className="mt-3 text-sm text-subtle">Nothing yet. Everything is running. Break something above.</p>}
      <div role="log">
        <ol className="mt-3 grid gap-2.5">
          {incidents.slice(0, LINES).map((incident, i) => {
            const Icon = KINDS[incident.kind];
            const hit = incidents.slice(i).find((other) => other.kind === "hit");
            return (
              <li key={incident.id} className={cn("appear flex items-start gap-3 text-sm leading-6", i > 0 && "text-muted-foreground")}>
                <span className="w-12 shrink-0 text-right font-mono text-xs leading-6 text-subtle">{hit && `${((incident.at - hit.at) / 1000).toFixed(1)} s`}</span>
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
      <div className="px-6 pt-6 pb-3">
        <dt className="text-[13px] text-subtle">Accepted</dt>
        <dd className={cn(number, "mt-1.5 text-[34px]")}>{sim.accepted}</dd>
      </div>
      <div className="row-span-2 flex flex-col justify-between bg-foreground p-6 text-background">
        <dt className="text-[13px] font-medium">Jobs lost</dt>
        <dd className={cn(number, "text-[7rem] tracking-[-0.06em]")}>{lostJobs(sim)}</dd>
      </div>
      <div className="px-6 pt-3 pb-6">
        <dt className="text-[13px] text-subtle">Finished</dt>
        <dd className={cn(number, "mt-1.5 text-[34px]")}>{sim.finished}</dd>
      </div>
    </dl>
  );
}
