import { nextRuns } from "@/lib/schedule";

/**
 * The MCP server doesn't exist yet. These scenes only use what the API can already do:
 * GET /v1/dead-letter, POST /v1/dead-letter/replay (by type) and POST /v1/schedules.
 */

export type RowState = "dead" | "running" | "succeeded" | "active";
export type Row = { name: string; detail: string; state: RowState };

export type Scene = {
  prompt: string;
  /** What the agent calls, as the visitor sees it. */
  tool: string;
  input: string;
  answer: string;
  view: { title: string; before: Row[]; after: Row[] };
};

const invoice = (id: string, state: RowState): Row => ({ name: "make_invoice", detail: `${id}: payment provider was down`, state });
const importJob: Row = { name: "import_orders", detail: 'orders-7.csv: column "total" is missing', state: "dead" };
const failed = [invoice("INV-1042", "dead"), invoice("INV-1043", "dead"), importJob];

const monday = (now: number) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(
    nextRuns({ repeat: "mondays", hour: 9, timeZone: "UTC" }, now, 1)[0],
  );

export const scenes = (now: number): Scene[] => [
  {
    prompt: "What failed today?",
    tool: "list_dead_letter",
    input: "{}",
    answer: "Three jobs. Two invoices failed because the payment provider was down, and one import has a file without a “total” column.",
    view: { title: "Dead letter", before: [], after: failed },
  },
  {
    prompt: "Replay the failed invoices",
    tool: "replay_dead_letter",
    input: '{ "type": "make_invoice" }',
    answer: "Done. Both invoices went through this time. The import is still waiting, because its file needs fixing first.",
    view: {
      title: "Dead letter",
      before: failed,
      after: [
        { name: "make_invoice", detail: "INV-1042", state: "succeeded" },
        { name: "make_invoice", detail: "INV-1043", state: "succeeded" },
        importJob,
      ],
    },
  },
  {
    prompt: "Send the sales report every Monday at 9",
    tool: "create_schedule",
    input: '{ "type": "sales_report", "cron": "0 9 * * 1" }',
    answer: `It's on the schedule. The first report goes out on ${monday(now)}, at 09:00.`,
    view: {
      title: "Schedules",
      before: [{ name: "clean_up_files", detail: "Every night at 02:00", state: "active" }],
      after: [
        { name: "sales_report", detail: "Every Monday at 09:00", state: "active" },
        { name: "clean_up_files", detail: "Every night at 02:00", state: "active" },
      ],
    },
  },
];
