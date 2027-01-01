import type { Queue } from "./rules.ts";

export type Payload = Record<string, string | number>;

type JobKind = {
  type: string;
  queue: Queue;
  /** Shown when an attempt fails. Never a PermanentError: TaskFlow wouldn't try that job again. */
  error: string;
  /** Sample input, built from a random whole number between 100 and 999. */
  payload: (n: number) => Payload;
};

/** Sample work for the live demos, one set per use case. */
export const SCENARIOS = {
  emails: {
    label: "Emails",
    jobs: [
      { type: "send_welcome_email", queue: "high", error: "TimeoutError: mail server did not answer within 5 s", payload: (n) => ({ userId: 4000 + n }) },
      { type: "send_receipt", queue: "high", error: "ConnectionError: mail server closed the connection", payload: (n) => ({ orderId: 1000 + n }) },
      { type: "send_reminder", queue: "default", error: "HTTP 503: mail server is down for maintenance", payload: (n) => ({ cartId: `c-${n}` }) },
      { type: "send_newsletter", queue: "low", error: "HTTP 429: too many emails, slow down", payload: (n) => ({ issue: 27, batch: n }) },
    ],
  },
  invoices: {
    label: "Invoices",
    jobs: [
      { type: "generate_invoice", queue: "default", error: "TimeoutError: PDF service did not answer within 5 s", payload: (n) => ({ orderId: 1000 + n }) },
      { type: "email_invoice", queue: "high", error: "ConnectionError: mail server closed the connection", payload: (n) => ({ invoiceId: `INV-${n}` }) },
      { type: "renew_subscription", queue: "high", error: "HTTP 503: payment provider is down", payload: (n) => ({ subscriptionId: `sub_${n}` }) },
      { type: "export_ledger", queue: "low", error: "TimeoutError: report query took longer than 60 s", payload: (n) => ({ year: 2026, month: 1 + (n % 12) }) },
    ],
  },
  images: {
    label: "Images",
    jobs: [
      { type: "resize_image", queue: "default", error: "TimeoutError: file storage did not answer within 5 s", payload: (n) => ({ file: `photo-${n}.jpg`, width: 1200 }) },
      { type: "make_thumbnail", queue: "high", error: "ConnectionError: file storage closed the connection", payload: (n) => ({ file: `photo-${n}.jpg` }) },
      { type: "scan_upload", queue: "high", error: "HTTP 503: virus scanner is busy", payload: (n) => ({ file: `upload-${n}.zip` }) },
      { type: "remove_old_files", queue: "low", error: "ConnectionError: file storage closed the connection", payload: (n) => ({ olderThanDays: 30, folder: `f-${n}` }) },
    ],
  },
  imports: {
    label: "Imports",
    jobs: [
      { type: "import_orders", queue: "default", error: "ConnectionError: database closed the connection", payload: (n) => ({ file: `orders-${n}.csv` }) },
      { type: "sync_stock", queue: "high", error: "TimeoutError: warehouse API did not answer within 5 s", payload: (n) => ({ warehouse: `W-${n}` }) },
      { type: "import_contacts", queue: "default", error: "HTTP 429: CRM rate limit reached", payload: (n) => ({ file: `contacts-${n}.csv` }) },
      { type: "refresh_prices", queue: "low", error: "ConnectionError: supplier closed the connection", payload: (n) => ({ supplier: `S-${n}` }) },
    ],
  },
} satisfies Record<string, { label: string; jobs: JobKind[] }>;

export type ScenarioId = keyof typeof SCENARIOS;

/** For the crash demo: a mix in one queue, so the line in Redis moves in order. */
const CRASH_JOBS: JobKind[] = ["send_email", "make_invoice", "resize_image", "sync_stock", "build_report"].map((type) => ({
  type,
  queue: "default",
  error: "",
  payload: () => ({}),
}));

export type Work = ScenarioId | "crash";
export const jobsFor = (work: Work): JobKind[] => (work === "crash" ? CRASH_JOBS : SCENARIOS[work].jobs);
