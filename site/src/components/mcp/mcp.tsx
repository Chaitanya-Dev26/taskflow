"use client";

import { useInView, useReducedMotion } from "@/lib/hooks";
import { useEffect, useRef, useState } from "react";
import { ButtonLink } from "../ui/button";
import { CopyButton } from "../ui/copy-button";
import { BrandIcon } from "../ui/icons";
import { Section } from "../ui/layout";
import { ClaudeCode } from "./claude-code";
import { Connection } from "./connection";
import { momentOf, send, START, tick, TICK, typedAt } from "./play";
import { TaskFlowWindow } from "./taskflow-window";

const COMMAND = "claude mcp add --transport http taskflow $TASKFLOW_URL/mcp";

/** Ask Claude something, and watch what it does in TaskFlow. */
export function Mcp() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const reducedMotion = useReducedMotion();
  const [play, setPlay] = useState(START);

  useEffect(() => {
    if (!inView || reducedMotion) return;
    const timer = setInterval(() => setPlay(tick), TICK);
    return () => clearInterval(timer);
  }, [inView, reducedMotion]);

  // Without motion, every scene is shown as it ends.
  const now = reducedMotion ? { scene: play.scene, time: Infinity } : momentOf(play);

  return (
    <Section
      id="mcp"
      title="Run your jobs by asking."
      text="Your agent finds what failed and runs it again."
      action={<ButtonLink href="/docs#mcp">Connect your agent</ButtonLink>}
    >
      <div className="border-t px-3 py-10 sm:px-10 sm:py-14">
        <div ref={ref} className="mx-auto grid max-w-[30rem] lg:max-w-[62rem] lg:grid-cols-[1fr_5rem_1fr]">
          <ClaudeCode
            now={now}
            typed={typedAt(play)}
            onSend={() => setPlay(send)}
            onPick={(scene) => setPlay({ ...START, scene, picked: true })}
          />
          <Connection time={now.time} />
          <TaskFlowWindow now={now} opened={play.view} onOpen={(view) => setPlay((p) => ({ ...p, view, picked: true }))} />
        </div>
        <Agents />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-5 border-t px-5 py-7 sm:px-10">
        <p className="text-[15px] text-muted-foreground">Connect Claude Code with one line.</p>
        <div className="flex max-w-full items-center gap-3 rounded-xl border bg-card py-[7px] pr-2 pl-4">
          <code className="min-w-0 font-mono text-[13px] leading-5 wrap-break-word text-code">{COMMAND}</code>
          <CopyButton text={COMMAND} className="shrink-0 max-sm:px-2 max-sm:[&_span]:sr-only" />
        </div>
      </div>
    </Section>
  );
}

const AGENTS = [
  { name: "Claude", logo: "claude" },
  { name: "ChatGPT", logo: "chatgpt" },
  { name: "Codex", logo: "codex" },
  { name: "Gemini", logo: "gemini" },
  { name: "Grok", logo: "grok" },
] as const;

const Agents = () => (
  <div className="mt-12 text-center">
    <p className="text-sm text-muted-foreground">Works with any agent you use</p>
    <ul className="mt-5 flex flex-wrap justify-center gap-x-9 gap-y-4 text-sm text-subtle">
      {AGENTS.map(({ name, logo }) => (
        <li key={name} className="flex items-center gap-2">
          <BrandIcon name={logo} fillRule="evenodd" className="size-[18px]" /> {name}
        </li>
      ))}
    </ul>
  </div>
);
