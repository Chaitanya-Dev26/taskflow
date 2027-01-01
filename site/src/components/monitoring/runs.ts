/** The runs in the monitoring demo. Times are in seconds from the moment the job was sent. */

type Bar = { name: string; from: number; to: number; kind: "wait" | "ok" | "failed" };
export type State = "recovered" | "failed" | "slow" | "done";
export type Run = {
  type: string;
  about: string;
  state: State;
  took: string;
  bars: Bar[];
  log: { at: string; text: string }[];
  /** The message sent to the team, if there was a reason for one. */
  alert?: { to: string; at: string; text: string };
};

export const RUNS: Run[] = [
  {
    type: "charge_card",
    about: "order 1042",
    state: "recovered",
    took: "8.4 s",
    bars: [
      { name: "In the queue", from: 0, to: 0.2, kind: "wait" },
      { name: "First try", from: 0.2, to: 3.2, kind: "failed" },
      { name: "Waits", from: 3.2, to: 5.3, kind: "wait" },
      { name: "Second try", from: 5.3, to: 7.1, kind: "ok" },
      { name: "send_receipt", from: 7.1, to: 8.4, kind: "ok" },
    ],
    log: [
      { at: "09:14:02", text: "Started on worker-7" },
      { at: "09:14:05", text: "503 from the payment provider" },
      { at: "09:14:07", text: "Trying again" },
      { at: "09:14:09", text: "Paid €240" },
      { at: "09:14:10", text: "Receipt sent" },
    ],
    alert: { to: "#payments", at: "09:14", text: "The payment provider is slow. 3 of the last 40 charges needed a second try." },
  },
  {
    type: "import_orders",
    about: "orders-7.csv",
    state: "failed",
    took: "3.1 s",
    bars: [
      { name: "In the queue", from: 0, to: 0.1, kind: "wait" },
      { name: "Read the file", from: 0.1, to: 1.3, kind: "ok" },
      { name: "Check the rows", from: 1.3, to: 3.1, kind: "failed" },
    ],
    log: [
      { at: "09:12:40", text: "Started on worker-2" },
      { at: "09:12:41", text: "Read 18,204 rows" },
      { at: "09:12:43", text: "Column “total” is missing" },
      { at: "09:12:43", text: "Stopped. Another try can’t fix the file" },
    ],
    alert: { to: "#data", at: "09:12", text: "import_orders stopped. The column “total” is missing in orders-7.csv." },
  },
  {
    type: "monthly_report",
    about: "December",
    state: "slow",
    took: "4 min 12 s",
    bars: [
      { name: "In the queue", from: 0, to: 2, kind: "wait" },
      { name: "Load the sales", from: 2, to: 190, kind: "ok" },
      { name: "Build the PDF", from: 190, to: 238, kind: "ok" },
      { name: "Upload", from: 238, to: 252, kind: "ok" },
    ],
    log: [
      { at: "09:03:00", text: "Started on worker-4" },
      { at: "09:06:10", text: "Loaded 1.2 million sales" },
      { at: "09:06:58", text: "Built 48 pages" },
      { at: "09:07:12", text: "Uploaded december.pdf" },
    ],
    alert: { to: "#finance", at: "09:05", text: "monthly_report has been running for 2 minutes. It usually takes 40 seconds." },
  },
  {
    type: "send_newsletter",
    about: "issue 27",
    state: "done",
    took: "38 s",
    bars: [
      { name: "In the queue", from: 0, to: 4, kind: "wait" },
      { name: "Batch 1", from: 4, to: 15, kind: "ok" },
      { name: "Batch 2", from: 4, to: 22, kind: "ok" },
      { name: "Batch 3", from: 15, to: 38, kind: "ok" },
    ],
    log: [
      { at: "09:01:30", text: "Started on worker-1 and worker-5" },
      { at: "09:01:45", text: "Batch 1 sent" },
      { at: "09:01:52", text: "Batch 2 sent" },
      { at: "09:02:08", text: "Batch 3 sent, 24,000 in total" },
    ],
  },
  {
    type: "sync_stock",
    about: "warehouse 3",
    state: "done",
    took: "0.9 s",
    bars: [
      { name: "In the queue", from: 0, to: 0.05, kind: "wait" },
      { name: "Read the stock", from: 0.05, to: 0.5, kind: "ok" },
      { name: "Update the shop", from: 0.5, to: 0.9, kind: "ok" },
    ],
    log: [
      { at: "09:00:11", text: "Started on worker-3" },
      { at: "09:00:12", text: "312 products updated" },
    ],
  },
  {
    type: "book_courier",
    about: "order 1038",
    state: "failed",
    took: "16 s",
    bars: [
      { name: "First try", from: 0, to: 2, kind: "failed" },
      { name: "Waits", from: 2, to: 4.4, kind: "wait" },
      { name: "Second try", from: 4.4, to: 6.4, kind: "failed" },
      { name: "Waits longer", from: 6.4, to: 14, kind: "wait" },
      { name: "Third try", from: 14, to: 16, kind: "failed" },
    ],
    log: [
      { at: "08:58:20", text: "Started on worker-6" },
      { at: "08:58:22", text: "The courier did not answer" },
      { at: "08:58:26", text: "Second try, still no answer" },
      { at: "08:58:36", text: "Third try, still no answer" },
      { at: "08:58:36", text: "Kept safe until you replay it" },
    ],
    alert: { to: "#shipping", at: "08:58", text: "book_courier failed three times. Replay it when the courier is back." },
  },
  {
    type: "resize_image",
    about: "photo-512.jpg",
    state: "done",
    took: "0.6 s",
    bars: [
      { name: "In the queue", from: 0, to: 0.05, kind: "wait" },
      { name: "Large", from: 0.05, to: 0.6, kind: "ok" },
      { name: "Medium", from: 0.05, to: 0.4, kind: "ok" },
      { name: "Small", from: 0.05, to: 0.25, kind: "ok" },
    ],
    log: [
      { at: "08:57:03", text: "Started on worker-1" },
      { at: "08:57:04", text: "Saved three sizes" },
    ],
  },
];
