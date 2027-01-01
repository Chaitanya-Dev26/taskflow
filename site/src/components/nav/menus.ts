import { LINKS } from "@/lib/links";
import type { ScenarioId } from "@/lib/scenarios";
import {
  BookOpen,
  Bot,
  CalendarClock,
  CircleHelp,
  CopyCheck,
  FileInput,
  FileText,
  Gauge,
  Hammer,
  Image as ImageIcon,
  Inbox,
  LayoutDashboard,
  ListOrdered,
  Mail,
  Network,
  Plug,
  RotateCw,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

export type MenuItem = {
  icon: LucideIcon;
  title: string;
  text: string;
  href: string;
  /** Fills the live dashboard with this kind of work. */
  scenario?: ScenarioId;
  soon?: boolean;
};

export type Menu = {
  label: string;
  items: MenuItem[];
  card: { art: "crash" | "jobs" | "shop"; title: string; text: string; href: string };
};

export const MENUS: Menu[] = [
  {
    label: "Product",
    items: [
      { icon: LayoutDashboard, title: "Dashboard", text: "See every job and every attempt", href: "#dashboard" },
      { icon: RotateCw, title: "Retries", text: "Wait longer after each failure", href: "#retries" },
      { icon: CalendarClock, title: "Schedules", text: "Run jobs on a clock", href: "#schedules" },
      { icon: ListOrdered, title: "Priorities", text: "Urgent jobs go first", href: "#priorities" },
      { icon: Inbox, title: "Dead letter", text: "Failed jobs wait for a replay", href: "#dead-letter" },
      { icon: CopyCheck, title: "No duplicates", text: "Send it twice, get one job", href: "#duplicates" },
      { icon: ShieldCheck, title: "Signed requests", text: "Prove who sent the request", href: "#signed" },
      { icon: Bot, title: "MCP server", text: "Let your AI agent manage jobs", href: "#mcp", soon: true },
    ],
    card: { art: "crash", title: "Go ahead, break it", text: "Kill a worker and watch its job move to another one.", href: "#break-it" },
  },
  {
    label: "Use cases",
    items: [
      { icon: Mail, title: "Emails", text: "Welcome mails, receipts, reminders", href: "#dashboard", scenario: "emails" },
      { icon: FileText, title: "Invoices", text: "PDFs, renewals, monthly exports", href: "#dashboard", scenario: "invoices" },
      { icon: ImageIcon, title: "Images", text: "Thumbnails, uploads, clean-ups", href: "#dashboard", scenario: "images" },
      { icon: FileInput, title: "Imports", text: "Orders, stock, price lists", href: "#dashboard", scenario: "imports" },
    ],
    card: { art: "jobs", title: "See it with your kind of work", text: "Pick one, and the live dashboard fills with those jobs.", href: "#dashboard" },
  },
  {
    label: "Resources",
    items: [
      { icon: Plug, title: "Integration guide", text: "From zero to your first job", href: LINKS.integration },
      { icon: BookOpen, title: "API reference", text: "Every route and setting", href: LINKS.reference },
      { icon: Network, title: "How it works", text: "The design and the reasons", href: LINKS.design },
      { icon: Gauge, title: "Benchmarks", text: "Measured speed and recovery", href: LINKS.benchmarks },
      { icon: Hammer, title: "Crash tests", text: "TaskFlow, broken on purpose", href: LINKS.chaos },
      { icon: CircleHelp, title: "FAQ", text: "Common questions, short answers", href: "#faq" },
    ],
    card: { art: "shop", title: "A complete example", text: "A small online shop that sends its emails and invoices through TaskFlow.", href: LINKS.exampleShop },
  },
];

export const PAGES = [
  { label: "Docs", href: LINKS.integration },
  { label: "Pricing", href: "#pricing" },
];
