"use client";

import { useInView, useReducedMotion } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { ArrowUp, Bot, CalendarClock, Check, Loader, OctagonX, Sparkles, Wrench, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BrandIcon, LogoMark } from "../ui/icons";
import { GlowIcon, Section, SectionHeader } from "../ui/layout";
import { scenes, type Row, type RowState, type Scene } from "./scenes";

const TICK = 50;
const TYPING = 38;
/** Milliseconds after the prompt is sent. */
const CALL = 500;
const CHANGE = 1300;
const SETTLED = 2500;
const NEXT_SCENE = 8000;

const SCENES = scenes(Date.now());

/** `elapsed` counts from the first typed letter. */
type Play = { active: number; elapsed: number; picked: boolean };

/** Milliseconds since the prompt was sent. Below zero, it's still being typed. */
const sinceSent = ({ active, elapsed }: Play) => elapsed - SCENES[active].prompt.length * TYPING - 400;

/** The scenes follow each other until the visitor picks one. */
function tick(play: Play): Play {
  if (sinceSent(play) < NEXT_SCENE) return { ...play, elapsed: play.elapsed + TICK };
  return play.picked ? play : { ...play, active: (play.active + 1) % SCENES.length, elapsed: 0 };
}

export function Mcp() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const reducedMotion = useReducedMotion();
  const [play, setPlay] = useState<Play>({ active: 0, elapsed: 0, picked: false });

  useEffect(() => {
    if (!inView || reducedMotion) return;
    const timer = setInterval(() => setPlay(tick), TICK);
    return () => clearInterval(timer);
  }, [inView, reducedMotion]);

  const { active } = play;
  const scene = SCENES[active];
  const time = reducedMotion ? Infinity : sinceSent(play);

  return (
    <Section id="mcp" className="relative overflow-x-clip">
      <SectionHeader centered icon={<GlowIcon icon={Bot} />} note="Coming soon" title="Run your jobs by asking">
        The TaskFlow MCP server will connect agents such as Claude and Cursor to your jobs: see what failed, replay it, plan what comes next.
      </SectionHeader>

      <div ref={ref} className="enter">
        <div role="group" aria-label="Try a prompt" className="mx-auto mb-5 flex max-w-[64rem] flex-wrap justify-center gap-2">
          {SCENES.map(({ prompt }, i) => (
            <button
              key={prompt}
              type="button"
              aria-pressed={i === active}
              onClick={() => setPlay({ active: i, elapsed: 0, picked: true })}
              className={cn("key h-10 rounded-full px-4 text-[13px] transition-colors", i === active ? "key-on" : "text-muted-foreground hover:text-foreground")}
            >
              {prompt}
            </button>
          ))}
        </div>

        <div className="relative mx-auto grid max-w-[68rem] gap-3 rounded-3xl border bg-[radial-gradient(70%_90%_at_50%_0%,#171717,#050505)] p-3 sm:p-5 md:grid-cols-2 md:gap-14">
          <Chat key={active} scene={scene} time={time} letters={Math.floor(play.elapsed / TYPING)} />
          <Link busy={time >= CALL && time < SETTLED} />
          <TaskFlowWindow scene={scene} time={time} />
        </div>
      </div>
    </Section>
  );
}

const windowLook = "flex h-[26rem] min-w-0 flex-col overflow-hidden rounded-2xl border bg-background";

