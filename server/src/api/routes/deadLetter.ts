import { Router } from "express";
import type { JobsRepo } from "../../db/jobs.js";
import { ListJobsQuery, ReplayBody } from "../schemas.js";

export function deadLetterRouter(jobs: JobsRepo): Router {
  const r = Router();

  r.get("/", async (req, res) => {
    const q = ListJobsQuery.omit({ state: true }).parse(req.query);
    const page = await jobs.list({ state: "dead", type: q.type, queue: q.queue }, q.limit, q.cursor);
    res.json({ jobs: page.items, next_cursor: page.nextCursor });
  });

  r.post("/replay", async (req, res) => {
    const body = ReplayBody.parse(req.body ?? {});
    const replayed = await jobs.replayDead({ type: body.type, queue: body.queue }, body.limit, body.extra_attempts);
    res.status(202).json({ replayed: replayed.length });
  });

  return r;
}
