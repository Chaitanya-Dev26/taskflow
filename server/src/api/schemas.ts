import { z } from "zod";
import { QUEUES } from "../redis/keys.js";

export const JOB_TYPE = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[A-Za-z0-9_.:-]+$/, "type may contain letters, digits, _ . : -");

export const JOB_STATES = ["scheduled", "queued", "running", "retrying", "succeeded", "dead", "cancelled"] as const;

const HTTP_URL = z
  .url({ protocol: /^https?$/ })
  .max(2048);

const MAX_DELAY_MS = 365 * 24 * 3600 * 1000;

const MAX_PAYLOAD_DEPTH = 200;

/** Goes level by level: a recursive check would itself run out of stack. */
function isNestedWithin(value: unknown, maxDepth: number): boolean {
  let level = [value];
  for (let depth = 0; depth <= maxDepth; depth++) {
    level = level.flatMap((v) => (typeof v === "object" && v !== null ? Object.values(v) : []));
    if (level.length === 0) return true;
  }
  return false;
}

const PAYLOAD = z
  .record(z.string(), z.unknown())
  .refine((p) => isNestedWithin(p, MAX_PAYLOAD_DEPTH), {
    message: `payload may be nested at most ${MAX_PAYLOAD_DEPTH} levels deep`,
  });

export const CreateJobBody = z
  .object({
    type: JOB_TYPE,
    payload: PAYLOAD.default({}),
    queue: z.enum(QUEUES).default("default"),
    max_attempts: z.number().int().min(1).max(25).optional(),
    timeout_s: z.number().int().min(1).max(3600).optional(),
    /** Run after this many milliseconds. */
    delay_ms: z.number().int().min(0).max(MAX_DELAY_MS).optional(),
    /** Run at (or after) this ISO-8601 timestamp, e.g. 2026-12-01T09:00:00Z. */
    run_at: z.iso.datetime({ offset: true }).optional(),
    /** HTTP target mode: TaskFlow POSTs the job (signed) to this URL instead of a Python handler. */
    target_url: HTTP_URL.optional(),
    /** TaskFlow POSTs the final result (signed) here when the job finishes. */
    callback_url: HTTP_URL.optional(),
  })
  .refine((b) => !(b.delay_ms !== undefined && b.run_at !== undefined), {
    message: "Use either delay_ms or run_at, not both",
    path: ["run_at"],
  });
export type CreateJobBody = z.infer<typeof CreateJobBody>;

/** Client-supplied idempotency key. The `sched:` prefix is reserved for the cron scheduler. */
export const IdempotencyKeyHeader = z
  .string()
  .min(1)
  .max(200)
  .refine((k) => !k.startsWith("sched:"), { message: 'Idempotency-Key may not start with "sched:" (reserved)' })
  .optional();

export const JobIdParams = z.object({ id: z.uuid() });

export const ListJobsQuery = z.object({
  state: z.enum(JOB_STATES).optional(),
  type: JOB_TYPE.optional(),
  queue: z.enum(QUEUES).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().max(80).optional(),
});

export const RetryBody = z.object({
  extra_attempts: z.number().int().min(1).max(25).default(1),
});

export const ReplayBody = z.object({
  type: JOB_TYPE.optional(),
  queue: z.enum(QUEUES).optional(),
  limit: z.number().int().min(1).max(1000).default(100),
  extra_attempts: z.number().int().min(1).max(25).default(1),
});

const SCHEDULE_NAME = z.string().min(1).max(100);
const CRON = z.string().min(9).max(120);
const TIMEZONE = z.string().min(1).max(64);

export const CreateScheduleBody = z.object({
  name: SCHEDULE_NAME,
  cron_expr: CRON,
  timezone: TIMEZONE.default("UTC"),
  job_type: JOB_TYPE,
  payload: PAYLOAD.default({}),
  queue: z.enum(QUEUES).default("default"),
  max_attempts: z.number().int().min(1).max(25).nullish(),
  timeout_s: z.number().int().min(1).max(3600).nullish(),
  target_url: HTTP_URL.nullish(),
  enabled: z.boolean().default(true),
});

export const PatchScheduleBody = z
  .object({
    name: SCHEDULE_NAME,
    cron_expr: CRON,
    timezone: TIMEZONE,
    job_type: JOB_TYPE,
    payload: PAYLOAD,
    queue: z.enum(QUEUES),
    max_attempts: z.number().int().min(1).max(25).nullable(),
    timeout_s: z.number().int().min(1).max(3600).nullable(),
    target_url: HTTP_URL.nullable(),
    enabled: z.boolean(),
  })
  .partial()
  .refine((b) => Object.keys(b).length > 0, { message: "Provide at least one field to update" });

export const PreviewQuery = z.object({
  cron: CRON,
  tz: TIMEZONE.default("UTC"),
  count: z.coerce.number().int().min(1).max(20).default(5),
});

export const QueueParams = z.object({ name: z.enum(QUEUES) });

export const TargetParams = z.object({ job_type: JOB_TYPE });
export const PutTargetBody = z.object({
  url: HTTP_URL,
  timeout_s: z.number().int().min(1).max(900).default(30),
  enabled: z.boolean().default(true),
});

export const StatsQuery = z.object({
  window_min: z.coerce.number().int().min(5).max(1440).default(60),
});
