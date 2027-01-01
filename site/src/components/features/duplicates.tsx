"use client";

import { cn } from "@/lib/utils";
import { Send } from "lucide-react";
import { useState } from "react";
import { Button } from "../ui/button";
import { Segmented } from "../ui/segmented";
import { FeatureCard } from "./card";

const ORDERS = [
  { value: "1042", label: "Order 1042", job: "7f3a" },
  { value: "1043", label: "Order 1043", job: "c91e" },
] as const;
type Order = (typeof ORDERS)[number]["value"];

const LINES = 5;

export function DuplicatesCard({ className }: { className?: string }) {
  const [order, setOrder] = useState<Order>("1042");
  const [sent, setSent] = useState<Order[]>([]);
  const jobs = ORDERS.filter(({ value }) => sent.includes(value));

  return (
    <FeatureCard
      id="duplicates"
      title="Send it twice, get one job"
      text="Someone clicks twice, or your app tries again after a timeout. Give a job a key, and the same key never makes a second one."
      className={className}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <Segmented label="Order" options={ORDERS} value={order} onChange={setOrder} className="h-9 [&_label]:h-full" />
        <Button size="sm" variant="primary" onClick={() => setSent([...sent, order])}>
          <Send /> Send the receipt
        </Button>
      </div>

      <div className="mt-5 grid flex-1 gap-3 sm:grid-cols-[1.35fr_1fr]">
        <div className="rounded-xl border bg-background p-4">
          <h4 className="flex justify-between text-[13px] text-subtle">
            Requests <span className="text-foreground tabular-nums">{sent.length}</span>
          </h4>
          <div role="log" className="mt-3 h-[9.5rem] overflow-hidden font-mono text-xs">
            {!sent.length && <p className="font-sans text-[13px] text-subtle">Press send a few times.</p>}
            <ol className="grid gap-2">
              {sent
                .map((key, i) => ({ key, id: i, isNew: sent.indexOf(key) === i, job: ORDERS.find((o) => o.value === key)!.job }))
                .slice(-LINES)
                .reverse()
                .map(({ key, id, isNew, job }) => (
                  <li key={id} className="appear flex items-center gap-2.5">
                    <span
                      className={cn("rounded border px-1.5 py-0.5", isNew ? "border-foreground bg-foreground text-background" : "border-border-strong text-muted-foreground")}
                    >
                      {isNew ? 202 : 200}
                    </span>
                    <span className="truncate text-muted-foreground">receipt-{key}</span>
                    <span className="ml-auto whitespace-nowrap text-subtle">{isNew ? "new job" : `still ${job}`}</span>
                  </li>
                ))}
            </ol>
          </div>
        </div>
        <div className="rounded-xl border bg-background p-4">
          <h4 className="flex justify-between text-[13px] text-subtle">
            Jobs <span className="text-foreground tabular-nums">{jobs.length}</span>
          </h4>
          <ul className="mt-3 grid gap-2">
            {jobs.map(({ value, job }) => {
              const times = sent.filter((key) => key === value).length;
              return (
                <li key={job} className="appear key rounded-lg px-3 py-2.5">
                  <span className="block truncate font-mono text-[13px]">
                    send_receipt <span className="text-subtle">{job}</span>
                  </span>
                  <span className="mt-1 block text-xs text-subtle">
                    {times === 1 ? "sent once" : `sent ${times} times`}, runs once
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </FeatureCard>
  );
}
