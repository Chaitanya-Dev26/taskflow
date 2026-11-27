import { Router } from "express";
import type { JobsRepo } from "../../db/jobs.js";

export function workersRouter(jobs: JobsRepo): Router {
  const r = Router();
  r.get("/", async (_req, res) => {
    res.json({ workers: await jobs.listWorkers() });
  });
  return r;
}
