import client from "prom-client";
import type { Db } from "../db/pool.js";
import { registry } from "../lib/metrics.js";
import type { Redis } from "../redis/client.js";
import { QUEUES, keys } from "../redis/keys.js";

/**
 * Point-in-time gauges, computed when Prometheus scrapes (not on a timer), so they are
 * always fresh and cost nothing when nobody is looking. Every coordinator reports them;
 * dashboards use max() so leader + standby aren't double counted.
 */
export function registerStateGauges(db: Db, redis: Redis): void {
  new client.Gauge({
    name: "tf_queue_depth",
    help: "Job ids waiting in each Redis ready list",
    labelNames: ["queue"] as const,
    registers: [registry],
    async collect() {
      const depths = await Promise.all(QUEUES.map((q) => redis.llen(keys.queue(q))));
      QUEUES.forEach((q, i) => this.set({ queue: q }, depths[i] ?? 0));
    },
  });
  new client.Gauge({
    name: "tf_delayed_jobs",
    help: "Jobs in the delayed set (scheduled and retry backoff)",
    registers: [registry],
    async collect() {
      this.set(await redis.zcard(keys.delayed));
    },
  });
  new client.Gauge({
    name: "tf_jobs",
    help: "Jobs by state (Postgres, source of truth)",
    labelNames: ["state"] as const,
    registers: [registry],
    async collect() {
      this.reset();
      const { rows } = await db.query<{ state: string; n: number }>(`SELECT state, count(*)::int AS n FROM jobs GROUP BY state`);
      for (const r of rows) this.set({ state: r.state }, r.n);
    },
  });
  new client.Gauge({
    name: "tf_outbox_lag_seconds",
    help: "Age of the oldest outbox row not yet relayed to Redis (0 = empty)",
    registers: [registry],
    async collect() {
      const { rows } = await db.query<{ lag: number }>(
        `SELECT COALESCE(extract(epoch FROM now() - min(created_at)), 0)::float8 AS lag FROM outbox`,
      );
      this.set(rows[0]?.lag ?? 0);
    },
  });
  new client.Gauge({
    name: "tf_workers",
    help: "Registered workers by status",
    labelNames: ["status"] as const,
    registers: [registry],
    async collect() {
      this.reset();
      const { rows } = await db.query<{ status: string; n: number }>(`SELECT status, count(*)::int AS n FROM workers GROUP BY status`);
      for (const r of rows) this.set({ status: r.status }, r.n);
    },
  });
}
