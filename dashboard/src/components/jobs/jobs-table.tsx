"use client";

import { QueueBadge, StateBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Mono, Skeleton } from "@/components/ui/misc";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { duration, relTime, shortId } from "@/lib/format";
import type { Job } from "@/lib/types";
import { ChevronLeft, ChevronRight, Inbox } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

function Attempts({ job }: { job: Job }) {
  const max = job.max_attempts ?? Math.max(job.attempts, 3);
  return (
    <div className="flex items-center gap-2">
      <div className="flex gap-[3px]">
        {Array.from({ length: Math.min(max, 10) }, (_, i) => (
          <span
            key={i}
            className={
              i < job.attempts
                ? i === job.attempts - 1 && job.state === "succeeded"
                  ? "size-1.5 rounded-full bg-foreground"
                  : "size-1.5 rounded-full bg-subtle"
                : "size-1.5 rounded-full border border-border"
            }
          />
        ))}
      </div>
      <span className="text-xs tabular-nums text-muted-foreground">
        {job.attempts}/{max}
      </span>
    </div>
  );
}

export function JobsTable({
  jobs,
  loading,
  empty,
  page,
  hasNext,
  onPrev,
  onNext,
  rowExtra,
}: {
  jobs: Job[] | undefined;
  loading: boolean;
  empty: ReactNode;
  page: number;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  rowExtra?: (j: Job) => ReactNode;
}) {
  const router = useRouter();
  if (loading && !jobs) {
    return (
      <div className="space-y-2 p-5">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-9" />
        ))}
      </div>
    );
  }
  if (!jobs?.length) return <>{empty ?? <EmptyState icon={<Inbox />} title="No jobs match" />}</>;
  return (
    <>
      <Table>
        <thead>
          <tr>
            <Th className="w-32">State</Th>
            <Th>Job</Th>
            <Th>Queue</Th>
            <Th>Attempts</Th>
            <Th>Created</Th>
            <Th>Duration</Th>
            <Th>Error / result</Th>
            {rowExtra && <Th className="w-24" />}
          </tr>
        </thead>
        <tbody>
          {jobs.map((j) => (
            <Tr key={j.id} className="cursor-pointer" onClick={() => router.push(`/jobs/${j.id}`)}>
              <Td>
                <StateBadge state={j.state} />
              </Td>
              <Td>
                <div className="font-medium">{j.type}</div>
                <Mono className="text-subtle">{shortId(j.id)}</Mono>
              </Td>
              <Td>
                <QueueBadge queue={j.queue} />
              </Td>
              <Td>
                <Attempts job={j} />
              </Td>
              <Td className="whitespace-nowrap text-muted-foreground">{relTime(j.created_at)}</Td>
              <Td className="tabular-nums text-muted-foreground">
                {j.started_at && j.finished_at ? duration(new Date(j.finished_at).getTime() - new Date(j.started_at).getTime()) : "—"}
              </Td>
              <Td className="max-w-xs truncate text-xs text-muted-foreground">
                {j.last_error ? <span className="text-foreground/80">{j.last_error}</span> : j.result ? <Mono>{JSON.stringify(j.result)}</Mono> : "—"}
              </Td>
              {rowExtra && <Td onClick={(e) => e.stopPropagation()}>{rowExtra(j)}</Td>}
            </Tr>
          ))}
        </tbody>
      </Table>
      <div className="flex items-center justify-between border-t px-5 py-3 text-xs text-muted-foreground">
        <span>Page {page + 1}</span>
        <div className="flex gap-2">
          <Button size="sm" onClick={onPrev} disabled={page === 0}>
            <ChevronLeft /> Newer
          </Button>
          <Button size="sm" onClick={onNext} disabled={!hasNext}>
            Older <ChevronRight />
          </Button>
        </div>
      </div>
    </>
  );
}
