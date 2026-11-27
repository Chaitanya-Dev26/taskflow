"use client";

import { Page, PageHeader } from "@/components/shell/topbar";
import { QueueBadge, StateBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { CopyButton, EmptyState, JsonBlock, Mono, Skeleton } from "@/components/ui/misc";
import { api, useAction, useJob } from "@/lib/api";
import { dateTime, duration, relTime, shortId } from "@/lib/format";
import type { Attempt, JobDetail } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  ArrowLeft,
  Ban,
  CircleCheck,
  CircleDot,
  FileJson,
  Ghost,
  History,
  Info,
  RotateCcw,
  ScrollText,
  Timer,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

const OUTCOME: Record<NonNullable<Attempt["outcome"]>, { icon: LucideIcon; label: string }> = {
  succeeded: { icon: CircleCheck, label: "Succeeded" },
  failed: { icon: TriangleAlert, label: "Failed" },
  timed_out: { icon: Timer, label: "Timed out" },
  lost: { icon: Ghost, label: "Worker lost" },
};

function Timeline({ job }: { job: JobDetail }) {
  const events: { key: string; icon: LucideIcon; title: string; meta: ReactNode; detail?: ReactNode; strong?: boolean }[] = [
    { key: "created", icon: CircleDot, title: "Enqueued", meta: dateTime(job.created_at) },
    ...job.attempts_detail.map((a) => {
      const o = a.outcome ? OUTCOME[a.outcome] : { icon: CircleDot, label: "Running" };
      return {
        key: `a${a.attempt_no}`,
        icon: o.icon,
        title: `Attempt ${a.attempt_no} · ${o.label}`,
        meta: (
          <>
            {dateTime(a.started_at)} · {duration(a.duration_ms)} · <Mono>{a.worker_id}</Mono>
          </>
        ),
        detail: a.error ? <span className="font-mono text-[11px]">{a.error}</span> : undefined,
        strong: a.outcome === "succeeded",
      };
    }),
  ];
  return (
    <ol className="relative space-y-5 pl-1">
      <span className="absolute bottom-2 left-[15px] top-2 w-px bg-border" aria-hidden />
      {events.map((e) => (
        <li key={e.key} className="relative flex gap-4">
          <span
            className={cn(
              "relative z-10 flex size-[30px] shrink-0 items-center justify-center rounded-full border bg-card",
              e.strong && "border-foreground bg-foreground text-background",
            )}
          >
            <e.icon className="size-3.5" />
          </span>
          <div className="min-w-0 pt-1">
            <div className="text-sm font-medium">{e.title}</div>
            <div className="mt-0.5 text-xs text-muted-foreground">{e.meta}</div>
            {e.detail && <div className="mt-2 rounded-md border bg-surface px-2.5 py-1.5 text-muted-foreground">{e.detail}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}

function Prop({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right">{children}</dd>
    </div>
  );
}

export function JobDetailView({ id }: { id: string }) {
  const { data, isLoading, error } = useJob(id);
  const retry = useAction(() => api(`/v1/jobs/${id}/retry`, { method: "POST", body: "{}" }));
  const cancel = useAction(() => api(`/v1/jobs/${id}/cancel`, { method: "POST" }));
  const job = data?.job;

  return (
    <>
      <PageHeader
        title={job ? job.type : "Job"}
        actions={
          job && (
            <>
              {["scheduled", "queued", "retrying"].includes(job.state) && (
                <Button size="sm" onClick={() => cancel.mutate(undefined)} disabled={cancel.isPending}>
                  <Ban /> Cancel
                </Button>
              )}
              {["dead", "cancelled"].includes(job.state) && (
                <Button size="sm" variant="primary" onClick={() => retry.mutate(undefined)} disabled={retry.isPending}>
                  <RotateCcw /> Retry
                </Button>
              )}
            </>
          )
        }
      />
      <Page>
        <Link href="/jobs" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-3.5" /> All jobs
        </Link>
        {isLoading && <Skeleton className="h-64 rounded-xl" />}
        {error && <EmptyState icon={<Info />} title="Job not found" description={(error as Error).message} />}
        {job && (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-xl font-semibold tracking-tight">{job.type}</h2>
              <StateBadge state={job.state} />
              <span className="flex items-center gap-1 rounded-md border bg-card px-2 py-0.5">
                <Mono className="text-muted-foreground">{job.id}</Mono>
                <CopyButton value={job.id} />
              </span>
            </div>

            {job.last_error && job.state !== "succeeded" && (
              <div className="flex items-start gap-3 rounded-xl border border-foreground/30 bg-card px-4 py-3">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-medium">Last error</div>
                  <div className="mt-0.5 break-words font-mono text-xs text-muted-foreground">{job.last_error}</div>
                </div>
              </div>
            )}

            <div className="grid gap-4 xl:grid-cols-3">
              <div className="space-y-4 xl:col-span-2">
                <Card>
                  <CardHeader icon={<History />} title="Timeline" description={`${job.attempts_detail.length} attempt(s)`} />
                  <CardBody>
                    <Timeline job={job} />
                  </CardBody>
                </Card>
                <Card className="overflow-hidden">
                  <CardHeader icon={<ScrollText />} title="Logs" description="Written by the handler via ctx.log()" />
                  {job.logs.length === 0 ? (
                    <EmptyState icon={<ScrollText />} title="No log lines" />
                  ) : (
                    <div className="max-h-96 overflow-auto bg-[#0b0b0c] p-4 font-mono text-[12px] leading-6 text-zinc-300">
                      {job.logs.map((l) => (
                        <div key={l.id} className="flex gap-3 whitespace-pre-wrap">
                          <span className="shrink-0 text-zinc-600">{new Date(l.ts).toLocaleTimeString("en-US", { hour12: false })}</span>
                          <span className="shrink-0 text-zinc-500">#{l.attempt_no}</span>
                          <span className={cn("shrink-0 uppercase", l.level === "error" ? "font-semibold text-white" : "text-zinc-500")}>{l.level}</span>
                          <span className={l.level === "error" ? "text-zinc-100" : ""}>{l.message}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>

              <div className="space-y-4">
                <Card>
                  <CardHeader icon={<Info />} title="Details" />
                  <dl className="divide-y px-5">
                    <Prop label="Queue">
                      <QueueBadge queue={job.queue} />
                    </Prop>
                    <Prop label="Attempts">
                      <span className="tabular-nums">
                        {job.attempts} / {job.max_attempts ?? "—"}
                      </span>
                    </Prop>
                    <Prop label="Timeout">{job.timeout_s ? `${job.timeout_s}s` : "default"}</Prop>
                    <Prop label="Run at">{relTime(job.run_at)}</Prop>
                    <Prop label="Started">{dateTime(job.started_at)}</Prop>
                    <Prop label="Finished">{dateTime(job.finished_at)}</Prop>
                    <Prop label="Worker">
                      <Mono>{job.worker_id ?? "—"}</Mono>
                    </Prop>
                    {job.idempotency_key && (
                      <Prop label="Idempotency key">
                        <Mono className="break-all">{job.idempotency_key}</Mono>
                      </Prop>
                    )}
                    {job.schedule_id && (
                      <Prop label="Schedule">
                        <Link href="/schedules" className="underline decoration-dotted underline-offset-2">
                          <Mono>{shortId(job.schedule_id)}</Mono>
                        </Link>
                      </Prop>
                    )}
                    {job.target_url && (
                      <Prop label="HTTP target">
                        <Mono className="break-all">{job.target_url}</Mono>
                      </Prop>
                    )}
                    {job.callback_url && (
                      <Prop label="Callback">
                        <Mono className="break-all">{job.callback_url}</Mono>
                      </Prop>
                    )}
                  </dl>
                </Card>
                <Card>
                  <CardHeader icon={<FileJson />} title="Payload" />
                  <CardBody>
                    <JsonBlock value={job.payload} />
                  </CardBody>
                </Card>
                {job.result !== null && (
                  <Card>
                    <CardHeader icon={<CircleCheck />} title="Result" />
                    <CardBody>
                      <JsonBlock value={job.result} />
                    </CardBody>
                  </Card>
                )}
              </div>
            </div>
          </>
        )}
      </Page>
    </>
  );
}
