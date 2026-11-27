import client from "prom-client";

/**
 * One Prometheus registry per process. All TaskFlow metrics are prefixed `tf_`, and every
 * series carries a `service` label (api / coordinator) so the dashboards can split them.
 */
export const registry = new client.Registry();

export function initMetrics(service: string): void {
  registry.setDefaultLabels({ service });
  client.collectDefaultMetrics({ register: registry, prefix: "tf_process_" });
  zeroInitCounters(service);
}

/**
 * Export every known label combination at 0 from startup. A labelled counter otherwise only
 * appears on its first increment, already at 1, and Prometheus' increase()/rate() can't see
 * that first event (no earlier sample). The first recovery, the first failed callback etc.
 * would be invisible on dashboards and alerts (ISSUE-025).
 */
export function zeroInitCounters(service: string = "all"): void {
  if (service === "api" || service === "all") {
    for (const queue of ["high", "default", "low"]) for (const mode of ["worker", "http"]) jobsEnqueued.inc({ queue, mode }, 0);
  }
  if (service !== "coordinator" && service !== "all") return; // the rest are coordinator metrics
  for (const target of ["ready", "delayed"]) outboxRelayed.inc({ target }, 0);
  for (const source of ["reaper", "pg_sweep"]) {
    for (const outcome of ["requeued", "dead", "restored", "skipped", "missing"]) recovered.inc({ source, outcome }, 0);
  }
  for (const result of ["enqueued", "duplicate"]) schedulesFired.inc({ result }, 0);
  for (const result of ["delivered", "retry", "failed"]) callbacks.inc({ result }, 0);
}

// ---- API ---------------------------------------------------------------------------------
export const httpDuration = new client.Histogram({
  name: "tf_http_request_duration_seconds",
  help: "API request latency",
  labelNames: ["method", "route", "status"] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
  registers: [registry],
});
export const jobsEnqueued = new client.Counter({
  name: "tf_jobs_enqueued_total",
  help: "Jobs accepted by the API (new jobs only, not idempotent replays)",
  labelNames: ["queue", "mode"] as const, // mode: worker | http
  registers: [registry],
});
export const idempotentReplays = new client.Counter({
  name: "tf_idempotent_replays_total",
  help: "Submissions answered with an existing job because the Idempotency-Key was reused",
  registers: [registry],
});

// ---- Coordinator ---------------------------------------------------------------------------
export const outboxRelayed = new client.Counter({
  name: "tf_outbox_relayed_total",
  help: "Job ids moved from the Postgres outbox to Redis",
  labelNames: ["target"] as const,
  registers: [registry],
});
export const jobsPromoted = new client.Counter({
  name: "tf_jobs_promoted_total",
  help: "Delayed/retrying jobs promoted to ready queues",
  registers: [registry],
});
export const recovered = new client.Counter({
  name: "tf_recovered_jobs_total",
  help: "Jobs recovered from dead workers",
  labelNames: ["source", "outcome"] as const, // source: reaper | pg_sweep
  registers: [registry],
});
export const schedulesFired = new client.Counter({
  name: "tf_schedules_fired_total",
  help: "Cron fires",
  labelNames: ["result"] as const, // enqueued | duplicate
  registers: [registry],
});
export const callbacks = new client.Counter({
  name: "tf_callbacks_total",
  help: "Result-callback delivery attempts",
  labelNames: ["result"] as const, // delivered | retry | failed
  registers: [registry],
});
export const redisRebuilds = new client.Counter({
  name: "tf_redis_rebuilds_total",
  help: "Times the coordinator rebuilt Redis queues from Postgres (epoch missing)",
  registers: [registry],
});
export const isLeader = new client.Gauge({
  name: "tf_coordinator_is_leader",
  help: "1 if this coordinator holds the leader lock",
  registers: [registry],
});
