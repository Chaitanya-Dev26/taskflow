"use client";

import { highlight } from "@/lib/highlight";
import { cn } from "@/lib/utils";
import { Boxes, Check, CreditCard, Loader, Mail, Minus, PackageSearch, Pause, RotateCcw, ShieldCheck, TriangleAlert, UserCheck, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../ui/button";
import { LogoMark } from "../ui/icons";
import { Section } from "../ui/layout";
import { END, statusOf, STEPS, storyOf, type Decision, type Status, type StepId } from "./flow";

const TICK = 100;

/** Where each step is drawn on wide screens: its centre, in percent from the left and pixels from the top. */
const MAP: Record<StepId, { icon: LucideIcon; x: number; y: number }> = {
  check_order: { icon: PackageSearch, x: 11.25, y: 128 },
  check_fraud: { icon: ShieldCheck, x: 29.85, y: 128 },
  approve_refund: { icon: UserCheck, x: 48.45, y: 128 },
  refund_card: { icon: CreditCard, x: 67.05, y: 128 },
  send_receipt: { icon: Mail, x: 88.75, y: 76 },
  update_stock: { icon: Boxes, x: 88.75, y: 180 },
};
const WAYS: [StepId, StepId][] = [
  ["check_order", "check_fraud"],
  ["check_fraud", "approve_refund"],
  ["approve_refund", "refund_card"],
  ["refund_card", "send_receipt"],
  ["refund_card", "update_stock"],
];

const CODE: { line: string; step?: StepId }[] = [
  { line: 'workflow("refund", async (step, order) => {' },
  { line: '  await step.run("check_order", checkOrder);', step: "check_order" },
  { line: '  await step.run("check_fraud", checkFraud);', step: "check_fraud" },
  { line: '  await step.approval("approve_refund", "#refunds");', step: "approve_refund" },
  { line: '  await step.run("refund_card", refundCard);', step: "refund_card" },
  { line: "  await Promise.all([" },
  { line: '    step.run("send_receipt", sendReceipt),', step: "send_receipt" },
  { line: '    step.run("update_stock", updateStock),', step: "update_stock" },
  { line: "  ]);" },
  { line: "});" },
];

const LOOKS: Record<Status, { icon: LucideIcon; label: string }> = {
  todo: { icon: Minus, label: "Not yet" },
  running: { icon: Loader, label: "Running" },
  waiting: { icon: Pause, label: "Waiting for a person" },
  failed: { icon: TriangleAlert, label: "No answer, waits" },
  done: { icon: Check, label: "Done" },
  skipped: { icon: Minus, label: "Skipped" },
};

/** A refund that stops in the middle until the visitor approves it. */
export function Workflows() {
  const [run, setRun] = useState<{ decision: Decision | null; ms: number }>({ decision: null, ms: 0 });
  const moving = run.decision === "approved" && run.ms < END;

  useEffect(() => {
    if (!moving) return;
    const timer = setInterval(() => setRun((r) => ({ ...r, ms: r.ms + TICK })), TICK);
    return () => clearInterval(timer);
  }, [moving]);

  const status = (step: StepId) => statusOf(step, run.decision, run.ms);
  const story = storyOf(run.decision, run.ms);

  return (
    <Section id="workflows" title="Turn big jobs into steps." text="If one step fails, only that step runs again.">
      <div className="dots relative border-t xl:h-[36rem]">
        <Ways status={status} />
        <div className="p-5 sm:p-10 xl:absolute xl:right-10 xl:bottom-10 xl:w-[21rem] xl:p-0">
          <div role="status" className="min-h-[6.5rem]">
            <p key={story.title} className="appear font-display text-[26px] leading-tight tracking-[-0.035em]">
              {story.title}
            </p>
            <p className="mt-2 text-[15px] leading-relaxed text-pretty text-muted-foreground">{story.text}</p>
          </div>
          <Button size="sm" disabled={!run.decision || moving} onClick={() => setRun({ decision: null, ms: 0 })} className="mt-3">
            <RotateCcw /> Run it again
          </Button>
        </div>

        <ol className="relative grid gap-3 px-5 pb-8 sm:px-10 xl:static xl:block xl:p-0">
          {STEPS.map((id) => (
            <Step key={id} id={id} status={status(id)} again={id === "refund_card" && run.ms > END / 2}>
              {id === "approve_refund" && <Approval decision={run.decision} decide={(decision) => setRun({ decision, ms: 0 })} />}
            </Step>
          ))}
        </ol>

        <Code status={status} />
      </div>
    </Section>
  );
}

function Step({ id, status, again, children }: { id: StepId; status: Status; again: boolean; children?: React.ReactNode }) {
  const { icon: StepIcon, x, y } = MAP[id];
  const { icon: Icon, label } = LOOKS[status];
  const quiet = status === "todo" || status === "skipped";
  return (
    <li className="xl:absolute xl:w-[13rem] xl:-translate-1/2" style={{ left: `${x}%`, top: y }}>
      <div
        className={cn(
          "flex h-16 items-center gap-3 rounded-xl border bg-card px-3.5 transition-[border-color,box-shadow,color] duration-300",
          quiet && "text-subtle",
          status === "done" && "border-border-strong",
          status === "failed" && "hatch jolt border-dashed border-border-strong",
          (status === "running" || status === "waiting") && "border-foreground shadow-[0_0_40px_-6px_rgb(255_255_255/0.35)]",
        )}
      >
        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg border transition-colors", status === "done" ? "border-foreground bg-foreground text-background" : "bg-raised")}>
          <StepIcon className="size-4" strokeWidth={1.8} aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block truncate font-mono text-[13px]">{id}</span>
          <span className="mt-0.5 flex items-center gap-1.5 text-xs text-subtle">
            <Icon className={cn("size-3", status === "running" && "motion-safe:animate-spin")} aria-hidden />
            {again && status !== "failed" ? `${label}, second try` : label}
          </span>
        </span>
      </div>
      {children}
    </li>
  );
}

/** The question in the team's chat. */
function Approval({ decision, decide }: { decision: Decision | null; decide: (decision: Decision) => void }) {
  return (
    <div className="relative mt-3 xl:absolute xl:top-full xl:left-0 xl:mt-[4.5rem] xl:w-[21rem]">
      <span aria-hidden className="absolute bottom-full left-[6.5rem] hidden h-[4.5rem] border-l border-dashed border-[#5c5c5c] xl:block" />
      <div className="rounded-xl border border-border-strong bg-[#131313] p-4 shadow-2xl shadow-black">
        <p className="text-xs text-subtle"># refunds</p>
        <div className="mt-3 flex gap-3">
          <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-foreground text-background">
            <LogoMark className="size-5" />
          </span>
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-medium">
              TaskFlow <span className="ml-1 text-xs font-normal text-subtle">09:41</span>
            </p>
            <p className="mt-0.5 leading-relaxed text-muted-foreground">
              Refund <span className="text-foreground">€240</span> for order 1042? The fraud check found nothing.
            </p>
            <div className="mt-3 flex h-9 items-center gap-2">
              {decision ? (
                <span className="appear flex items-center gap-2 text-[13px] text-muted-foreground">
                  {decision === "approved" ? <Check className="size-4 text-foreground" /> : <Minus className="size-4" />}
                  {decision === "approved" ? "Approved by you" : "Declined by you"}
                </span>
              ) : (
                <>
                  <Button size="sm" variant="primary" onClick={() => decide("approved")} className="relative">
                    <span aria-hidden className="ripple pointer-events-none absolute inset-0 rounded-lg border border-foreground [--grow:1.35_1.8]" />
                    Approve
                  </Button>
                  <Button size="sm" onClick={() => decide("declined")}>
                    Decline
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const TONE = { plain: "", keyword: "", comment: "", string: "text-foreground" };

/** The code behind the drawing. The line that runs right now is lit. */
function Code({ status }: { status: (step: StepId) => Status }) {
  return (
    <div className="border-t bg-card xl:absolute xl:top-[14.5rem] xl:left-10 xl:w-[25.5rem] xl:overflow-hidden xl:rounded-xl xl:border">
      <p className="border-b px-5 py-3 font-mono text-xs text-subtle sm:px-10 xl:px-4">refund.ts</p>
      <pre role="region" tabIndex={0} aria-label="The workflow in code" className="overflow-x-auto py-3 font-mono text-[12px] leading-[1.95] outline-offset-[-2px]">
        <code className="block w-max min-w-full">
          {CODE.map(({ line, step }) => {
            const now = step && status(step);
            const lit = now === "running" || now === "waiting";
            return (
              <span
                key={line}
                className={cn(
                  "block border-l-2 border-transparent pr-5 pl-[18px] transition-colors duration-300 sm:pl-[38px] xl:pl-[14px]",
                  lit ? "border-foreground bg-white/[0.09] text-foreground" : "text-subtle",
                )}
              >
                {highlight(line, "ts").map((token, i) => (
                  <span key={i} className={TONE[token.kind]}>
                    {token.text}
                  </span>
                ))}
              </span>
            );
          })}
        </code>
      </pre>
    </div>
  );
}

/** The ways between the steps on wide screens. They run from centre to centre, behind the steps. */
function Ways({ status }: { status: (step: StepId) => Status }) {
  const height = 256;
  return (
    <svg aria-hidden viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="absolute inset-x-0 top-0 hidden w-full xl:block" style={{ height }}>
      {WAYS.map(([from, to]) => {
        const a = MAP[from];
        const b = MAP[to];
        const passed = status(from) === "done" && status(to) !== "todo" && status(to) !== "skipped";
        const moving = passed && status(to) === "running";
        const middle = (a.x + b.x) / 2;
        return (
          <path
            key={to}
            d={`M${a.x} ${a.y} C ${middle} ${a.y} ${middle} ${b.y} ${b.x} ${b.y}`}
            fill="none"
            vectorEffect="non-scaling-stroke"
            strokeWidth="1.5"
            strokeDasharray={passed && !moving ? undefined : "3 5"}
            className={cn("transition-[stroke] duration-300", passed ? "stroke-[#b0b0b0]" : "stroke-[#3a3a3a]", moving && "flow")}
          />
        );
      })}
    </svg>
  );
}
