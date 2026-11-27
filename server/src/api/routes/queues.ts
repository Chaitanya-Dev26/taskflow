import { Router } from "express";
import type { QueuesRepo } from "../../db/queues.js";
import { QueueParams } from "../schemas.js";

export function queuesRouter(queues: QueuesRepo): Router {
  const r = Router();

  r.get("/", async (_req, res) => {
    res.json({ queues: await queues.stats() });
  });

  for (const action of ["pause", "resume"] as const) {
    r.post(`/:name/${action}`, async (req, res) => {
      const { name } = QueueParams.parse(req.params);
      await queues.setPaused(name, action === "pause");
      res.json({ queue: name, paused: action === "pause" });
    });
  }

  return r;
}
