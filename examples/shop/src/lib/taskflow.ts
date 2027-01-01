import { TaskFlowClient } from "@taskflow/client";

/**
 * The ONE place the shop configures TaskFlow. Everything else calls `taskflow.*`.
 * Needs only: where TaskFlow is, an API key to submit jobs, and the signing secret to verify
 * requests that TaskFlow sends back to us (HTTP-target dispatches and result callbacks).
 */
export const taskflow = new TaskFlowClient({
  baseUrl: process.env.TASKFLOW_URL ?? "http://localhost:8080",
  apiKey: process.env.TASKFLOW_API_KEY ?? "dev-secret-key",
});

export const SIGNING_SECRET = process.env.TASKFLOW_SIGNING_SECRET ?? "dev-signing-secret-change-me";

/** Base URL at which TaskFlow's workers/coordinator can reach this shop. */
export const SHOP_PUBLIC_URL = process.env.SHOP_PUBLIC_URL ?? "http://localhost:3200";

/** Where humans open the TaskFlow dashboard (links from the shop UI). */
export const DASHBOARD_URL = process.env.TASKFLOW_DASHBOARD_URL ?? "http://localhost:3100/dashboard";
