"""Postgres access for the worker. Postgres is the source of truth for job state."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from .storable import clean_text, to_jsonable

JobRow = dict[str, Any]
# Given a job type, return its (max_attempts, timeout_s) defaults, or None if this worker
# has no handler for the type (then nothing is persisted: a capable worker will decide).
DefaultsResolver = Callable[[str], tuple[int, int] | None]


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

    def heartbeat(self, worker_id: str) -> bool:
        """Record that the worker is alive. Returns False if its row no longer exists.

        A worker that froze (laptop sleep, VM pause) may have been marked `dead` meanwhile. A
        heartbeat disproves that, and the status must say so: the coordinator takes running
        jobs away from `dead` workers (ISSUE-034). A cleanly `stopped` worker stays stopped.
        """
        cur = self.conn.execute(
            """UPDATE workers
                  SET last_heartbeat_at = now(),
                      status = CASE WHEN status = 'dead' THEN 'active' ELSE status END
                WHERE id = %s""",
            (worker_id,),
        )
        return cur.rowcount == 1

    # ---- jobs ----------------------------------------------------------------------------

    def claim(
        self, job_id: str, worker_id: str, defaults: DefaultsResolver, http_targets: bool = True
    ) -> JobRow | None:
        """Atomically take ownership of a job.

        The WHERE clause is the safety net for at-least-once delivery: duplicate ids in Redis,
        cancelled jobs and already-finished jobs all match zero rows and are skipped.
        NULL max_attempts / timeout_s are filled with the handler's defaults so that the
        coordinator (which doesn't know handler defaults) sees the effective values.
        """
        with self.conn.transaction():
            row = self.conn.execute(
                """UPDATE jobs
                      SET state = 'running', attempts = attempts + 1, worker_id = %s,
                          started_at = now()
                    WHERE id = %s
                      AND state IN ('queued', 'retrying', 'scheduled')
                      AND run_at <= now()
                RETURNING id, type, queue, payload, attempts, max_attempts, timeout_s,
                          created_at, run_at, target_url, request_id,
                          COALESCE(extract(epoch FROM now() - unhandled_since), 0)::float8
                            AS unhandled_s,
                          extract(epoch FROM now() - run_at)::float8 AS wait_s""",
                (worker_id, job_id),
            ).fetchone()
            if row is None:
                return None
            # HTTP target mode: a per-job target_url (signed with the global secret) wins over
            # a target registered for the job type (signed with that target's own secret).
            target = self.conn.execute(
                "SELECT url, secret, timeout_s FROM targets WHERE job_type = %s AND enabled",
                (row["type"],),
            ).fetchone()
            row["registered_target"] = target
            if row["timeout_s"] is None and target is not None and row["target_url"] is None:
                row["timeout_s"] = target["timeout_s"]
            if row["max_attempts"] is None or row["timeout_s"] is None:
                resolved = defaults(row["type"])
                if resolved is None and (row["target_url"] or target) and http_targets:
                    resolved = (3, 30)  # HTTP-target job, and this worker does HTTP dispatch
                if resolved is not None:
                    row["max_attempts"] = row["max_attempts"] or resolved[0]
                    row["timeout_s"] = row["timeout_s"] or resolved[1]
                    self.conn.execute(
                        "UPDATE jobs SET max_attempts = %s, timeout_s = %s WHERE id = %s",
                        (row["max_attempts"], row["timeout_s"], job_id),
                    )
            self.conn.execute(
                "INSERT INTO job_attempts (job_id, attempt_no, worker_id) VALUES (%s, %s, %s)",
                (job_id, row["attempts"], worker_id),
            )
            # Claiming proves this worker is alive. Recorded in the same transaction, so a worker
            # resuming from a freeze can't lose this job before its next heartbeat (ISSUE-034).
            self.conn.execute(
                """UPDATE workers
                      SET current_job_id = %s, status = 'active', last_heartbeat_at = now()
                    WHERE id = %s""",
                (job_id, worker_id),
            )
            return row

    def release(self, job: JobRow, worker_id: str, delay_ms: int, reason: str) -> bool:
        """Undo a claim without using up an attempt (this worker can't run the job type).

        The attempt row is removed, the attempt counter restored, and the job re-enqueued
        through the outbox after `delay_ms`, so a worker that has the handler can take it.
        The first hand-back starts the grace period (`unhandled_since`); later ones keep it.
        """
        with self.conn.transaction():
            row = self.conn.execute(
                """UPDATE jobs
                      SET attempts = attempts - 1,
                          state = CASE WHEN attempts - 1 = 0 THEN 'queued' ELSE 'retrying' END,
                          worker_id = NULL, started_at = NULL, last_error = %s,
                          unhandled_since = COALESCE(unhandled_since, now()),
                          run_at = now() + make_interval(secs => %s / 1000.0)
                    WHERE id = %s AND attempts = %s AND state = 'running' AND worker_id = %s
                RETURNING queue, run_at""",
                (reason, delay_ms, job["id"], job["attempts"], worker_id),
            ).fetchone()
            if row is None:
                return False
            self.conn.execute(
                "DELETE FROM job_attempts WHERE job_id = %s AND attempt_no = %s",
                (job["id"], job["attempts"]),
            )
            self.conn.execute(
                "UPDATE workers SET current_job_id = NULL WHERE id = %s", (worker_id,)
            )
            self.conn.execute(
                """INSERT INTO outbox (job_id, queue, target, run_at)
                   VALUES (%s, %s, 'delayed', %s)""",
                (job["id"], row["queue"], row["run_at"]),
            )
            return True

    def describe(self, job_id: str) -> dict[str, Any] | None:
        """Diagnostics for a skipped claim: why didn't the conditional UPDATE match?"""
        row = self.conn.execute(
            """SELECT state, attempts, worker_id,
                      extract(epoch FROM run_at - now())::float8 AS due_in_s
                 FROM jobs WHERE id = %s""",
            (job_id,),
        ).fetchone()
        return dict(row) if row else None

    def requeue_if_early(self, job_id: str) -> bool:
        """If the job is claimable but not due yet, re-add it to the delayed queue (outbox)."""
        with self.conn.transaction():
            row = self.conn.execute(
                """SELECT queue, run_at FROM jobs
                    WHERE id = %s AND state IN ('queued', 'retrying', 'scheduled')
                      AND run_at > now()
                    FOR UPDATE""",
                (job_id,),
            ).fetchone()
            if row is None:
                return False
            self.conn.execute(
                """INSERT INTO outbox (job_id, queue, target, run_at)
                   VALUES (%s, %s, 'delayed', %s)""",
                (job_id, row["queue"], row["run_at"]),
            )
            return True

    def complete(self, job: JobRow, worker_id: str, result: Any, duration_ms: int) -> bool:
        """Mark success. Fenced on attempt number so a stale worker can't overwrite a newer run.

        Returns False when the fence rejected the write (the job was re-assigned meanwhile).
        """
        try:
            return self._complete(job, worker_id, to_jsonable(result), duration_ms)
        except (psycopg.DataError, psycopg.errors.ProgramLimitExceeded) as exc:
            # Last resort, e.g. a result over Postgres' size limit. The work is done, so keep the
            # job `succeeded`: failing it would do the work again (ISSUE-036).
            reason = {"unstorable": clean_text(str(exc))[:500]}
            return self._complete(job, worker_id, reason, duration_ms)

    def _complete(self, job: JobRow, worker_id: str, result: Any, duration_ms: int) -> bool:
        with self.conn.transaction():
            cur = self.conn.execute(
                """UPDATE jobs SET state = 'succeeded', result = %s, last_error = NULL,
                          worker_id = %s, finished_at = now()
                    WHERE id = %s AND attempts = %s AND state IN ('running', 'retrying')""",
                (Jsonb(result), worker_id, job["id"], job["attempts"]),
            )
            self._finish_attempt(job, "succeeded", None, duration_ms)
            self._worker_done(worker_id)
            return cur.rowcount == 1

    def schedule_retry(
        self,
        job: JobRow,
        worker_id: str,
        error: str,
        outcome: str,
        duration_ms: int,
        delay_ms: int,
    ) -> bool:
        """Record a failed attempt and re-queue the job after `delay_ms` (via the outbox).

        This worker could run the job, so the grace period for unhandled jobs starts afresh.
        """
        error = clean_text(error)
        with self.conn.transaction():
            row = self.conn.execute(
                """UPDATE jobs
                      SET state = 'retrying', last_error = %s, worker_id = NULL,
                          unhandled_since = NULL,
                          run_at = now() + make_interval(secs => %s / 1000.0)
                    WHERE id = %s AND attempts = %s AND state = 'running'
                RETURNING queue, run_at""",
                (error, delay_ms, job["id"], job["attempts"]),
            ).fetchone()
            self._finish_attempt(job, outcome, error, duration_ms)
            self._worker_done(worker_id)
            if row is None:
                return False
            self.conn.execute(
                """INSERT INTO outbox (job_id, queue, target, run_at) VALUES (%s, %s, %s, %s)""",
                (job["id"], row["queue"], "delayed" if delay_ms > 0 else "ready", row["run_at"]),
            )
            return True

    def fail_permanently(
        self, job: JobRow, worker_id: str, error: str, outcome: str, duration_ms: int
    ) -> bool:
        """Move a job to the dead-letter state (`dead`)."""
        error = clean_text(error)
        with self.conn.transaction():
            cur = self.conn.execute(
                """UPDATE jobs SET state = 'dead', last_error = %s, worker_id = %s,
                          finished_at = now()
                    WHERE id = %s AND attempts = %s AND state IN ('running', 'retrying')""",
                (error, worker_id, job["id"], job["attempts"]),
            )
            self._finish_attempt(job, outcome, error, duration_ms)
            self._worker_done(worker_id)
            return cur.rowcount == 1

    def add_log(self, job_id: str, attempt: int, level: str, message: str) -> None:
        self.conn.execute(
            "INSERT INTO job_logs (job_id, attempt_no, level, message) VALUES (%s, %s, %s, %s)",
            (job_id, attempt, clean_text(level), clean_text(message[:10_000])),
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
