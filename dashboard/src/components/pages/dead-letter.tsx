"use client";

import { JobsTable } from "@/components/jobs/jobs-table";
import { Intro, Page, PageHeader } from "@/components/shell/topbar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/misc";
import { api, useAction, useJobs } from "@/lib/api";
import { PartyPopper, RotateCcw, Search } from "lucide-react";
import { useState } from "react";

export function DeadLetterPage() {
  const [type, setType] = useState("");
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const page = cursors.length - 1;
  const jobs = useJobs({ type: type.trim() || undefined }, cursors[page] ?? null, 25, "/v1/dead-letter");
  const [message, setMessage] = useState<string | null>(null);
  const replay = useAction(() =>
    api<{ replayed: number }>("/v1/dead-letter/replay", {
      method: "POST",
      body: JSON.stringify({ type: type.trim() || undefined, limit: 1000 }),
    }),
  );
  const retryOne = useAction((id: string) => api(`/v1/jobs/${id}/retry`, { method: "POST", body: "{}" }));
  const count = jobs.data?.jobs.length ?? 0;

  return (
    <>
      <PageHeader
        title="Dead letter"
        actions={
          <Button
            size="sm"
            variant="primary"
            disabled={!count || replay.isPending}
            onClick={() => replay.mutate(undefined, { onSuccess: (r) => setMessage(`Replayed ${r.replayed} job(s) with one extra attempt each.`) })}
          >
            <RotateCcw /> Replay {type.trim() ? `"${type.trim()}"` : "all"}
          </Button>
        }
      />
      <Page>
        <Intro>
          Jobs that ran out of attempts, raised <code className="font-mono text-xs">PermanentError</code>, or were rejected by an HTTP target with a 4xx. Fix
          the cause, then replay: each job gets one more attempt.
        </Intro>
        <div className="flex items-center gap-3">
          <div className="relative w-64">
            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-subtle" />
            <Input
              placeholder="Filter by job type"
              className="pl-8"
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setCursors([null]);
              }}
            />
          </div>
          {message && <span className="text-xs text-muted-foreground">{message}</span>}
        </div>
        <Card>
          <JobsTable
            jobs={jobs.data?.jobs}
            loading={jobs.isLoading}
            empty={<EmptyState icon={<PartyPopper />} title="The dead-letter queue is empty" description="Nothing needs attention right now." />}
            page={page}
            hasNext={!!jobs.data?.next_cursor}
            onPrev={() => setCursors((c) => c.slice(0, -1))}
            onNext={() => setCursors((c) => [...c, jobs.data?.next_cursor ?? null])}
            rowExtra={(j) => (
              <Button size="sm" onClick={() => retryOne.mutate(j.id)} disabled={retryOne.isPending}>
                <RotateCcw /> Retry
              </Button>
            )}
          />
        </Card>
      </Page>
    </>
  );
}
