import { cn } from "@/lib/utils";
import { Check, Loader, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { AT } from "./use-delivery";

const WAIT = 5 * 60;

/** What is left of the five minutes, such as 4:59. */
function clock(ms: number) {
  const passed = Math.min(1, Math.max(0, (ms - AT.waits) / (AT.runs - AT.waits)));
  const left = Math.ceil(WAIT * (1 - passed));
  return { passed, left: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` };
}

/** The way of one job, from the line of code to the email in someone's inbox. */
export function Delivery({ ms }: { ms: number }) {
  const { passed, left } = clock(ms);
  const sent = ms >= AT.sent;
  return (
    <div className="flex flex-col border-t lg:border-t-0 lg:border-l">
      <div className="flex h-14 items-center justify-between border-b px-5 font-mono text-[13px] sm:px-10 lg:px-8">
        send_welcome_email <span className="text-subtle">user 42</span>
      </div>
      <ol className="px-5 pt-7 sm:px-10 lg:px-8">
        <Step from={AT.saved} to={AT.waits} ms={ms} title="Saved">
          Your app already has its answer
        </Step>
        <Step from={AT.waits} to={AT.runs} ms={ms} title="Waits five minutes">
          <span className="flex items-center gap-3">
            <span className="h-[3px] flex-1 overflow-hidden rounded-full bg-muted">
              <span className="block h-full origin-left bg-foreground" style={{ transform: `scaleX(${passed})` }} />
            </span>
            <span className="w-8 text-right font-mono text-xs tabular-nums">{left}</span>
          </span>
        </Step>
        <Step from={AT.runs} to={AT.sent} ms={ms} title="Runs on worker-2">
          The first worker with time takes it
        </Step>
        <Step from={AT.sent} to={AT.sent} ms={ms} title="Sent">
          On the first try
        </Step>
      </ol>
      <div aria-hidden className="mt-auto h-[12.75rem] px-5 pt-3 [clip-path:inset(-8rem_0_0)] sm:px-10 lg:px-8">
        <div className={cn("transition-[translate,opacity] duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)]", sent ? "" : "translate-y-full opacity-0")}>
          <Email />
        </div>
      </div>
    </div>
  );
}

function Step({ from, to, ms, title, children }: { from: number; to: number; ms: number; title: string; children: ReactNode }) {
  const done = ms >= to;
  const Icon: LucideIcon = done ? Check : Loader;
  const started = ms >= from;
  return (
    <li className={cn("relative flex gap-4 pb-5 transition-opacity duration-300 before:absolute before:top-7 before:bottom-0 before:left-[13px] before:border-l last:before:hidden", !started && "opacity-30")}>
      <span
        className={cn(
          "flex size-[27px] shrink-0 items-center justify-center rounded-full border transition-colors duration-300",
          done ? "border-foreground bg-foreground text-background" : "border-border-strong bg-raised",
        )}
      >
        {started && <Icon className={cn("size-3.5", !done && "motion-safe:animate-spin")} aria-hidden />}
      </span>
      <div className="min-w-0 flex-1 pt-[3px] text-sm">
        <p className="font-medium">{title}</p>
        <div className="mt-1 text-[13px] text-subtle">{children}</div>
      </div>
    </li>
  );
}

const Email = () => (
  <div className="h-60 rounded-t-xl bg-foreground p-5 text-background shadow-[0_-20px_80px_-20px_rgb(255_255_255/0.35)]">
    <div className="flex items-center gap-3 text-[13px] leading-tight">
      <span className="flex size-9 items-center justify-center rounded-full bg-background font-display text-sm font-semibold text-foreground">A</span>
      <span>
        <span className="block font-medium">Acme</span>
        <span className="text-[#6b6b6b]">to ada@example.com</span>
      </span>
      <span className="ml-auto self-start text-xs text-[#6b6b6b]">now</span>
    </div>
    <p className="mt-4 font-display text-lg leading-tight font-medium tracking-[-0.03em]">Welcome to Acme, Ada</p>
    <p className="mt-1.5 text-[13px] leading-relaxed text-[#555]">Your account is ready. Here are three things to try on your first day.</p>
  </div>
);
