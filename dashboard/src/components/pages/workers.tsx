"use client";

import { Intro, Page, PageHeader } from "@/components/shell/topbar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState, Mono, Skeleton } from "@/components/ui/misc";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { useWorkers } from "@/lib/api";
import { num, relTime, shortId } from "@/lib/format";
import type { Worker } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Cpu, HeartPulse, Skull, Square } from "lucide-react";
import Link from "next/link";

function Heartbeat({ w }: { w: Worker }) {
  if (w.status !== "active") return <span className="text-muted-foreground">—</span>;
  const age = w.heartbeat_age_s;
  const healthy = age < 10;
  return (
    <span className={cn("inline-flex items-center gap-1.5 tabular-nums", healthy ? "text-foreground" : "font-semibold")}>
      <HeartPulse className={cn("size-3.5", healthy && "animate-pulse")} />
      {age < 1 ? "now" : `${age.toFixed(0)}s ago`}
    </span>
  );
}

function Status({ status }: { status: Worker["status"] }) {
  if (status === "active")
    return (
      <Badge className="bg-muted border-transparent">
        <span className="relative size-1.5 rounded-full bg-foreground live-dot text-foreground" /> Active
      </Badge>
    );
  if (status === "dead")
    return (
      <Badge className="bg-foreground text-background border-foreground">
        <Skull /> Dead
      </Badge>
    );
  return (
    <Badge className="text-muted-foreground">
      <Square /> {status[0]!.toUpperCase() + status.slice(1)}
    </Badge>
  );
}

export function WorkersPage() {
  const { data, isLoading } = useWorkers();
  const workers = data?.workers ?? [];
  return (
    <>
      <PageHeader title="Workers" />
      <Page>
        <Intro>
          Each worker heartbeats every 5s. If a heartbeat expires (15s TTL), the coordinator&apos;s reaper requeues its in-flight job and marks the
          attempt <span className="text-foreground">lost</span>. Rows are pruned 24h after a worker stops.
        </Intro>
        <Card>
          {isLoading ? (
            <div className="space-y-2 p-5">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-10" />
              ))}
            </div>
          ) : workers.length === 0 ? (
            <EmptyState icon={<Cpu />} title="No workers yet" description="Start one with `docker compose up --scale worker=4` or `taskflow-worker --tasks your.module`." />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Status</Th>
                  <Th>Worker</Th>
                  <Th>Queues</Th>
                  <Th>Current job</Th>
                  <Th>Heartbeat</Th>
                  <Th className="text-right">Processed</Th>
                  <Th>Started</Th>
                </tr>
              </thead>
              <tbody>
                {workers.map((w) => (
                  <Tr key={w.id} className={w.status !== "active" ? "opacity-60" : undefined}>
                    <Td>
                      <Status status={w.status} />
                    </Td>
                    <Td>
                      <Mono>{w.id}</Mono>
                      <div className="text-xs text-muted-foreground">
                        {w.hostname} · pid {w.pid}
                      </div>
                    </Td>
                    <Td className="text-xs text-muted-foreground">{w.queues.join(" · ")}</Td>
                    <Td>
                      {w.current_job_id ? (
                        <Link href={`/jobs/${w.current_job_id}`} className="underline decoration-dotted underline-offset-2">
                          <Mono>{shortId(w.current_job_id)}</Mono>
                        </Link>
                      ) : (
                        <span className="text-xs text-muted-foreground">idle</span>
                      )}
                    </Td>
                    <Td>
                      <Heartbeat w={w} />
                    </Td>
                    <Td className="text-right tabular-nums">{num(Number(w.jobs_processed))}</Td>
                    <Td className="text-muted-foreground">{relTime(w.started_at)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </Page>
    </>
  );
}
