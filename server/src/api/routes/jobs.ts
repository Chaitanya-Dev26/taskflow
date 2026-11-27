import { Router } from "express";
import type { JobsRepo } from "../../db/jobs.js";
import { HttpError } from "../errors.js";
import { CreateJobBody, JobIdParams } from "../schemas.js";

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
    });
    res.status(202).location(`/v1/jobs/${job.id}`).json({ job });
  });

  r.get("/:id", async (req, res) => {
    const { id } = JobIdParams.parse(req.params);
    const job = await jobs.get(id);
    if (!job) throw new HttpError(404, "not_found", `Job ${id} not found`);
    res.json({ job });
  });

  return r;
}
