"use client";

import { Intro, Page, PageHeader } from "@/components/shell/topbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { CopyButton, EmptyState, Mono, Skeleton } from "@/components/ui/misc";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { api, useAction, useTargets } from "@/lib/api";
import { relTime } from "@/lib/format";
import type { Target } from "@/lib/types";
import { KeyRound, Plus, ShieldCheck, Trash2, Webhook } from "lucide-react";
import { useState } from "react";

function SecretReveal({ secret, onClose }: { secret: string; onClose: () => void }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-foreground bg-card px-4 py-3 shadow-card">
      <KeyRound className="mt-0.5 size-4" />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium">Signing secret: copy it now, it won&apos;t be shown again</div>
        <div className="mt-1.5 flex items-center gap-1 rounded-md border bg-surface px-2 py-1">
          <Mono className="truncate">{secret}</Mono>
          <CopyButton value={secret} />
        </div>
      </div>
      <Button size="sm" variant="ghost" onClick={onClose}>
        Done
      </Button>
    </div>
  );
}

export function TargetsPage() {
  const { data, isLoading } = useTargets();
  const [type, setType] = useState("");
  const [url, setUrl] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const put = useAction(() => api<{ target: Target }>(`/v1/targets/${encodeURIComponent(type)}`, { method: "PUT", body: JSON.stringify({ url }) }));
  const rotate = useAction((t: string) => api<{ target: Target }>(`/v1/targets/${encodeURIComponent(t)}/rotate-secret`, { method: "POST" }));
  const del = useAction((t: string) => api(`/v1/targets/${encodeURIComponent(t)}`, { method: "DELETE" }));
  const targets = data?.targets ?? [];

  return (
    <>
      <PageHeader title="HTTP targets" />
      <Page>
        <Intro>
          Route a job type to an endpoint in your own app, in any language or on serverless. TaskFlow POSTs each job with an HMAC signature. Return
          2xx for success, 429/5xx to retry with backoff, or any other 4xx to fail permanently.
        </Intro>
        {secret && <SecretReveal secret={secret} onClose={() => setSecret(null)} />}
        <Card>
          <CardHeader icon={<Plus />} title="Register a target" />
          <CardBody className="flex flex-wrap items-end gap-3">
            <div className="w-48">
              <Label>Job type</Label>
              <Input value={type} onChange={(e) => setType(e.target.value)} placeholder="make_invoice" />
            </div>
            <div className="min-w-64 flex-1">
              <Label>Endpoint URL</Label>
              <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://shop.example.com/api/jobs/invoice" className="font-mono text-xs" />
            </div>
            <Button
              variant="primary"
              disabled={!type || !url || put.isPending}
              onClick={() =>
                put.mutate(undefined, {
                  onSuccess: (r) => {
                    if (r.target.secret) setSecret(r.target.secret);
                    setType("");
                    setUrl("");
                    setErr(null);
                  },
                  onError: (e) => setErr((e as Error).message),
                })
              }
            >
              <Webhook /> Save target
            </Button>
            {err && <p className="w-full text-xs font-medium">{err}</p>}
          </CardBody>
        </Card>
        <Card>
          {isLoading ? (
            <div className="p-5">
              <Skeleton className="h-10" />
            </div>
          ) : targets.length === 0 ? (
            <EmptyState icon={<Webhook />} title="No HTTP targets" description="Jobs run on Python workers until you register a target for their type." />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Job type</Th>
                  <Th>Endpoint</Th>
                  <Th>Timeout</Th>
                  <Th>Status</Th>
                  <Th>Updated</Th>
                  <Th className="w-40" />
                </tr>
              </thead>
              <tbody>
                {targets.map((t) => (
                  <Tr key={t.job_type}>
                    <Td className="font-medium">{t.job_type}</Td>
                    <Td>
                      <Mono className="text-muted-foreground">{t.url}</Mono>
                    </Td>
                    <Td className="tabular-nums">{t.timeout_s}s</Td>
                    <Td>
                      <Badge className={t.enabled ? "bg-muted border-transparent" : "text-muted-foreground"}>
                        <ShieldCheck /> {t.enabled ? "Signed · active" : "Disabled"}
                      </Badge>
                    </Td>
                    <Td className="text-muted-foreground">{relTime(t.updated_at)}</Td>
                    <Td>
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={() => rotate.mutate(t.job_type, { onSuccess: (r) => r.target.secret && setSecret(r.target.secret) })}>
                          <KeyRound /> Rotate
                        </Button>
                        <Button size="icon" variant="ghost" title="Delete" onClick={() => confirm(`Remove target for "${t.job_type}"?`) && del.mutate(t.job_type)}>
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
