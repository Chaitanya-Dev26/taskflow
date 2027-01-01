import { BellRing, Brush, ChartColumn, CreditCard, DatabaseBackup, FileInput, ImageIcon, Mail, Receipt, RefreshCw, type LucideIcon } from "lucide-react";
import { CHANGE, type Moment } from "./play";

/** What TaskFlow shows at every moment of the demo. */

export type View = "all" | "failed" | "schedules";
export const VIEWS: { view: View; label: string }[] = [
  { view: "all", label: "All" },
  { view: "failed", label: "Failed today" },
  { view: "schedules", label: "Schedules" },
];

export type Row = {
  icon: LucideIcon;
  name: string;
  number?: string;
  status: "Failed" | "Running" | "Done" | "On";
  details: string;
  /** Claude just did this. */
  fresh?: boolean;
};

/** How long ago Claude's call in this scene changed something. The scenes build on each other. */
const since = (scene: number, now: Moment) => (now.scene === scene ? now.time - CHANGE : now.scene > scene ? Infinity : -Infinity);

/** Asked what failed, Claude opens the failed jobs. Asked for a report, it opens the schedules. */
export function viewAt(now: Moment): View {
  if (since(2, now) >= 0) return "schedules";
  return since(0, now) >= 0 ? "failed" : "all";
}

export function rowsAt(view: View, now: Moment): Row[] {
  if (view === "schedules") return since(2, now) >= 0 ? [REPORT, ...SCHEDULES] : SCHEDULES;
  const invoices = invoicesAt(now);
  if (view === "failed") return [...invoices, IMPORT];
  const [first, second, third, fourth] = invoices;
  const byTime = [EMAIL, first, CHARGE, second, RESIZE, third, fourth, IMPORT];
  return [...byTime.filter((row) => row.fresh), ...byTime.filter((row) => !row.fresh)];
}

const INVOICES = ["1045", "1044", "1043", "1042"];

/** The second scene runs the four invoices again, one shortly after the other. */
function invoicesAt(now: Moment): Row[] {
  return INVOICES.map((number, i) => {
    const replayed = since(1, now) - i * 150;
    const job = { icon: Receipt, name: "send_invoice", number };
    if (replayed < 0) return { ...job, status: "Failed", details: "Provider was down" };
    return { ...job, status: replayed < 800 ? "Running" : "Done", details: "Replayed by Claude", fresh: true };
  });
}

const EMAIL: Row = { icon: Mail, name: "send_email", status: "Done", details: "Welcome mail" };
const CHARGE: Row = { icon: CreditCard, name: "charge_card", status: "Done", details: "Order 2207" };
const RESIZE: Row = { icon: ImageIcon, name: "resize_image", status: "Done", details: "12 photos" };
const IMPORT: Row = { icon: FileInput, name: "import_orders", status: "Failed", details: "No “total” column" };

const REPORT: Row = { icon: ChartColumn, name: "sales_report", status: "On", details: "Every Monday at 09:00", fresh: true };
const SCHEDULES: Row[] = [
  { icon: RefreshCw, name: "sync_stock", status: "On", details: "Every 15 minutes" },
  { icon: Brush, name: "clean_up_files", status: "On", details: "Every night at 02:00" },
  { icon: CreditCard, name: "renew_plans", status: "On", details: "Every day at 06:00" },
  { icon: BellRing, name: "send_reminders", status: "On", details: "Every day at 08:00" },
  { icon: DatabaseBackup, name: "back_up_orders", status: "On", details: "Every Sunday at 03:00" },
];
