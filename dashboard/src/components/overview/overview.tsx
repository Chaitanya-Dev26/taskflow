"use client";

import { LatencyChart, Legend, Sparkline, ThroughputChart } from "@/components/charts";
import { Page, PageHeader } from "@/components/shell/topbar";
import { QueueBadge, StateBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, Mono, Skeleton } from "@/components/ui/misc";
import { Segmented } from "@/components/ui/segmented";
import { useJobs, useQueues, useStats, useWorkers } from "@/lib/api";
import { duration, num, relTime, shortId } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Activity, ArrowUpRight, Cpu, Gauge, Layers, OctagonX, Pause, Timer, TriangleAlert, Zap, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

function StatTile({
  icon: Icon,
  label,
  value,
  sub,
  spark,
  inverted,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  sub?: string;
  spark?: number[];
  inverted?: boolean;
}) {
  return (
    <Card className={cn("relative overflow-hidden", inverted && "bg-foreground text-background border-foreground")}>
      <div className="flex items-center justify-between px-4 pt-4">
        <span className={cn("text-[11px] font-medium uppercase tracking-wider", inverted ? "text-background/70" : "text-muted-foreground")}>
          {label}
        </span>
        <Icon className={cn("size-4", inverted ? "text-background/70" : "text-subtle")} strokeWidth={1.75} />
      </div>
      <div className="px-4 pb-1 pt-2">
        <div className="text-2xl font-semibold tracking-tight tabular-nums">{value}</div>
        {sub && <div className={cn("mt-0.5 text-xs", inverted ? "text-background/60" : "text-muted-foreground")}>{sub}</div>}
      </div>
      <div className="h-9">{spark && spark.length > 1 && !inverted ? <Sparkline values={spark} /> : null}</div>
    </Card>
  );
}

