import type { ScenarioId } from "@/lib/scenarios";
import {
  Activity,
  CalendarClock,
  ChartNoAxesColumn,
  CodeXml,
  CreditCard,
  FileInput,
  Gauge,
  Image as ImageIcon,
  LifeBuoy,
  ListOrdered,
  Mail,
  MessageSquareText,
  RotateCw,
  Scale,
  ShieldCheck,
  Workflow,
  type LucideIcon,
} from "lucide-react";

export type MenuItem = {
  icon: LucideIcon;
  title: string;
  text: string;
  href: string;
  /** Fills the live dashboard with this kind of work. */
  scenario?: ScenarioId;
};

export type Menu = {
  label: string;
  /** Eight of them: the first four fill the left column, the rest the right one. */
  items: MenuItem[];
  card: { art: "crash" | "jobs"; title: string; text: string; href: string };
};

export const MENUS: Menu[] = [
  {
    label: "Product",
    items: [
      { icon: ListOrdered, title: "Queues", text: "Urgent work goes first", href: "/#queues" },
      { icon: RotateCw, title: "Retries", text: "Failed jobs try again by themselves", href: "/#retries" },
      { icon: CalendarClock, title: "Schedules", text: "On time, in every time zone", href: "/#schedules" },
      { icon: Scale, title: "Limits", text: "A fair share for every customer", href: "/#limits" },
      { icon: ChartNoAxesColumn, title: "Scaling", text: "As many workers as you need", href: "/#scaling" },
      { icon: Workflow, title: "Workflows", text: "Big jobs in steps, with approvals", href: "/#workflows" },
      { icon: Activity, title: "Monitoring", text: "Timelines, logs and alerts", href: "/#monitoring" },
      { icon: MessageSquareText, title: "MCP", text: "Run your jobs by asking", href: "/#mcp" },
    ],
    card: { art: "crash", title: "Go ahead, break it", text: "Switch off a server and watch its work move on.", href: "/#break-it" },
  },
  {
    label: "Solutions",
    items: [
      { icon: Mail, title: "Emails", text: "Receipts, reminders, newsletters", href: "/#dashboard", scenario: "emails" },
      { icon: CreditCard, title: "Payments", text: "Charges, invoices, renewals", href: "/#dashboard", scenario: "payments" },
      { icon: ImageIcon, title: "Media", text: "Thumbnails, uploads, clean-ups", href: "/#dashboard", scenario: "media" },
      { icon: FileInput, title: "Imports", text: "Orders, stock, price lists", href: "/#dashboard", scenario: "imports" },
      { icon: CodeXml, title: "For developers", text: "A few lines in your own language", href: "/#integrate" },
      { icon: Gauge, title: "For operations", text: "See what failed, and why", href: "/#monitoring" },
      { icon: LifeBuoy, title: "For support", text: "Fix a failed job in one click", href: "/#replay" },
      { icon: ShieldCheck, title: "For security", text: "Roles, sign-on and an audit log", href: "/#enterprise" },
    ],
    card: {
      art: "jobs",
      title: "See it with your kind of work",
      text: "Fill the live dashboard with emails, payments, media or imports.",
      href: "/#dashboard",
    },
  },
];

export const PAGES = [
  { label: "Enterprise", href: "/#enterprise" },
  { label: "Docs", href: "/docs" },
  { label: "Pricing", href: "/pricing" },
];