function Chat({ scene, time, letters }: { scene: Scene; time: number; letters: number }) {
  return (
    <div className={windowLook}>
      <div className="flex h-12 shrink-0 items-center gap-2.5 border-b px-4 text-[13px]">
        <Sparkles className="size-4" strokeWidth={1.7} aria-hidden /> Your AI agent
        <span className="ml-auto flex gap-2.5 text-subtle">
          <BrandIcon name="claude" className="size-3.5" />
          <BrandIcon name="cursor" className="size-3.5" />
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-4 p-4 text-sm leading-relaxed">
        {time >= 0 && <p className="appear ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-muted px-4 py-2.5">{scene.prompt}</p>}
        {time >= CALL && (
          <div className="appear rounded-xl border bg-card p-3 font-mono text-xs">
            <span className="flex items-center gap-2">
              <Wrench className="size-3.5 text-subtle" aria-hidden /> {scene.tool}
              {time < SETTLED ? <Loader className="ml-auto size-3.5 text-subtle motion-safe:animate-spin" aria-label="running" /> : <Check className="ml-auto size-3.5" aria-label="done" />}
            </span>
            <span className="mt-2 block break-words text-subtle">{scene.input}</span>
          </div>
        )}
        {time >= SETTLED && <p className="appear px-1 text-pretty text-muted-foreground">{scene.answer}</p>}
      </div>
      <div aria-hidden className="m-3 flex h-11 items-center justify-between rounded-xl border bg-card pr-1.5 pl-4 text-sm">
        <span>
          {time < 0 && scene.prompt.slice(0, letters)}
          <span className="ml-px inline-block h-4 w-px translate-y-0.5 bg-foreground motion-safe:animate-pulse" />
        </span>
        <span className={cn("flex size-8 items-center justify-center rounded-lg transition-colors", time < 0 ? "bg-foreground text-background" : "bg-muted text-subtle")}>
          <ArrowUp className="size-4" />
        </span>
      </div>
    </div>
  );
}

/** The MCP connection between the two windows. */
function Link({ busy }: { busy: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "z-10 mx-auto flex size-12 items-center justify-center rounded-2xl transition-shadow duration-500 max-md:-my-6 md:absolute md:inset-0 md:m-auto",
        busy ? "key-on" : "key",
      )}
    >
      <span className="absolute right-full hidden h-px w-3 bg-border-strong md:block" />
      <BrandIcon name="modelcontextprotocol" className="size-5" />
      <span className="absolute left-full hidden h-px w-3 bg-border-strong md:block" />
    </span>
  );
}

const STATES: Record<RowState, { icon: LucideIcon; label: string }> = {
  dead: { icon: OctagonX, label: "Dead" },
  running: { icon: Loader, label: "Running" },
  succeeded: { icon: Check, label: "Succeeded" },
  active: { icon: CalendarClock, label: "Active" },
};

/** Before the agent's call, while it runs, and after it. */
function rowsAt({ view }: Scene, time: number): Row[] {
  if (time < CHANGE) return view.before;
  if (time >= SETTLED) return view.after;
  return view.after.map((row) => (row.state === "succeeded" ? { ...row, state: "running" } : row));
}

function TaskFlowWindow({ scene, time }: { scene: Scene; time: number }) {
  const rows = rowsAt(scene, time);
  return (
    <div className={windowLook}>
      <div className="flex h-12 shrink-0 items-center gap-2.5 border-b px-4 text-[13px]">
        <LogoMark className="size-4" /> TaskFlow
        <span className="text-subtle">/ {scene.view.title}</span>
      </div>
      <ul className="grid grid-cols-1 gap-2 p-3">
        {rows.map((row) => {
          const { icon: Icon, label } = STATES[row.state];
          const isNew = !scene.view.before.some((b) => b.name === row.name && b.detail.startsWith(row.detail));
          return (
            <li key={row.name + row.detail.slice(0, 8)} className={cn("flex h-16 items-center gap-3.5 rounded-xl border px-4 transition-colors duration-500", isNew && "appear", row.state === "succeeded" ? "border-[#6b6b6b] bg-raised" : "bg-card")}>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-mono text-[13px]">{row.name}</span>
                <span className="mt-0.5 block truncate text-xs text-subtle">{row.detail}</span>
              </span>
              <span className={cn("flex items-center gap-1.5 text-xs", row.state === "dead" ? "text-muted-foreground" : "text-foreground")}>
                <Icon className={cn("size-3.5", row.state === "running" && "motion-safe:animate-spin")} aria-hidden /> {label}
              </span>
            </li>
          );
        })}
      </ul>
      {!rows.length && <p className="m-auto pb-16 text-[13px] text-subtle">Waiting for your agent</p>}
    </div>
  );
}
