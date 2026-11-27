"""The worker loop: dequeue (Redis) -> claim (Postgres) -> run handler -> record outcome."""

from __future__ import annotations

import json
import os
import secrets
import signal
import socket
import threading
import time
import traceback
from typing import Any

import redis

from .config import Settings
from .context import JobContext
from .logging import get_logger
from .registry import Registry
from .store import JobRow, Store

DEFAULT_MAX_ATTEMPTS = 3
DEFAULT_TIMEOUT_S = 30


class UnknownTaskError(Exception):
    pass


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
        self.queues = settings.queues
        self.processing_key = f"tf:processing:{self.id}"
        self._dequeue = self.redis.register_script((settings.lua_dir / "dequeue.lua").read_text())
        self._stop = threading.Event()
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

    def run(self) -> None:
        self.store.register_worker(self.id, socket.gethostname(), os.getpid(), self.queues)
        self.log.info("worker started", queues=self.queues, tasks=self.registry.names())
        idle_ms = self.settings.idle_sleep_min_ms
        try:
            while not self._stop.is_set():
                if self.run_once():
                    idle_ms = self.settings.idle_sleep_min_ms
                else:
                    # Exponential idle backoff keeps Redis load low when queues are empty.
                    self._stop.wait(idle_ms / 1000)
                    idle_ms = min(idle_ms * 2, self.settings.idle_sleep_max_ms)
        finally:
            self.store.set_worker_status(self.id, "stopped")
            self.log.info("worker stopped")

    # ---- work ----------------------------------------------------------------------------

    def dequeue(self) -> str | None:
        keys = [self.processing_key, "tf:paused", *[f"tf:q:{q}" for q in self.queues]]
        res = self._dequeue(keys=keys, args=self.queues)
        if not res:
            return None
        return str(res[1])

    def run_once(self) -> bool:
        """Process at most one job. Returns True if a job id was taken from Redis."""
        job_id = self.dequeue()
        if job_id is None:
            return False
        try:
            self.process(job_id)
        finally:
            self.redis.lrem(self.processing_key, 1, job_id)
        return True

    def process(self, job_id: str) -> None:
        job = self.store.claim(job_id, self.id)
        if job is None:
            self.log.debug("skipped id (duplicate, cancelled or finished)", job_id=job_id)
            return
        log = self.log.bind(job_id=job_id, type=job["type"], attempt=job["attempts"])
        ctx = JobContext(
            job_id=job_id,
            type=job["type"],
            queue=job["queue"],
            attempt=job["attempts"],
            max_attempts=self.effective_max_attempts(job),
            _log_sink=self.store.add_log,
        )
        started = time.monotonic()
        try:
            result = self._execute(job, ctx)
        except Exception as exc:  # noqa: BLE001 - handler errors are data, not crashes
            duration_ms = int((time.monotonic() - started) * 1000)
            error = f"{type(exc).__name__}: {exc}"
            ctx.log(traceback.format_exc(limit=20), level="error")
            self.store.fail_permanently(job, self.id, error, duration_ms)
            log.warning("job failed", error=error, duration_ms=duration_ms)
            return
        duration_ms = int((time.monotonic() - started) * 1000)
        if self.store.complete(job, self.id, to_jsonable(result), duration_ms):
            log.info("job succeeded", duration_ms=duration_ms)
        else:
            log.warning("job finished but was re-assigned meanwhile; result discarded")

    def effective_max_attempts(self, job: JobRow) -> int:
        """Per-job value wins, then the @task default, then the global default."""
        spec = self.registry.get(job["type"])
        return int(job["max_attempts"] or (spec and spec.max_attempts) or DEFAULT_MAX_ATTEMPTS)

    def effective_timeout_s(self, job: JobRow) -> int:
        spec = self.registry.get(job["type"])
        return int(job["timeout_s"] or (spec and spec.timeout) or DEFAULT_TIMEOUT_S)

    def _execute(self, job: JobRow, ctx: JobContext) -> Any:
        spec = self.registry.get(job["type"])
        if spec is None:
            raise UnknownTaskError(f"no handler registered for job type {job['type']!r}")
        return spec.fn(ctx, job["payload"])
