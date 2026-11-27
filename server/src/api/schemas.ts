import { z } from "zod";
import { QUEUES } from "../redis/keys.js";

const JOB_TYPE = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[A-Za-z0-9_.:-]+$/, "type may contain letters, digits, _ . : -");

export const JOB_STATES = ["scheduled", "queued", "running", "retrying", "succeeded", "dead", "cancelled"] as const;

export const CreateJobBody = z.object({
  type: JOB_TYPE,
  payload: z.record(z.string(), z.unknown()).default({}),
  queue: z.enum(QUEUES).default("default"),
  max_attempts: z.number().int().min(1).max(25).optional(),
  timeout_s: z.number().int().min(1).max(3600).optional(),
});
export type CreateJobBody = z.infer<typeof CreateJobBody>;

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
