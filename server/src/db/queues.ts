import type { Db } from "./pool.js";
import type { Redis } from "../redis/client.js";
import { QUEUES, keys } from "../redis/keys.js";

export interface QueueStats {
  name: string;
  paused: boolean;
  /** Ids currently waiting in the Redis ready list. */
  ready_depth: number;
  counts: Record<string, number>;
  /** Age in seconds of the oldest job that is due but not yet started (queue wait time). */
  oldest_waiting_s: number | null;
}

export interface QueuesRepo {
  stats(): Promise<QueueStats[]>;
  setPaused(name: string, paused: boolean): Promise<void>;
}

/** Copy the paused flags from Postgres (source of truth) into Redis' tf:paused set. */
export async function syncPausedToRedis(db: Db, redis: Redis): Promise<string[]> {
  const { rows } = await db.query<{ name: string }>(`SELECT name FROM queues WHERE paused`);
  const paused = rows.map((r) => r.name);
  const tx = redis.multi().del(keys.paused);
  if (paused.length) tx.sadd(keys.paused, ...paused);
  await tx.exec();
  return paused;
}

export function createQueuesRepo(db: Db, redis: Redis): QueuesRepo {
  return {
    async stats() {
      const [settings, counts, oldest, depths] = await Promise.all([
        db.query<{ name: string; paused: boolean }>(`SELECT name, paused FROM queues`),
        db.query<{ queue: string; state: string; n: number }>(
          `SELECT queue, state, count(*)::int AS n FROM jobs
            WHERE state IN ('scheduled', 'queued', 'running', 'retrying', 'dead')
            GROUP BY queue, state`,
        ),
        db.query<{ queue: string; age_s: number }>(
          `SELECT queue, extract(epoch FROM now() - min(run_at))::float8 AS age_s
             FROM jobs WHERE state IN ('queued', 'retrying', 'scheduled') AND run_at <= now()
            GROUP BY queue`,
        ),
        Promise.all(QUEUES.map((q) => redis.llen(keys.queue(q)))),
      ]);
      return QUEUES.map((name, i) => ({
        name,
        paused: settings.rows.find((r) => r.name === name)?.paused ?? false,
        ready_depth: depths[i] ?? 0,
        counts: Object.fromEntries(counts.rows.filter((r) => r.queue === name).map((r) => [r.state, r.n])),
        oldest_waiting_s: oldest.rows.find((r) => r.queue === name)?.age_s ?? null,
      }));
    },

    async setPaused(name, paused) {
      await db.query(`UPDATE queues SET paused = $2, updated_at = now() WHERE name = $1`, [name, paused]);
      // Write-through to Redis for an immediate effect; the coordinator also re-syncs periodically.
      if (paused) await redis.sadd(keys.paused, name);
      else await redis.srem(keys.paused, name);
    },
  };
}
