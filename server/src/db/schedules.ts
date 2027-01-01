import { nextRun } from "../lib/cron.js";
import { insertJobWithOutbox } from "./insertJob.js";
import type { JobRow } from "./jobs.js";
import type { Db } from "./pool.js";
import { withTx } from "./pool.js";

export interface ScheduleRow {
  id: string;
  name: string;
  cron_expr: string;
  timezone: string;
  job_type: string;
  payload: Record<string, unknown>;
  queue: string;
  max_attempts: number | null;
  timeout_s: number | null;
  target_url: string | null;
  enabled: boolean;
  next_run_at: Date | null;
  last_run_at: Date | null;
  last_job_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface ScheduleInput {
  name: string;
  cron_expr: string;
  timezone: string;
  job_type: string;
  payload: Record<string, unknown>;
  queue: string;
  max_attempts?: number | null;
  timeout_s?: number | null;
  /** HTTP target mode: where the schedule's jobs are sent. */
  target_url?: string | null;
  enabled: boolean;
}

export type SchedulePatch = Partial<ScheduleInput>;

export class ScheduleConflictError extends Error {}

export interface SchedulesRepo {
  list(): Promise<ScheduleRow[]>;
  get(id: string): Promise<ScheduleRow | null>;
  create(input: ScheduleInput): Promise<ScheduleRow>;
  update(id: string, patch: SchedulePatch): Promise<ScheduleRow | null>;
  delete(id: string): Promise<boolean>;
  /** Enqueue the schedule's job right now (does not change next_run_at). */
  trigger(id: string): Promise<JobRow | null>;
}

const COLS = `id, name, cron_expr, timezone, job_type, payload, queue, max_attempts, timeout_s,
  target_url, enabled, next_run_at, last_run_at, last_job_id, created_at, updated_at`;

function isUniqueViolation(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: string }).code === "23505";
}

export function createSchedulesRepo(db: Db): SchedulesRepo {
  return {
    async list() {
      const { rows } = await db.query<ScheduleRow>(`SELECT ${COLS} FROM schedules ORDER BY name`);
      return rows;
    },

    async get(id) {
      const { rows } = await db.query<ScheduleRow>(`SELECT ${COLS} FROM schedules WHERE id = $1`, [id]);
      return rows[0] ?? null;
    },

    async create(input) {
      // Validates the expression/timezone (throws CronError) and computes the first fire time.
      const firstRun = nextRun(input.cron_expr, input.timezone, new Date());
      const next = input.enabled ? firstRun : null;
      try {
        const { rows } = await db.query<ScheduleRow>(
          `INSERT INTO schedules (name, cron_expr, timezone, job_type, payload, queue,
                                  max_attempts, timeout_s, target_url, enabled, next_run_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           RETURNING ${COLS}`,
          [
            input.name, input.cron_expr, input.timezone, input.job_type, JSON.stringify(input.payload),
            input.queue, input.max_attempts ?? null, input.timeout_s ?? null, input.target_url ?? null, input.enabled, next,
          ],
        );
        return rows[0]!;
      } catch (err) {
        if (isUniqueViolation(err)) throw new ScheduleConflictError(`A schedule named "${input.name}" already exists`);
        throw err;
      }
    },

    async update(id, patch) {
      return withTx(db, async (tx) => {
        const { rows } = await tx.query<ScheduleRow>(`SELECT ${COLS} FROM schedules WHERE id = $1 FOR UPDATE`, [id]);
        const cur = rows[0];
        if (!cur) return null;
        const merged = { ...cur, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) };
        const timingChanged = patch.cron_expr !== undefined || patch.timezone !== undefined;
        const starting = merged.enabled && (patch.enabled !== undefined || !cur.next_run_at);
        // Validates a changed expression/timezone even while the schedule is disabled (ISSUE-041).
        const nextFire =
          timingChanged || starting ? nextRun(merged.cron_expr, merged.timezone, new Date()) : cur.next_run_at;
        const next = merged.enabled ? nextFire : null;
        try {
          const res = await tx.query<ScheduleRow>(
            `UPDATE schedules SET name = $2, cron_expr = $3, timezone = $4, job_type = $5, payload = $6,
                    queue = $7, max_attempts = $8, timeout_s = $9, target_url = $10, enabled = $11,
                    next_run_at = $12, updated_at = now()
              WHERE id = $1 RETURNING ${COLS}`,
            [
              id, merged.name, merged.cron_expr, merged.timezone, merged.job_type, JSON.stringify(merged.payload),
              merged.queue, merged.max_attempts, merged.timeout_s, merged.target_url, merged.enabled, next,
            ],
          );
          return res.rows[0]!;
        } catch (err) {
          if (isUniqueViolation(err)) throw new ScheduleConflictError(`A schedule named "${merged.name}" already exists`);
          throw err;
        }
      });
    },

    async delete(id) {
      const { rowCount } = await db.query(`DELETE FROM schedules WHERE id = $1`, [id]);
      return rowCount === 1;
    },

    async trigger(id) {
      return withTx(db, async (tx) => {
        const { rows } = await tx.query<ScheduleRow>(`SELECT ${COLS} FROM schedules WHERE id = $1`, [id]);
        const s = rows[0];
        if (!s) return null;
        const job = await insertJobWithOutbox(tx, {
          type: s.job_type,
          queue: s.queue,
          payload: s.payload,
          maxAttempts: s.max_attempts,
          timeoutS: s.timeout_s,
          targetUrl: s.target_url,
          scheduleId: s.id,
        });
        await tx.query(`UPDATE schedules SET last_job_id = $2 WHERE id = $1`, [id, job!.id]);
        return job;
      });
    },
  };
}
