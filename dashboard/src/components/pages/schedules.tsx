"use client";

import { Intro, Page, PageHeader } from "@/components/shell/topbar";
import { QueueBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { EmptyState, Mono, Skeleton } from "@/components/ui/misc";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { api, useAction, useSchedules } from "@/lib/api";
import { relTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock, CalendarPlus, Play, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";

function Toggle({ on, onChange, disabled }: { on: boolean; onChange: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={onChange}
      className={cn("relative h-5 w-9 rounded-full border transition-colors", on ? "border-foreground bg-foreground" : "bg-muted")}
    >
      <span className={cn("absolute top-0.5 size-3.5 rounded-full shadow transition-all", on ? "left-[18px] bg-background" : "left-0.5 bg-card border")} />
    </button>
  );
}

function Preview({ cron, tz }: { cron: string; tz: string }) {
  const q = useQuery({
    queryKey: ["preview", cron, tz],
    queryFn: () => api<{ next: string[] }>(`/v1/schedules/preview?cron=${encodeURIComponent(cron)}&tz=${encodeURIComponent(tz)}&count=4`),
    enabled: cron.trim().split(/\s+/).length >= 5,
    retry: false,
  });
  if (q.error) return <p className="text-xs font-medium">{(q.error as Error).message}</p>;
  if (!q.data) return <p className="text-xs text-muted-foreground">Type a cron expression to preview the next runs.</p>;
  return (
    <ul className="space-y-1">
      {q.data.next.map((t) => (
        <li key={t} className="flex items-center justify-between text-xs">
          <span className="font-mono">{new Date(t).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
          <span className="text-muted-foreground">{relTime(t)}</span>
        </li>
      ))}
    </ul>
  );
}

function CreateForm({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ name: "", cron: "*/5 * * * *", tz: "UTC", type: "generate_report", queue: "default", payload: "{}" });
  const [err, setErr] = useState<string | null>(null);
  const create = useAction(() =>
    api("/v1/schedules", {
      method: "POST",
      body: JSON.stringify({ name: f.name, cron_expr: f.cron, timezone: f.tz, job_type: f.type, queue: f.queue, payload: JSON.parse(f.payload || "{}") }),
    }),
  );
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <Card>
      <CardHeader icon={<CalendarPlus />} title="New schedule" action={<Button variant="ghost" size="icon" onClick={onDone}><X /></Button>} />
      <CardBody className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Name</Label>
              <Input value={f.name} onChange={set("name")} placeholder="nightly-sales-report" />
            </div>
            <div>
              <Label>Job type</Label>
              <Input value={f.type} onChange={set("type")} />
            </div>
            <div>
              <Label hint="5 or 6 fields">Cron</Label>
              <Input value={f.cron} onChange={set("cron")} className="font-mono" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Timezone</Label>
                <Input value={f.tz} onChange={set("tz")} />
              </div>
              <div>
                <Label>Queue</Label>
                <Select value={f.queue} onChange={set("queue")}>
                  <option>high</option>
                  <option>default</option>
                  <option>low</option>
                </Select>
              </div>
            </div>
          </div>
          <div>
            <Label>Payload (JSON)</Label>
            <Textarea rows={3} value={f.payload} onChange={set("payload")} />
          </div>
          {err && <p className="text-xs font-medium">{err}</p>}
          <Button
            variant="primary"
            disabled={!f.name || create.isPending}
            onClick={() =>
              create.mutate(undefined, {
                onSuccess: onDone,
                onError: (e) => setErr((e as Error).message),
              })
            }
          >
            <Plus /> Create schedule
          </Button>
        </div>
        <div className="rounded-lg border bg-surface p-4">
          <div className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">Next runs</div>
          <Preview cron={f.cron} tz={f.tz} />
        </div>
      </CardBody>
    </Card>
  );
}

export function SchedulesPage() {
  const { data, isLoading } = useSchedules();
  const [creating, setCreating] = useState(false);
  const patch = useAction(({ id, enabled }: { id: string; enabled: boolean }) => api(`/v1/schedules/${id}`, { method: "PATCH", body: JSON.stringify({ enabled }) }));
  const trigger = useAction((id: string) => api(`/v1/schedules/${id}/trigger`, { method: "POST" }));
  const del = useAction((id: string) => api(`/v1/schedules/${id}`, { method: "DELETE" }));
  const schedules = data?.schedules ?? [];

  return (
    <>
      <PageHeader
        title="Schedules"
        actions={
          <Button size="sm" variant="primary" onClick={() => setCreating(true)}>
            <Plus /> New schedule
          </Button>
        }
      />
      <Page>
        <Intro>
          Cron schedules with time zones. Each fire time can enqueue at most one job (a unique key per schedule and time), and after an outage a
          schedule fires once instead of replaying every missed run.
        </Intro>
        {creating && <CreateForm onDone={() => setCreating(false)} />}
        <Card>
          {isLoading ? (
            <div className="space-y-2 p-5">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : schedules.length === 0 ? (
            <EmptyState icon={<CalendarClock />} title="No schedules yet" description="Create one to run a job on a cron." />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th className="w-16">On</Th>
                  <Th>Schedule</Th>
                  <Th>Cron</Th>
                  <Th>Job</Th>
                  <Th>Next run</Th>
                  <Th>Last run</Th>
                  <Th className="w-28" />
                </tr>
              </thead>
              <tbody>
                {schedules.map((s) => (
                  <Tr key={s.id} className={!s.enabled ? "opacity-60" : undefined}>
                    <Td>
                      <Toggle on={s.enabled} onChange={() => patch.mutate({ id: s.id, enabled: !s.enabled })} disabled={patch.isPending} />
                    </Td>
                    <Td className="font-medium">{s.name}</Td>
                    <Td>
                      <Mono className="rounded border bg-surface px-1.5 py-0.5">{s.cron_expr}</Mono>
                      <span className="ml-2 text-xs text-muted-foreground">{s.timezone}</span>
                    </Td>
                    <Td>
                      <div className="flex items-center gap-3">
                        <span>{s.job_type}</span>
                        <QueueBadge queue={s.queue} />
                      </div>
                    </Td>
                    <Td className="tabular-nums">{s.enabled ? relTime(s.next_run_at) : <span className="text-muted-foreground">paused</span>}</Td>
                    <Td className="text-muted-foreground">{relTime(s.last_run_at)}</Td>
                    <Td>
                      <div className="flex justify-end gap-1">
                        <Button size="icon" variant="ghost" title="Run now" onClick={() => trigger.mutate(s.id)}>
                          <Play />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          title="Delete"
                          onClick={() => {
                            if (confirm(`Delete schedule "${s.name}"?`)) del.mutate(s.id);
                          }}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </Td>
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
