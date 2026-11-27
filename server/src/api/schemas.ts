import { z } from "zod";
import { QUEUES } from "../redis/keys.js";

export const CreateJobBody = z.object({
  type: z.string().min(1).max(100).regex(/^[A-Za-z0-9_.:-]+$/, "type may contain letters, digits, _ . : -"),
  payload: z.record(z.string(), z.unknown()).default({}),
  queue: z.enum(QUEUES).default("default"),
  max_attempts: z.number().int().min(1).max(25).optional(),
  timeout_s: z.number().int().min(1).max(3600).optional(),
});
export type CreateJobBody = z.infer<typeof CreateJobBody>;

export const JobIdParams = z.object({ id: z.uuid() });
