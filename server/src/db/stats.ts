import type { Db } from "./pool.js";

export interface StatsBucket {
  t: Date;
  succeeded: number;
  failed: number;
  timed_out: number;
  lost: number;
  p50_ms: number | null;
  p95_ms: number | null;
}

export interface Stats {
  window_min: number;
  bucket_s: number;
  buckets: StatsBucket[];
  totals_by_state: Record<string, number>;
}

/** Per-bucket attempt outcomes and run-time percentiles, for the dashboard's charts. */
export async function getStats(db: Db, windowMin: number): Promise<Stats> {
  const bucketS = windowMin <= 60 ? 60 : windowMin <= 360 ? 300 : 900;
  const [series, totals] = await Promise.all([
    db.query<StatsBucket>(
      `WITH b AS (
         SELECT generate_series(
                  to_timestamp(floor(extract(epoch FROM now() - make_interval(mins => $1)) / $2) * $2),
                  now(), make_interval(secs => $2)) AS t)
       SELECT b.t,
              count(*) FILTER (WHERE a.outcome = 'succeeded')::int AS succeeded,
              count(*) FILTER (WHERE a.outcome = 'failed')::int    AS failed,
              count(*) FILTER (WHERE a.outcome = 'timed_out')::int AS timed_out,
              count(*) FILTER (WHERE a.outcome = 'lost')::int      AS lost,
              -- Run time = handler execution. A "lost" attempt's duration is detection
              -- latency (until the reaper noticed), not run time, so it is excluded.
              percentile_cont(0.5)  WITHIN GROUP (ORDER BY a.duration_ms)
                FILTER (WHERE a.outcome <> 'lost')::float8 AS p50_ms,
              percentile_cont(0.95) WITHIN GROUP (ORDER BY a.duration_ms)
                FILTER (WHERE a.outcome <> 'lost')::float8 AS p95_ms
         FROM b
         LEFT JOIN job_attempts a
           ON a.finished_at >= b.t AND a.finished_at < b.t + make_interval(secs => $2)
        GROUP BY b.t ORDER BY b.t`,
      [windowMin, bucketS],
    ),
    db.query<{ state: string; n: number }>(`SELECT state, count(*)::int AS n FROM jobs GROUP BY state`),
  ]);
  return {
    window_min: windowMin,
    bucket_s: bucketS,
    buckets: series.rows,
    totals_by_state: Object.fromEntries(totals.rows.map((r) => [r.state, r.n])),
  };
}
