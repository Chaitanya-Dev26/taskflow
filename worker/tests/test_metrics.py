"""Phase 6: worker metrics are recorded for every outcome."""

from __future__ import annotations

from typing import Any

import psycopg
import redis
from prometheus_client import REGISTRY

from taskflow_worker.context import JobContext
from taskflow_worker.errors import PermanentError
from taskflow_worker.registry import Registry
from taskflow_worker.runtime import Worker

from .conftest import add


def sample(name: str, **labels: str) -> float:
    return REGISTRY.get_sample_value(name, labels) or 0.0


def enqueue(db: psycopg.Connection[Any], r: redis.Redis, type_: str, **cols: Any) -> str:
    row = db.execute(
        """INSERT INTO jobs (type, queue, state, max_attempts, request_id)
           VALUES (%s, 'high', 'queued', %s, 'req-metrics-1') RETURNING id""",
        (type_, cols.get("max_attempts", 3)),
    ).fetchone()
    assert row is not None
    r.lpush("tf:q:high", str(row[0]))
    return str(row[0])


def test_success_retry_dead_and_release_are_counted(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, registry: Registry
) -> None:
    def ok(ctx: JobContext, p: dict[str, Any]) -> None:
        return None

    def boom(ctx: JobContext, p: dict[str, Any]) -> None:
        raise RuntimeError("x")

    def bad(ctx: JobContext, p: dict[str, Any]) -> None:
        raise PermanentError("x")

    add(registry, "m_ok", ok)
    add(registry, "m_boom", boom)
    add(registry, "m_bad", bad)
    before = {
        k: sample("tf_worker_jobs_total", type=t, outcome=o)
        for k, (t, o) in {
            "ok": ("m_ok", "succeeded"),
            "retry": ("m_boom", "retry"),
            "dead": ("m_bad", "dead"),
            "released": ("m_unknown", "released"),
        }.items()
    }
    runs_before = sample("tf_worker_job_run_seconds_count", type="m_ok")
    waits_before = sample("tf_worker_job_wait_seconds_count", queue="high")

    for t in ("m_ok", "m_boom", "m_bad", "m_unknown"):
        enqueue(db, r, t)
        worker.run_once()

    assert sample("tf_worker_jobs_total", type="m_ok", outcome="succeeded") == before["ok"] + 1
    assert sample("tf_worker_jobs_total", type="m_boom", outcome="retry") == before["retry"] + 1
    assert sample("tf_worker_jobs_total", type="m_bad", outcome="dead") == before["dead"] + 1
    assert (
        sample("tf_worker_jobs_total", type="m_unknown", outcome="released")
        == before["released"] + 1
    )
    assert sample("tf_worker_job_run_seconds_count", type="m_ok") == runs_before + 1
    # wait is observed for the 3 jobs this worker could run, not for the released one
    assert sample("tf_worker_job_wait_seconds_count", queue="high") == waits_before + 3
    assert sample("tf_worker_busy") == 0


def test_claim_returns_request_id_for_log_correlation(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis
) -> None:
    jid = enqueue(db, r, "anything")
    job = worker.store.claim(jid, worker.id, worker.defaults_for)
    assert job is not None and job["request_id"] == "req-metrics-1"


def test_zero_init_exports_series_before_first_event() -> None:
    from taskflow_worker.metrics import zero_init

    zero_init(["never_run_type"], ["low"])
    for outcome in ("succeeded", "retry", "timed_out", "dead", "released"):
        assert (
            REGISTRY.get_sample_value(
                "tf_worker_jobs_total", {"type": "never_run_type", "outcome": outcome}
            )
            == 0.0
        )
    # Shared registry: earlier tests may already have counted real 5xx dispatches, so the
    # point here is that the series EXISTS (is exported), not its value.
    assert (
        REGISTRY.get_sample_value("tf_worker_http_dispatch_total", {"status_class": "3xx"})
        is not None
    )
