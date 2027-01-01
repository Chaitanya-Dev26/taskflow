import path from "node:path";
import { z } from "zod";

const EnvSchema = z.object({
  NODE_ENV: z.string().default("development"),
  DATABASE_URL: z.string().default("postgres://taskflow:taskflow@localhost:55432/taskflow"),
  REDIS_URL: z.string().default("redis://localhost:56379"),
  TASKFLOW_API_KEY: z.string().min(8).default("dev-secret-key"),
  PORT: z.coerce.number().int().positive().default(8080),
  LOG_LEVEL: z.string().default("info"),
  LUA_DIR: z.string().default(path.resolve(process.cwd(), "../lua")),
  RELAY_POLL_MS: z.coerce.number().int().positive().default(500),
  RELAY_BATCH_SIZE: z.coerce.number().int().positive().default(500),
  PROMOTER_INTERVAL_MS: z.coerce.number().int().positive().default(200),
  REAPER_INTERVAL_MS: z.coerce.number().int().positive().default(5000),
  SCHEDULER_INTERVAL_MS: z.coerce.number().int().positive().default(1000),
  LEADER_RETRY_MS: z.coerce.number().int().positive().default(2000),
  EPOCH_CHECK_MS: z.coerce.number().int().positive().default(1000),
  STALE_RUNNING_AFTER_S: z.coerce.number().int().positive().default(60),
  RECONCILE_INTERVAL_MS: z.coerce.number().int().positive().default(300_000),
  RECONCILE_AFTER_S: z.coerce.number().int().positive().default(600),
  WORKER_RETENTION_H: z.coerce.number().int().positive().default(24),
  /** HMAC key for signing callbacks and ad-hoc target_url dispatches. */
  TASKFLOW_SIGNING_SECRET: z.string().min(16).default("dev-signing-secret-change-me"),
  /** Allow callbacks/targets on private networks (local dev, docker networks). */
  ALLOW_PRIVATE_TARGETS: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  /** AI agents that connect to /mcp may look at jobs but change nothing. */
  MCP_READ_ONLY: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  CALLBACK_INTERVAL_MS: z.coerce.number().int().positive().default(1000),
  CALLBACK_MAX_ATTEMPTS: z.coerce.number().int().positive().default(10),
  /** The coordinator has no HTTP API; it serves /metrics on this port. 0 disables. */
  COORDINATOR_METRICS_PORT: z.coerce.number().int().min(0).default(9464),
});

export type Config = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return EnvSchema.parse(env);
}
