import { randomBytes } from "node:crypto";
import type { Db } from "./pool.js";

export interface TargetRow {
  job_type: string;
  url: string;
  secret?: string;
  timeout_s: number;
  enabled: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface TargetsRepo {
  list(): Promise<TargetRow[]>;
  /** Create or update. The secret is generated on create and returned only then (and on rotate). */
  upsert(jobType: string, input: { url: string; timeout_s: number; enabled: boolean }): Promise<{ target: TargetRow; created: boolean }>;
  rotateSecret(jobType: string): Promise<TargetRow | null>;
  delete(jobType: string): Promise<boolean>;
}

const PUBLIC_COLS = "job_type, url, timeout_s, enabled, created_at, updated_at";
const newSecret = () => `tfsec_${randomBytes(24).toString("hex")}`;

export function createTargetsRepo(db: Db): TargetsRepo {
  return {
    async list() {
      return (await db.query<TargetRow>(`SELECT ${PUBLIC_COLS} FROM targets ORDER BY job_type`)).rows;
    },
    async upsert(jobType, input) {
      const { rows } = await db.query<TargetRow & { inserted: boolean }>(
        `INSERT INTO targets (job_type, url, secret, timeout_s, enabled) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (job_type) DO UPDATE
           SET url = EXCLUDED.url, timeout_s = EXCLUDED.timeout_s, enabled = EXCLUDED.enabled, updated_at = now()
         RETURNING ${PUBLIC_COLS}, secret, (xmax = 0) AS inserted`,
        [jobType, input.url, newSecret(), input.timeout_s, input.enabled],
      );
      const { inserted, secret, ...target } = rows[0]!;
      return { target: inserted ? { ...target, secret } : target, created: inserted };
    },
    async rotateSecret(jobType) {
      const { rows } = await db.query<TargetRow>(
        `UPDATE targets SET secret = $2, updated_at = now() WHERE job_type = $1 RETURNING ${PUBLIC_COLS}, secret`,
        [jobType, newSecret()],
      );
      return rows[0] ?? null;
    },
    async delete(jobType) {
      return (await db.query(`DELETE FROM targets WHERE job_type = $1`, [jobType])).rowCount === 1;
    },
  };
}
