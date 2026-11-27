"""Postgres access for the worker. Postgres is the source of truth for job state."""

from __future__ import annotations

from typing import Any

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

JobRow = dict[str, Any]


class Store:
    def __init__(self, dsn: str) -> None:
        self._dsn = dsn
        self.conn: psycopg.Connection[dict[str, Any]] = psycopg.connect(
            dsn, autocommit=True, row_factory=dict_row
        )

    def close(self) -> None:
        self.conn.close()

    # ---- workers -------------------------------------------------------------------------

    def register_worker(self, worker_id: str, hostname: str, pid: int, queues: list[str]) -> None:
        self.conn.execute(
            """INSERT INTO workers (id, hostname, pid, queues, status)
               VALUES (%s, %s, %s, %s, 'active')
               ON CONFLICT (id) DO UPDATE SET status = 'active', last_heartbeat_at = now()""",
            (worker_id, hostname, pid, queues),
        )

    def set_worker_status(self, worker_id: str, status: str) -> None:
        self.conn.execute(
            "UPDATE workers SET status = %s, current_job_id = NULL WHERE id = %s",
            (status, worker_id),
        )

    # ---- jobs ----------------------------------------------------------------------------

    def claim(self, job_id: str, worker_id: str) -> JobRow | None:
        """Atomically take ownership of a job.

        The WHERE clause is the safety net for at-least-once delivery: duplicate ids in Redis,
        cancelled jobs and already-finished jobs all match zero rows and are skipped.
        """
        with self.conn.transaction():
            row = self.conn.execute(
                """UPDATE jobs
                      SET state = 'running', attempts = attempts + 1, worker_id = %s,
                          started_at = now()
                    WHERE id = %s
                      AND state IN ('queued', 'retrying', 'scheduled')
                      AND run_at <= now()
                RETURNING id, type, queue, payload, attempts, max_attempts, timeout_s""",
                (worker_id, job_id),
            ).fetchone()
            if row is None:
                return None
            self.conn.execute(
                """INSERT INTO job_attempts (job_id, attempt_no, worker_id) VALUES (%s, %s, %s)""",
                (job_id, row["attempts"], worker_id),
            )
            self.conn.execute(
                "UPDATE workers SET current_job_id = %s WHERE id = %s", (job_id, worker_id)
            )
            return row

    def complete(self, job: JobRow, worker_id: str, result: Any, duration_ms: int) -> bool:
        """Mark success. Fenced on attempt number so a stale worker can't overwrite a newer run.

        Returns False when the fence rejected the write (the job was re-assigned meanwhile).
        """
        with self.conn.transaction():
            cur = self.conn.execute(
                """UPDATE jobs SET state = 'succeeded', result = %s, last_error = NULL,
                          finished_at = now()
                    WHERE id = %s AND attempts = %s AND state IN ('running', 'retrying')""",
                (Jsonb(result), job["id"], job["attempts"]),
            )
            self._finish_attempt(job, "succeeded", None, duration_ms)
            self._worker_done(worker_id)
            return cur.rowcount == 1

    def fail_permanently(self, job: JobRow, worker_id: str, error: str, duration_ms: int) -> bool:
        """Move a job to the dead-letter state (`dead`)."""
        with self.conn.transaction():
            cur = self.conn.execute(
                """UPDATE jobs SET state = 'dead', last_error = %s, finished_at = now()
                    WHERE id = %s AND attempts = %s AND state IN ('running', 'retrying')""",
                (error, job["id"], job["attempts"]),
            )
            self._finish_attempt(job, "failed", error, duration_ms)
            self._worker_done(worker_id)
            return cur.rowcount == 1

    def add_log(self, job_id: str, attempt: int, level: str, message: str) -> None:
        self.conn.execute(
            "INSERT INTO job_logs (job_id, attempt_no, level, message) VALUES (%s, %s, %s, %s)",
            (job_id, attempt, level, message[:10_000]),
        )

    # ---- helpers -------------------------------------------------------------------------

    def _finish_attempt(
        self, job: JobRow, outcome: str, error: str | None, duration_ms: int
    ) -> None:
        self.conn.execute(
            """UPDATE job_attempts SET finished_at = now(), outcome = %s, error = %s,
                      duration_ms = %s
                WHERE job_id = %s AND attempt_no = %s AND outcome IS NULL""",
            (outcome, error, duration_ms, job["id"], job["attempts"]),
        )

    def _worker_done(self, worker_id: str) -> None:
        self.conn.execute(
            """UPDATE workers SET jobs_processed = jobs_processed + 1, current_job_id = NULL
                WHERE id = %s""",
            (worker_id,),
        )
