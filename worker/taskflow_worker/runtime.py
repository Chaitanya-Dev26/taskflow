"""The worker loop: dequeue (Redis) -> claim (Postgres) -> run handler -> record outcome."""

from __future__ import annotations

import json
import os
import random
import secrets
import signal
import socket
import threading
import time
import traceback
from typing import Any

import redis

from .backoff import backoff_ms
from .config import Settings
from .context import JobContext
from .errors import JobTimeout, PermanentError, UnknownTaskError
from .heartbeat import Heartbeat
from .http_dispatch import dispatch
from .logging import get_logger
from .metrics import BUSY, JOBS, RUN_SECONDS, WAIT_SECONDS, serve, zero_init
from .registry import Registry
from .store import JobRow, Store
from .timeouts import time_limit

DEFAULT_MAX_ATTEMPTS = 3
DEFAULT_TIMEOUT_S = 30


def to_jsonable(value: Any) -> Any:
    """Return `value` if it is JSON-serialisable, otherwise a safe representation."""
    try:
        json.dumps(value)
        return value
    except (TypeError, ValueError):
        return {"repr": repr(value)[:2000]}


def make_worker_id() -> str:
    return f"{socket.gethostname()}-{os.getpid()}-{secrets.token_hex(2)}"


class Worker:
    def __init__(
        self,
        settings: Settings,
        registry: Registry,
        store: Store | None = None,
        redis_client: redis.Redis | None = None,
        worker_id: str | None = None,
    ) -> None:
        self.settings = settings
        self.registry = registry
        self.id = worker_id or make_worker_id()
        self.store = store or Store(settings.database_url)
        self.redis: redis.Redis = redis_client or redis.Redis.from_url(
            settings.redis_url, decode_responses=True
        )
        self.queues = list(settings.queues)
        self.weights = [settings.queues[q] for q in self.queues]
        self.rng = random.Random()
        self.processing_key = f"tf:processing:{self.id}"
        self._dequeue = self.redis.register_script((settings.lua_dir / "dequeue.lua").read_text())
        self._stop = threading.Event()
        self.last_was_useful = False
        self.log = get_logger(worker_id=self.id)

    # ---- lifecycle -----------------------------------------------------------------------

    def request_stop(self, *_: object) -> None:
        """Graceful stop: finish the current job, then exit the loop."""
        if not self._stop.is_set():
            self.log.info("stop requested; finishing current job")
        self._stop.set()

    def install_signal_handlers(self) -> None:
        signal.signal(signal.SIGTERM, self.request_stop)
        signal.signal(signal.SIGINT, self.request_stop)

    def register(self, store: Store) -> None:
        store.register_worker(self.id, socket.gethostname(), os.getpid(), self.queues)

    def run(self) -> None:
        self.register(self.store)
        zero_init(self.registry.names(), self.queues)
        serve(self.settings.metrics_port)
        # The heartbeat uses its own DB connection: psycopg connections serialize access.
        heartbeat = Heartbeat(
            self.id,
            self.redis,
            Store(self.settings.database_url),
            self.settings.heartbeat_interval_s,
            self.settings.alive_ttl_s,
            register=self.register,
        )
        heartbeat.start()
        self.log.info("worker started", queues=self.settings.queues, tasks=self.registry.names())
        idle_ms = self.settings.idle_sleep_min_ms
        clean_exit = False
        try:
            while not self._stop.is_set():
                # Handing a job back (no handler / no HTTP role) or skipping a duplicate is NOT
                # useful work: keep backing off, so workers that can't run a job don't win every
                # race against the one worker that can (ISSUE-024).
                if self.run_once() and self.last_was_useful:
                    idle_ms = self.settings.idle_sleep_min_ms
                else:
                    # Exponential idle backoff keeps Redis load low when queues are empty.
                    self._stop.wait(idle_ms / 1000)
                    idle_ms = min(idle_ms * 2, self.settings.idle_sleep_max_ms)
            clean_exit = True
        finally:
            # Crash-only design: on an infrastructure error (Postgres/Redis unreachable) we do
            # NOT deregister. We stop beating and exit non-zero; the orchestrator restarts us,
            # and the reaper recovers whatever is left in our processing list once the alive
            # key expires. One recovery path for every failure, and it is the tested one.
            heartbeat.stop(deregister=clean_exit)
            heartbeat.store.close()
            if clean_exit:
                self.store.set_worker_status(self.id, "stopped")
                self.log.info("worker stopped")
            else:
                self.log.error("worker crashed; leaving in-flight jobs for the reaper")

    # ---- work ----------------------------------------------------------------------------

    def dequeue(self) -> str | None:
        keys = [self.processing_key, "tf:paused", *[f"tf:q:{q}" for q in self.queues]]
        res = self._dequeue(keys=keys, args=[self.rng.random(), *self.queues, *self.weights])
        if not res:
            return None
        return str(res[1])

    def run_once(self) -> bool:
        """Process at most one job. Returns True if a job id was taken from Redis."""
        job_id = self.dequeue()
        if job_id is None:
            return False
        self.last_was_useful = self.process(job_id)
        # Only after the outcome is committed in Postgres: if we crash before this line,
        # the reaper finds the id here and recovers it.
        self.redis.lrem(self.processing_key, 1, job_id)
        return True

    def defaults_for(self, job_type: str) -> tuple[int, int] | None:
        """(max_attempts, timeout_s) from @task, else global defaults; None if no handler."""
        spec = self.registry.get(job_type)
        if spec is None:
            return None
        return (
            (spec.max_attempts if spec and spec.max_attempts else DEFAULT_MAX_ATTEMPTS),
            (spec.timeout if spec and spec.timeout else DEFAULT_TIMEOUT_S),
        )

    def effective_max_attempts(self, job: JobRow) -> int:
        """Per-job value wins, then the @task default, then the global default."""
        d = self.defaults_for(job["type"])
        return int(job["max_attempts"] or (d[0] if d else DEFAULT_MAX_ATTEMPTS))

    def effective_timeout_s(self, job: JobRow) -> int:
        d = self.defaults_for(job["type"])
        return int(job["timeout_s"] or (d[1] if d else DEFAULT_TIMEOUT_S))

    @staticmethod
    def _is_http_job(job: JobRow) -> bool:
        return bool(job.get("target_url") or job.get("registered_target"))

    def _can_run(self, job: JobRow) -> bool:
        """HTTP-target jobs need the http_targets role; others need a registered handler."""
        if self._is_http_job(job):
            return self.settings.http_targets
        return self.registry.get(job["type"]) is not None

    def process(self, job_id: str) -> bool:
        """Run one job. Returns True if this worker did useful work (ran a handler)."""
        job = self.store.claim(job_id, self.id, self.defaults_for, self.settings.http_targets)
        if job is None:
            if self.store.requeue_if_early(job_id):
                # Promoted before its run_at by Postgres' clock (e.g. clock skew between
                # hosts). Put it back on the delayed queue instead of dropping it.
                self.log.info("job not due yet; re-delayed", job_id=job_id)
            else:
                self.log.debug(
                    "skipped id (duplicate, cancelled or finished)",
                    job_id=job_id,
                    found=self.store.describe(job_id),  # ISSUE-022 diagnostics
                )
            return False
        # request_id links this job's log lines to the API request that created it.
        log = self.log.bind(
            job_id=job_id, type=job["type"], attempt=job["attempts"], request_id=job["request_id"]
        )
        if not self._can_run(job):
            self._handle_unknown_type(job, log)
            return False
        WAIT_SECONDS.labels(queue=job["queue"]).observe(max(0.0, job["wait_s"]))
        BUSY.set(1)
        try:
            return self._run_claimed(job, log)
        finally:
            BUSY.set(0)

    def _run_claimed(self, job: JobRow, log: Any) -> bool:
        job_id = str(job["id"])
        ctx = JobContext(
            job_id=job_id,
            type=job["type"],
            queue=job["queue"],
            attempt=job["attempts"],
            max_attempts=self.effective_max_attempts(job),
            _log_sink=self.store.add_log,
        )
        started = time.monotonic()

        def elapsed_ms() -> int:
            return int((time.monotonic() - started) * 1000)

        try:
            with time_limit(self.effective_timeout_s(job)):
                result = self._execute(job, ctx)
        except JobTimeout as exc:
            RUN_SECONDS.labels(type=job["type"]).observe(elapsed_ms() / 1000)
            self._on_failure(job, ctx, f"JobTimeout: {exc}", "timed_out", elapsed_ms(), log)
            return True
        except PermanentError as exc:
            RUN_SECONDS.labels(type=job["type"]).observe(elapsed_ms() / 1000)
            JOBS.labels(type=job["type"], outcome="dead").inc()
            error = f"{type(exc).__name__}: {exc}"
            ctx.log(traceback.format_exc(limit=20), level="error")
            self.store.fail_permanently(job, self.id, error, "failed", elapsed_ms())
            log.warning("job failed permanently", error=error)
            return True
        except Exception as exc:  # noqa: BLE001 - handler errors are data, not crashes
            RUN_SECONDS.labels(type=job["type"]).observe(elapsed_ms() / 1000)
            ctx.log(traceback.format_exc(limit=20), level="error")
            self._on_failure(job, ctx, f"{type(exc).__name__}: {exc}", "failed", elapsed_ms(), log)
            return True

        duration_ms = elapsed_ms()
        RUN_SECONDS.labels(type=job["type"]).observe(duration_ms / 1000)
        JOBS.labels(type=job["type"], outcome="succeeded").inc()
        if self.store.complete(job, self.id, to_jsonable(result), duration_ms):
            log.info("job succeeded", duration_ms=duration_ms)
        else:
            log.warning("job finished but was re-assigned meanwhile; result discarded")
        return True

    def release_delay_ms(self, unhandled_s: float) -> int:
        """Hand-back delay grows with how long no worker could run the job: 1 s, rising to 5 s,
        to limit churn when few workers can run a job type (ISSUE-024)."""
        base = self.settings.unknown_type_retry_ms
        return int(min(5000, base + unhandled_s * 1000 / 20))

    def _handle_unknown_type(self, job: JobRow, log: Any) -> None:
        """Mixed fleets (ISSUE-019, ISSUE-021): another worker may be able to run this job
        (it has the handler, or does HTTP dispatch). Release instead of failing, unless no
        capable worker has turned up within the grace period, which starts at the first
        hand-back (ISSUE-035)."""
        if self._is_http_job(job):
            what = "HTTP-target job"
            reason = f"worker {self.id} does not run HTTP-target jobs (http_targets off)"
        else:
            what = f"job type {job['type']!r}"
            reason = f"no handler for job type {job['type']!r} on worker {self.id}"
        if job["unhandled_s"] < self.settings.unknown_type_grace_s:
            self.store.release(job, self.id, self.release_delay_ms(job["unhandled_s"]), reason)
            JOBS.labels(type=job["type"], outcome="released").inc()
            log.info("cannot run here; released for another worker", reason=reason)
            return
        error = (
            f"UnknownTaskError: no worker handled {what} within "
            f"{self.settings.unknown_type_grace_s}s"
        )
        self.store.fail_permanently(job, self.id, error, "failed", 0)
        JOBS.labels(type=job["type"], outcome="dead").inc()
        log.warning("no capable worker within grace period -> dead letter", reason=reason)

    def _on_failure(
        self,
        job: JobRow,
        ctx: JobContext,
        error: str,
        outcome: str,
        duration_ms: int,
        log: Any,
    ) -> None:
        if job["attempts"] < ctx.max_attempts:
            delay = backoff_ms(
                job["attempts"], self.settings.retry_base_ms, self.settings.retry_cap_ms
            )
            self.store.schedule_retry(job, self.id, error, outcome, duration_ms, delay)
            JOBS.labels(
                type=job["type"], outcome="timed_out" if outcome == "timed_out" else "retry"
            ).inc()
            log.warning("job failed; retry scheduled", error=error, retry_in_ms=delay)
        else:
            self.store.fail_permanently(job, self.id, error, outcome, duration_ms)
            JOBS.labels(type=job["type"], outcome="dead").inc()
            log.warning("job failed; out of attempts -> dead letter", error=error)

    def _execute(self, job: JobRow, ctx: JobContext) -> Any:
        if job.get("target_url"):
            return dispatch(
                ctx,
                job["target_url"],
                self.settings.signing_secret,
                job["payload"],
                self.effective_timeout_s(job),
                self.settings.allow_private_targets,
            )
        if target := job.get("registered_target"):
            return dispatch(
                ctx,
                target["url"],
                target["secret"],
                job["payload"],
                self.effective_timeout_s(job),
                self.settings.allow_private_targets,
            )
        spec = self.registry.get(job["type"])
        if spec is None:
            raise UnknownTaskError(f"no handler registered for job type {job['type']!r}")
        return spec.fn(ctx, job["payload"])
