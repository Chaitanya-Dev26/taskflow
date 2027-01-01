import type { Db } from "./pool.js";
import { readQueues, type QueueStats } from "./queues.js";

/** Jobs of one type that failed for the same reason. */
export interface FailureGroup {
  type: string;
  /** Failed for good. */
  dead: number;
  /** Failed, and will be tried again. */
  retrying: number;
  first_failed_at: Date;
  last_failed_at: Date;
  /** The job that failed last. */
  newest_id: string;
  newest_error: string | null;
  /** The idempotency keys of up to 5 jobs, without those that the SDK made up. They often name an order. */
  newest_keys: string[] | null;
}

export interface Overview {
  /** How many jobs worked, by type. */
  succeeded: { type: string; jobs: number; last_at: Date }[];
  failures: FailureGroup[];
  queues: Omit<QueueStats, "ready_depth">[];
  /** Job types that are waiting because no worker can run them. */
  unhandled: { type: string; waiting: number }[];
  workers: { running: number; busy: number };
}

/** How everything went since `since`, and how it is now. It only asks Postgres, so it also answers when Redis is down. */
export async function getOverview(db: Db, since: Date, maxGroups: number): Promise<Overview> {
  const [succeeded, failures, queues, unhandled, workers] = await Promise.all([
    db.query<Overview["succeeded"][number]>(
      `SELECT type, count(*)::int AS jobs, max(finished_at) AS last_at FROM jobs
        WHERE state = 'succeeded' AND finished_at > $1
        GROUP BY type ORDER BY jobs DESC, type`,
      [since],
    ),
    readFailures(db, since, maxGroups),
    readQueues(db),
    db.query<Overview["unhandled"][number]>(
      `SELECT type, count(*)::int AS waiting FROM jobs
        WHERE state IN ('queued', 'retrying', 'scheduled') AND unhandled_since IS NOT NULL
        GROUP BY type ORDER BY waiting DESC LIMIT $1`,
      [maxGroups],
    ),
    db.query<Overview["workers"]>(
      `SELECT count(*)::int AS running, count(current_job_id)::int AS busy FROM workers
        WHERE status = 'active' AND last_heartbeat_at > now() - interval '30 seconds'`,
    ),
  ]);
  return { succeeded: succeeded.rows, failures, queues, unhandled: unhandled.rows, workers: workers.rows[0]! };
}

/**
 * Jobs that failed since `since` or are being tried again, the largest group first. Errors belong together when
 * they only differ in words that look like an id: four or more characters with a digit, such as an order number.
 */
async function readFailures(db: Db, since: Date, maxGroups: number): Promise<FailureGroup[]> {
  const { rows } = await db.query<FailureGroup>(
    `SELECT grouped.*, last_error AS newest_error
       FROM (
         SELECT type,
                count(*) FILTER (WHERE state = 'dead')::int AS dead,
                count(*) FILTER (WHERE state = 'retrying')::int AS retrying,
                min(failed_at) AS first_failed_at,
                max(failed_at) AS last_failed_at,
                (array_agg(id ORDER BY failed_at DESC, id))[1] AS newest_id,
                (array_agg(idempotency_key ORDER BY failed_at DESC, id)
                  FILTER (WHERE idempotency_key NOT LIKE 'sdk:%'))[1:5] AS newest_keys
           FROM (SELECT *, coalesce(finished_at, started_at, created_at) AS failed_at FROM jobs) AS jobs
          WHERE state = 'retrying' OR (state = 'dead' AND finished_at > $1)
          GROUP BY type, regexp_replace(left(last_error, 300), '(?=[\\w-]*\\d)[\\w-]{4,}', '#', 'g')
          ORDER BY count(*) DESC, type
          LIMIT $2) AS grouped
       JOIN jobs ON jobs.id = newest_id
      ORDER BY dead + retrying DESC, grouped.type`,
    [since, maxGroups],
  );
  return rows;
}
