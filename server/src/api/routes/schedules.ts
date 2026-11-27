import { Router } from "express";
import type { SchedulesRepo } from "../../db/schedules.js";
import { nextRuns } from "../../lib/cron.js";
import { HttpError } from "../errors.js";
import { CreateScheduleBody, JobIdParams, PatchScheduleBody, PreviewQuery } from "../schemas.js";

export function schedulesRouter(schedules: SchedulesRepo): Router {
  const r = Router();
  const notFound = (id: string) => new HttpError(404, "not_found", `Schedule ${id} not found`);

  r.get("/", async (_req, res) => {
    res.json({ schedules: await schedules.list() });
  });

  // Must be registered before "/:id".
  r.get("/preview", (req, res) => {
    const q = PreviewQuery.parse(req.query);
    res.json({ cron: q.cron, timezone: q.tz, next: nextRuns(q.cron, q.tz, new Date(), q.count) });
  });

  r.post("/", async (req, res) => {
    const body = CreateScheduleBody.parse(req.body ?? {});
    const schedule = await schedules.create(body);
    res.status(201).location(`/v1/schedules/${schedule.id}`).json({ schedule });
  });

  r.get("/:id", async (req, res) => {
    const { id } = JobIdParams.parse(req.params);
    const schedule = await schedules.get(id);
    if (!schedule) throw notFound(id);
    res.json({ schedule });
  });

  r.patch("/:id", async (req, res) => {
    const { id } = JobIdParams.parse(req.params);
    const schedule = await schedules.update(id, PatchScheduleBody.parse(req.body ?? {}));
    if (!schedule) throw notFound(id);
    res.json({ schedule });
  });

  r.delete("/:id", async (req, res) => {
    const { id } = JobIdParams.parse(req.params);
    if (!(await schedules.delete(id))) throw notFound(id);
    res.status(204).end();
  });

  r.post("/:id/trigger", async (req, res) => {
    const { id } = JobIdParams.parse(req.params);
    const job = await schedules.trigger(id);
    if (!job) throw notFound(id);
    res.status(202).json({ job });
  });

  return r;
}
