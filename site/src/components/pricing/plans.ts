import { SIGN_UP } from "../../lib/accounts.ts";

/** Prices and amounts are placeholders until they are decided. */

export const PLANS = ["Free", "Pro", "Business", "Enterprise"] as const;
export type Plan = (typeof PLANS)[number];

export const DETAILS: Record<Plan, { price: string; per?: string; text: string; jobs: number; points: string[]; button: { label: string; href: string } }> = {
  Free: {
    price: "$0",
    text: "For a first try.",
    jobs: 50_000,
    points: ["50,000 jobs a month", "5 jobs at once", "Logs for one day"],
    button: { label: "Start free", href: SIGN_UP },
  },
  Pro: {
    price: "$49",
    per: "a month",
    text: "For a product with customers.",
    jobs: 1_000_000,
    points: ["1 million jobs a month", "50 jobs at once", "Logs for 14 days", "Alerts and limits"],
    button: { label: "Start with Pro", href: SIGN_UP },
  },
  Business: {
    price: "$299",
    per: "a month",
    text: "For a growing company.",
    jobs: 10_000_000,
    points: ["10 million jobs a month", "500 jobs at once", "Logs for 90 days", "Single sign-on, roles, audit log"],
    button: { label: "Start with Business", href: SIGN_UP },
  },
  Enterprise: {
    price: "Let’s talk",
    text: "For your cloud and your rules.",
    jobs: Infinity,
    points: ["As many jobs as you need", "Your own cloud and keys", "Private network", "Support, day and night"],
    button: { label: "Talk to sales", href: "/contact" },
  },
};

/** Where the slider stops, in jobs a month. */
export const STOPS = [10_000, 50_000, 250_000, 1_000_000, 3_000_000, 10_000_000, 50_000_000, 250_000_000];

/** The first plan that has room for this many jobs. */
export const planFor = (jobs: number): Plan => PLANS.find((plan) => jobs <= DETAILS[plan].jobs)!;

type Value = string | boolean;
/** One value for each plan, in the same order as PLANS. */
export const COMPARISON: { title: string; rows: { name: string; values: [Value, Value, Value, Value] }[] }[] = [
  {
    title: "Jobs",
    rows: [
      { name: "Jobs a month", values: ["50,000", "1 million", "10 million", "Unlimited"] },
      { name: "Jobs at once", values: ["5", "50", "500", "Unlimited"] },
      { name: "Retries, replays and schedules", values: [true, true, true, true] },
      { name: "Workflows and approvals", values: [true, true, true, true] },
      { name: "Limits for each customer", values: [false, true, true, true] },
      { name: "Automatic scaling", values: [false, true, true, true] },
    ],
  },
  {
    title: "Monitoring",
    rows: [
      { name: "Timelines and logs", values: ["1 day", "14 days", "90 days", "As long as you need"] },
      { name: "Alerts", values: [false, true, true, true] },
      { name: "MCP server", values: [true, true, true, true] },
    ],
  },
  {
    title: "Security",
    rows: [
      { name: "Single sign-on", values: [false, false, true, true] },
      { name: "Roles and audit log", values: [false, false, true, true] },
      { name: "Choice of region", values: [false, false, true, true] },
      { name: "Your own cloud and keys", values: [false, false, false, true] },
      { name: "Private network", values: [false, false, false, true] },
    ],
  },
  {
    title: "Support",
    rows: [{ name: "Answers", values: ["In the community", "In one day", "In four hours", "Day and night"] }],
  },
];
