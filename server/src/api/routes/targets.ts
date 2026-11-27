import { Router } from "express";
import type { TargetsRepo } from "../../db/targets.js";
import { HttpError } from "../errors.js";
import { PutTargetBody, TargetParams } from "../schemas.js";

/** HTTP target registry: route a job type to an endpoint in the customer's own app. */
export function targetsRouter(targets: TargetsRepo): Router {
  const r = Router();
  const notFound = (t: string) => new HttpError(404, "not_found", `No target registered for job type ${t}`);

  r.get("/", async (_req, res) => {
    res.json({ targets: await targets.list() });
  });

  r.put("/:job_type", async (req, res) => {
    const { job_type } = TargetParams.parse(req.params);
    const { target, created } = await targets.upsert(job_type, PutTargetBody.parse(req.body ?? {}));
    // The signing secret is shown only on creation (and on rotate), like webhook secrets.
    res.status(created ? 201 : 200).json({ target });
  });

  r.post("/:job_type/rotate-secret", async (req, res) => {
    const { job_type } = TargetParams.parse(req.params);
    const target = await targets.rotateSecret(job_type);
    if (!target) throw notFound(job_type);
    res.json({ target });
  });

  r.delete("/:job_type", async (req, res) => {
    const { job_type } = TargetParams.parse(req.params);
    if (!(await targets.delete(job_type))) throw notFound(job_type);
    res.status(204).end();
  });

  return r;
}
