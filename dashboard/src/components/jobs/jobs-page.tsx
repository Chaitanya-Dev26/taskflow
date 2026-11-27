"use client";

import { Page, PageHeader } from "@/components/shell/topbar";
import { StateIcon } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/misc";
import { api, useAction, useJobs } from "@/lib/api";
import type { JobState } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Inbox, Plus, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { JobsTable } from "./jobs-table";

const STATES: (JobState | "")[] = ["", "running", "queued", "scheduled", "retrying", "succeeded", "dead", "cancelled"];

export function JobsPage() {
  const [state, setState] = useState<JobState | "">("");
  const [type, setType] = useState("");
  const [queue, setQueue] = useState("");
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const page = cursors.length - 1;
  const filter = { state, type: type.trim() || undefined, queue: queue || undefined };
  const jobs = useJobs(filter, cursors[page] ?? null);
  const reset = () => setCursors([null]);

  return (
    <>
      <PageHeader title="Jobs" actions={<NewJobButton />} />
      <Page>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1 rounded-lg border bg-muted/60 p-0.5">
            {STATES.map((s) => (
              <button
                key={s || "all"}
                onClick={() => {
                  setState(s);
                  reset();
                }}
                className={cn(
                  "flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium capitalize transition-all",
                  state === s ? "bg-card text-foreground shadow-card" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {s && <StateIcon state={s} className="size-3" />}
                {s || "All"}
              </button>
            ))}
          </div>
          <div className="relative ml-auto w-56">
            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-subtle" />
            <Input
              placeholder="Filter by job type"
              className="pl-8"
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                reset();
              }}
            />
          </div>
          <Select
            className="w-36"
            value={queue}
            onChange={(e) => {
              setQueue(e.target.value);
              reset();
            }}
          >
            <option value="">All queues</option>
            <option value="high">high</option>
            <option value="default">default</option>
            <option value="low">low</option>
          </Select>
          {(state || type || queue) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setState("");
                setType("");
                setQueue("");
                reset();
              }}
            >
              <X /> Clear
            </Button>
          )}
        </div>
        <Card>
          <JobsTable
            jobs={jobs.data?.jobs}
            loading={jobs.isLoading}
            empty={<EmptyState icon={<Inbox />} title="No jobs match these filters" description="Submit one with the button above, the SDK, or POST /v1/jobs." />}
            page={page}
            hasNext={!!jobs.data?.next_cursor}
            onPrev={() => setCursors((c) => c.slice(0, -1))}
            onNext={() => setCursors((c) => [...c, jobs.data?.next_cursor ?? null])}
          />
        </Card>
      </Page>
    </>
  );
}

function NewJobButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState("send_email");
  const [payload, setPayload] = useState('{\n  "to": "ada@example.com"\n}');
  const [queue, setQueue] = useState("default");
  const [delay, setDelay] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = useAction(async () => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(payload || "{}");
    } catch {
      throw new Error("Payload must be valid JSON");
    }
    const body: Record<string, unknown> = { type, payload: parsed, queue };
    if (delay) body.delay_ms = Number(delay) * 1000;
    return api<{ job: { id: string } }>("/v1/jobs", { method: "POST", body: JSON.stringify(body) });
  });

  return (
    <div className="relative">
      <Button variant="primary" size="sm" onClick={() => setOpen((o) => !o)}>
        <Plus /> New job
      </Button>
      {open && (
        <div className="absolute right-0 top-10 z-30 w-80 rounded-xl border bg-card p-4 shadow-xl">
          <div className="mb-3 text-sm font-semibold">Enqueue a job</div>
          <div className="space-y-3">
            <Input value={type} onChange={(e) => setType(e.target.value)} placeholder="job type" />
            <textarea
              value={payload}
              onChange={(e) => setPayload(e.target.value)}
              rows={4}
              className="w-full rounded-lg border bg-surface p-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-ring/20"
            />
            <div className="flex gap-2">
              <Select value={queue} onChange={(e) => setQueue(e.target.value)} className="flex-1">
                <option>high</option>
                <option>default</option>
                <option>low</option>
              </Select>
              <Input value={delay} onChange={(e) => setDelay(e.target.value)} placeholder="delay (s)" className="w-24" />
            </div>
            {error && <p className="text-xs font-medium">{error}</p>}
            <Button
              variant="primary"
              className="w-full justify-center"
              disabled={submit.isPending}
              onClick={() =>
                submit.mutate(undefined, {
                  onSuccess: (r) => {
                    setOpen(false);
                    setError(null);
                    router.push(`/jobs/${r.job.id}`);
                  },
                  onError: (e) => setError((e as Error).message),
                })
              }
            >
              Enqueue
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
