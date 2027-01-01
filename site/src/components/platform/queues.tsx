import { cn } from "@/lib/utils";
import type { CSSProperties } from "react";

const LANES = [
  { name: "high", jobs: ["charge_card", "send_code", "refund_card", "book_courier"], speed: "15s", look: "border-foreground bg-foreground text-background" },
  { name: "default", jobs: ["send_receipt", "sync_stock", "send_invoice", "resize_image"], speed: "40s", look: "border-border-strong bg-muted" },
  { name: "low", jobs: ["send_newsletter", "clean_up_files", "export_ledger"], speed: "95s", look: "text-subtle" },
];

/** Three lanes of jobs on their way to the workers. The urgent ones overtake the rest. */
export function Queues() {
  return (
    <div aria-hidden className="flex h-full flex-col justify-center">
      {LANES.map(({ name, jobs, speed, look }) => (
        <div key={name} className="flex h-[4.75rem] items-center border-b first:border-t">
          <span className="w-[7.25rem] shrink-0 pl-5 font-mono text-xs text-subtle sm:pl-10">{name}</span>
          <div className="min-w-0 flex-1 overflow-hidden border-l py-4 [mask-image:linear-gradient(90deg,transparent,black_9%,black_93%,transparent)]">
            {/* Two equal halves: when the second has moved in, the first takes its place again. */}
            <div className="stream flex w-max" style={{ "--speed": speed } as CSSProperties}>
              {[...jobs, ...jobs].map((job, i) => (
                <span key={i} className={cn("mr-2 flex h-9 items-center rounded-lg border px-3 font-mono text-xs", look)}>
                  {job}
                </span>
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
