"use client";

import { cn } from "@/lib/utils";
import { CircleCheck, Loader, OctagonX, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../ui/button";
import { Segmented } from "../ui/segmented";
import { FeatureCard } from "./card";

const INVOICES = ["INV-1042", "INV-1043", "INV-1051"];
const RUN_MS = 1100;

type State = "dead" | "running" | "succeeded";
const STATES = {
  dead: { icon: OctagonX, label: "Payment provider is down" },
  running: { icon: Loader, label: "Trying again" },
  succeeded: { icon: CircleCheck, label: "Paid" },
};

const PROVIDER = [
  { value: "down", label: "Down" },
  { value: "up", label: "Working" },
] as const;

export function DeadLetterCard({ className }: { className?: string }) {
  const [provider, setProvider] = useState<"down" | "up">("down");
  const [states, setStates] = useState<State[]>(INVOICES.map(() => "dead"));
  const dead = states.filter((s) => s === "dead").length;
  const running = states.includes("running");

  // Every running job ends the way the payment provider lets it.
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => setStates((all) => all.map((s) => (s === "running" ? (provider === "up" ? "succeeded" : "dead") : s))), RUN_MS);
    return () => clearTimeout(timer);
  }, [running, provider]);

  const replay = (index?: number) => setStates((all) => all.map((s, i) => (s === "dead" && (index === undefined || index === i) ? "running" : s)));
  const startOver = () => {
    setStates(INVOICES.map(() => "dead"));
    setProvider("down");
  };

  return (
    <FeatureCard
      id="dead-letter"
      title="Failed jobs wait for you"
      text="When a job is out of attempts, it isn't thrown away. Fix what broke it, then replay one job or all of them."
      className={className}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background p-2 pl-4">
        <span className="text-sm">Payment provider</span>
        <Segmented label="Payment provider" options={PROVIDER} value={provider} onChange={setProvider} />
      </div>
      <ul className="grid gap-2">
        {INVOICES.map((invoice, i) => {
          const { icon: Icon, label } = STATES[states[i]];
          return (
            <li key={invoice} className="flex h-16 items-center gap-3.5 rounded-xl border bg-background pr-3 pl-4">
              <Icon className={cn("size-[18px] shrink-0", states[i] === "running" && "motion-safe:animate-spin")} strokeWidth={1.7} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-mono text-[13px]">
                  charge_card <span className="text-subtle">{invoice}</span>
                </span>
                <span className="block truncate text-xs text-subtle" role="status">
                  {label}
                </span>
              </span>
              {states[i] === "dead" && (
                <Button size="sm" aria-label={`Replay ${invoice}`} onClick={() => replay(i)}>
                  Replay
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <div className="mt-auto flex min-h-9 items-center justify-between gap-4 pt-6">
        <p className="text-[13px] leading-relaxed text-subtle">
          {dead + Number(running) === 0
            ? "All paid. Nobody had to send anything again."
            : provider === "down"
              ? "Replay now and it fails again. Get the provider working first."
              : "The provider is back. Replay them."}
        </p>
        {dead || running ? (
          <Button size="sm" variant="primary" disabled={!dead} onClick={() => replay()}>
            <RotateCcw /> Replay all
          </Button>
        ) : (
          <Button size="sm" onClick={startOver}>
            Start over
          </Button>
        )}
      </div>
    </FeatureCard>
  );
}
