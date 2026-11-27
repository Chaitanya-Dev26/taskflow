import { Router } from "express";
import type { JobsRepo } from "../../db/jobs.js";
import { HttpError } from "../errors.js";
import { CreateJobBody, JobIdParams, ListJobsQuery, RetryBody } from "../schemas.js";

export function jobsRouter(jobs: JobsRepo): Router {
  const r = Router();

  r.post("/", async (req, res) => {
    const body = CreateJobBody.parse(req.body ?? {});
    const job = await jobs.create({
      type: body.type,
      queue: body.queue,
      payload: body.payload,
      maxAttempts: body.max_attempts,
      timeoutS: body.timeout_s,
      delayMs: body.delay_ms,
      runAt: body.run_at ? new Date(body.run_at) : undefined,
    });
    res.status(202).location(`/v1/jobs/${job.id}`).json({ job });
  });

  r.get("/", async (req, res) => {
    const q = ListJobsQuery.parse(req.query);
    const page = await jobs.list({ state: q.state, type: q.type, queue: q.queue }, q.limit, q.cursor);
    res.json({ jobs: page.items, next_cursor: page.nextCursor });
  });

  r.get("/:id", async (req, res) => {
    const { id } = JobIdParams.parse(req.params);
    const job = await jobs.get(id);
    if (!job) throw new HttpError(404, "not_found", `Job ${id} not found`);
    res.json({ job });
  });

  r.post("/:id/retry", async (req, res) => {
    const { id } = JobIdParams.parse(req.params);
    const { extra_attempts } = RetryBody.parse(req.body ?? {});
    const result = await jobs.retry(id, extra_attempts);
    if (!result.ok && result.reason === "not_found") throw new HttpError(404, "not_found", `Job ${id} not found`);
    if (!result.ok) {
      throw new HttpError(409, "invalid_state", `Only dead or cancelled jobs can be retried (job is ${result.state})`);
    }
    res.status(202).json({ job: await jobs.get(id) });
  });

  return r;
}