export function Overview() {
  const [windowMin, setWindowMin] = useState(60);
  const stats = useStats(windowMin);
  const queues = useQueues();
  const workers = useWorkers();
  const failures = useJobs({ state: "dead" }, null, 5);

  const b = stats.data?.buckets ?? [];
  const sum = (k: "succeeded" | "failed" | "timed_out" | "lost") => b.reduce((a, x) => a + x[k], 0);
  const done = sum("succeeded");
  const bad = sum("failed") + sum("timed_out") + sum("lost");
  const attempts = done + bad;
  const p95s = b.map((x) => x.p95_ms).filter((x): x is number => x !== null);
  const lastP95 = p95s.at(-1) ?? null;
  const totals = stats.data?.totals_by_state ?? {};
  const active = workers.data?.workers.filter((w) => w.status === "active") ?? [];
  const busy = active.filter((w) => w.current_job_id).length;
  const perMin = attempts / Math.max(1, windowMin);

  return (
    <>
      <PageHeader title="Overview" />
      <Page>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">System health</h2>
            <p className="mt-1 text-sm text-muted-foreground">Throughput, latency and backlog across every queue, refreshed every two seconds.</p>
          </div>
          <Segmented
            value={windowMin}
            onChange={setWindowMin}
            options={[
              { value: 15, label: "15m" },
              { value: 60, label: "1h" },
              { value: 360, label: "6h" },
              { value: 1440, label: "24h" },
            ]}
          />
        </div>

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
          {stats.isLoading ? (
            Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-[126px] rounded-xl" />)
          ) : (
            <>
              <StatTile icon={Zap} label="Completed" value={num(done)} sub={`${perMin.toFixed(1)} attempts / min`} spark={b.map((x) => x.succeeded)} />
              <StatTile
                icon={TriangleAlert}
                label="Failure rate"
                value={attempts ? `${((bad / attempts) * 100).toFixed(1)}%` : "0%"}
                sub={`${num(bad)} failed attempts`}
                spark={b.map((x) => x.failed + x.timed_out + x.lost)}
              />
              <StatTile icon={Timer} label="p95 runtime" value={duration(lastP95)} sub="latest bucket" spark={p95s} />
              <StatTile icon={Layers} label="Waiting" value={num((totals.queued ?? 0) + (totals.retrying ?? 0))} sub={`${num(totals.scheduled ?? 0)} scheduled`} />
              <StatTile icon={Cpu} label="Workers" value={`${busy}/${active.length}`} sub="busy / active" />
              <StatTile icon={OctagonX} label="Dead letter" value={num(totals.dead ?? 0)} sub="need attention" inverted={(totals.dead ?? 0) > 0} />
            </>
          )}
        </div>

        <div className="grid gap-4 xl:grid-cols-5">
          <Card className="xl:col-span-3">
            <CardHeader
              icon={<Activity />}
              title="Throughput"
              description="Attempt outcomes per interval"
              action={
                <Legend
                  items={[
                    { label: "Succeeded", color: "var(--chart-1)" },
                    { label: "Failed", color: "var(--chart-2)" },
                    { label: "Timed out", color: "var(--chart-3)" },
                    { label: "Lost", color: "var(--chart-4)" },
                  ]}
                />
              }
            />
            <CardBody className="pt-3">{stats.isLoading ? <Skeleton className="h-[240px]" /> : <ThroughputChart data={b} />}</CardBody>
          </Card>
          <Card className="xl:col-span-2">
            <CardHeader
              icon={<Gauge />}
              title="Run time"
              description="Handler duration percentiles"
              action={<Legend items={[{ label: "p95", color: "var(--chart-3)" }, { label: "p50", color: "var(--chart-1)" }]} />}
            />
            <CardBody className="pt-3">{stats.isLoading ? <Skeleton className="h-[240px]" /> : <LatencyChart data={b} />}</CardBody>
          </Card>
        </div>

        <div className="grid gap-4 xl:grid-cols-5">
          <Card className="xl:col-span-2">
            <CardHeader icon={<Layers />} title="Queues" description="Weighted 6 : 3 : 1" action={<OpenLink href="/queues" />} />
            <div className="divide-y">
              {(queues.data?.queues ?? []).map((q) => {
                const waiting = (q.counts.queued ?? 0) + (q.counts.retrying ?? 0);
                const max = Math.max(1, ...(queues.data?.queues ?? []).map((x) => (x.counts.queued ?? 0) + (x.counts.retrying ?? 0)));
                return (
                  <div key={q.name} className="flex items-center gap-4 px-5 py-3.5">
                    <div className="w-24">
                      <QueueBadge queue={q.name} />
                    </div>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-foreground transition-all duration-500" style={{ width: `${(waiting / max) * 100}%` }} />
                    </div>
                    <div className="w-20 text-right text-sm tabular-nums">{num(waiting)}</div>
                    <div className="w-24 text-right text-xs text-muted-foreground">
                      {q.paused ? (
                        <span className="inline-flex items-center gap-1 font-medium text-foreground">
                          <Pause className="size-3" /> paused
                        </span>
                      ) : q.oldest_waiting_s ? (
                        `wait ${duration(q.oldest_waiting_s * 1000)}`
                      ) : (
                        "idle"
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card className="xl:col-span-3">
            <CardHeader icon={<OctagonX />} title="Recent dead letters" description="Jobs that ran out of attempts" action={<OpenLink href="/dead-letter" />} />
            {failures.data && failures.data.jobs.length === 0 ? (
              <EmptyState icon={<OctagonX />} title="No dead letters" description="Every job either succeeded or is still being retried." />
            ) : (
              <ul className="divide-y">
                {(failures.data?.jobs ?? []).map((j) => (
                  <li key={j.id}>
                    <Link href={`/jobs/${j.id}`} className="flex items-center gap-4 px-5 py-3 transition-colors hover:bg-muted/60">
                      <StateBadge state={j.state} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-sm font-medium">
                          {j.type} <Mono className="text-subtle">{shortId(j.id)}</Mono>
                        </div>
                        <div className="truncate text-xs text-muted-foreground">{j.last_error}</div>
                      </div>
                      <span className="text-xs text-muted-foreground">{relTime(j.finished_at)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </Page>
    </>
  );
}

function OpenLink({ href }: { href: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
      View all <ArrowUpRight className="size-3" />
    </Link>
  );
}
