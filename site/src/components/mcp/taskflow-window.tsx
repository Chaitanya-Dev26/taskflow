import { cn } from "@/lib/utils";
import { useTabs } from "../ui/use-tabs";
import { Pane } from "./pane";
import type { Moment } from "./play";
import { rowsAt, viewAt, VIEWS, type Row, type View } from "./taskflow";

/** What Claude's calls change in TaskFlow, while they happen. */
export function TaskFlowWindow({ now, opened, onOpen }: { now: Moment; opened?: View; onOpen: (view: View) => void }) {
  const view = opened ?? viewAt(now);
  const active = VIEWS.findIndex((v) => v.view === view);
  const tabs = useTabs(VIEWS.length, active, (i) => onOpen(VIEWS[i].view));

  return (
    <Pane className="h-[23.25rem]">
      <div className="mt-3.5 flex h-8 shrink-0 items-center justify-between">
        <h3 className="font-display text-xl font-medium tracking-[-0.035em]">Jobs</h3>
        <div {...tabs.list} aria-label="Show" className="flex">
          {VIEWS.map(({ label }, i) => (
            <button
              key={label}
              {...tabs.tab(i)}
              className={cn("h-7 rounded-md px-2 text-xs transition-colors", i === active ? "bg-muted" : "text-subtle hover:text-foreground")}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div {...tabs.panel} className="@container relative mt-3 shrink-0">
        <span aria-hidden className="absolute inset-x-0 top-0 h-8 rounded-[10px] border bg-raised" />
        <table className="relative w-full table-fixed text-left text-xs">
          <thead className="text-subtle">
            <tr className="*:h-8 *:px-2.5 *:font-normal">
              <th className="@min-[25rem]:w-[11.5rem]">Job</th>
              <th className="w-[4.75rem]">Status</th>
              <th className="hidden @min-[25rem]:table-cell">{view === "schedules" ? "Repeats" : "Details"}</th>
            </tr>
          </thead>
          <tbody>
            {rowsAt(view, now).map((row) => (
              <JobRow key={row.name + (row.number ?? "")} {...row} />
            ))}
          </tbody>
        </table>
      </div>
    </Pane>
  );
}

const PILLS: Record<Row["status"], string> = {
  Failed: "hatch border-dashed border-border-strong text-muted-foreground",
  Running: "border-subtle",
  Done: "border-transparent bg-muted text-muted-foreground",
  On: "border-transparent bg-muted text-muted-foreground",
};

/** Narrow windows show the details below the name. */
function JobRow({ icon: Icon, name, number, status, details, fresh }: Row) {
  return (
    <tr className="appear border-b last:border-0 *:h-12 *:px-2.5 @min-[25rem]:*:h-11">
      <td className="pl-0.5!">
        <span className="flex items-center gap-2.5">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-border-strong bg-raised">
            <Icon className="size-3.5" strokeWidth={1.8} aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block truncate font-mono">
              {name} {number && <span className="text-subtle">{number}</span>}
            </span>
            <span className="block truncate text-[11px] text-subtle @min-[25rem]:hidden">{details}</span>
          </span>
        </span>
      </td>
      <td>
        <span
          className={cn(
            "inline-flex h-[22px] items-center rounded-md border px-1.5 text-[11px] font-medium transition-colors duration-300",
            PILLS[status],
            fresh && status !== "Running" && "bg-foreground text-background",
          )}
        >
          {status}
        </span>
      </td>
      <td className="hidden truncate text-muted-foreground @min-[25rem]:table-cell">{details}</td>
    </tr>
  );
}
