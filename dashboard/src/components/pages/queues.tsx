"use client";

import { Intro, Page, PageHeader } from "@/components/shell/topbar";
import { QueueBadge, StateIcon } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/misc";
import { api, useAction, useQueues } from "@/lib/api";
import { duration, num } from "@/lib/format";
import type { JobState } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Pause, Play } from "lucide-react";

const WEIGHT: Record<string, number> = { high: 6, default: 3, low: 1 };
const ROWS: JobState[] = ["queued", "scheduled", "running", "retrying", "dead"];

export function QueuesPage() {
  const { data, isLoading } = useQueues();
  const toggle = useAction(({ name, pause }: { name: string; pause: boolean }) =>
    api(`/v1/queues/${name}/${pause ? "pause" : "resume"}`, { method: "POST" }),
  );
  return (
    <>
      <PageHeader title="Queues" />
      <Page>
        <Intro>
          Workers pick queues with weighted randomness (6 : 3 : 1), so <span className="text-foreground">low</span> keeps roughly 10% of capacity even when{" "}
          <span className="text-foreground">high</span> is saturated. Pausing is stored in Postgres and survives a Redis wipe.
        </Intro>
        <div className="grid gap-4 lg:grid-cols-3">
          {isLoading && Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-72 rounded-xl" />)}
          {data?.queues.map((q) => (
            <Card key={q.name} className={cn("flex flex-col", q.paused && "border-dashed")}>
              <div className="flex items-center justify-between border-b px-5 py-4">
                <div className="flex items-center gap-3">
                  <QueueBadge queue={q.name} />
                  <span className="rounded-full border px-2 py-0.5 text-[10px] font-medium text-muted-foreground">weight {WEIGHT[q.name]}</span>
                </div>
                <Button
                  size="sm"
                  variant={q.paused ? "primary" : "secondary"}
                  onClick={() => toggle.mutate({ name: q.name, pause: !q.paused })}
                  disabled={toggle.isPending}
                >
                  {q.paused ? (
                    <>
                      <Play /> Resume
                    </>
                  ) : (
                    <>
                      <Pause /> Pause
                    </>
                  )}
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-px bg-border">
                <div className="bg-card px-5 py-4">
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Ready in Redis</div>
                  <div className="mt-1 text-2xl font-semibold tabular-nums">{num(q.ready_depth)}</div>
                </div>
                <div className="bg-card px-5 py-4">
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Oldest wait</div>
                  <div className="mt-1 text-2xl font-semibold tabular-nums">{q.oldest_waiting_s ? duration(q.oldest_waiting_s * 1000) : "—"}</div>
                </div>
              </div>
              <ul className="flex-1 divide-y border-t">
                {ROWS.map((s) => (
                  <li key={s} className="flex items-center justify-between px-5 py-2.5 text-sm">
                    <span className="flex items-center gap-2 capitalize text-muted-foreground">
                      <StateIcon state={s} className="size-3.5" /> {s}
                    </span>
                    <span className={cn("tabular-nums", s === "dead" && (q.counts.dead ?? 0) > 0 && "font-semibold")}>{num(q.counts[s] ?? 0)}</span>
                  </li>
                ))}
              </ul>
              {q.paused && <div className="hatch border-t px-5 py-2 text-center text-xs font-medium">Paused: workers skip this queue</div>}
            </Card>
          ))}
        </div>
      </Page>
    </>
  );
}
