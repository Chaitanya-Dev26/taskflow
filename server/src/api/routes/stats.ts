import { Router } from "express";
import type { Db } from "../../db/pool.js";
import { getStats } from "../../db/stats.js";
import { StatsQuery } from "../schemas.js";

export function statsRouter(db: Db): Router {
  const r = Router();
  r.get("/", async (req, res) => {
    const { window_min } = StatsQuery.parse(req.query);
    res.json(await getStats(db, window_min));
  });
  return r;
}
