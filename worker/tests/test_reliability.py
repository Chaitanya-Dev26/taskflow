"""Phase 2: retries, dead-lettering, timeouts, heartbeats, fencing, crash behaviour."""

from __future__ import annotations

import threading
import time
from typing import Any

import psycopg
import pytest
import redis

from taskflow_worker.context import JobContext
from taskflow_worker.errors import JobTimeout, PermanentError
from taskflow_worker.heartbeat import Heartbeat
from taskflow_worker.registry import Registry
from taskflow_worker.runtime import Worker
from taskflow_worker.store import Store
from taskflow_worker.timeouts import hold_timeout, time_limit

from .conftest import TEST_DB_URL, add


def insert_job(db: psycopg.Connection[Any], type_: str, **cols: Any) -> str:
    row = db.execute(
        """INSERT INTO jobs (type, queue, state, max_attempts, timeout_s)
           VALUES (%s, 'default', 'queued', %s, %s) RETURNING id""",
        (type_, cols.get("max_attempts"), cols.get("timeout_s")),
    ).fetchone()
    assert row is not None
    return str(row[0])


def fetch(db: psycopg.Connection[Any], sql: str, *params: Any) -> list[tuple[Any, ...]]:
    return [tuple(r) for r in db.execute(sql, params).fetchall()]


def fail_always(ctx: JobContext, payload: dict[str, Any]) -> None:
    raise RuntimeError("downstream unavailable")


def test_failure_with_attempts_left_schedules_a_delayed_retry_via_outbox(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, registry: Registry
) -> None:
    add(registry, "fail", fail_always)
    jid = insert_job(db, "fail", max_attempts=3)
    r.lpush("tf:q:default", jid)
    worker.run_once()

    [(state, attempts, err, future)] = fetch(
        db, "SELECT state, attempts, last_error, run_at > now() FROM jobs WHERE id = %s", jid
    )
    assert (state, attempts, err) == ("retrying", 1, "RuntimeError: downstream unavailable")
    outbox = fetch(db, "SELECT target FROM outbox WHERE job_id = %s", jid)
    # Delay is random in [0, 1000ms]; it is 'delayed' unless the jitter rolled exactly 0.
    assert outbox in ([("delayed",)], [("ready",)])
    if outbox == [("delayed",)]:
        assert future is True
    assert fetch(db, "SELECT outcome FROM job_attempts WHERE job_id = %s", jid) == [("failed",)]


def test_failure_on_last_attempt_goes_to_dead_letter_without_outbox(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, registry: Registry
) -> None:
    add(registry, "fail", fail_always)
    jid = insert_job(db, "fail", max_attempts=2)
    for _ in range(2):
        db.execute("UPDATE jobs SET run_at = now() WHERE id = %s", (jid,))
        db.execute("DELETE FROM outbox")
        r.lpush("tf:q:default", jid)
        worker.run_once()

    assert fetch(db, "SELECT state, attempts FROM jobs WHERE id = %s", jid) == [("dead", 2)]
    assert fetch(db, "SELECT count(*) FROM outbox") == [(0,)]
    outcomes = fetch(
        db, "SELECT outcome FROM job_attempts WHERE job_id = %s ORDER BY attempt_no", jid
    )
    assert outcomes == [("failed",), ("failed",)]


def test_permanent_error_skips_remaining_attempts(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, registry: Registry
) -> None:
    def bad_payload(ctx: JobContext, payload: dict[str, Any]) -> None:
        raise PermanentError("payload.email is required")

    add(registry, "validate", bad_payload)
    jid = insert_job(db, "validate", max_attempts=10)
    r.lpush("tf:q:default", jid)
    worker.run_once()
    assert fetch(db, "SELECT state, attempts, last_error FROM jobs WHERE id = %s", jid) == [
        ("dead", 1, "PermanentError: payload.email is required")
    ]


def test_timeout_interrupts_handler_and_records_timed_out(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, registry: Registry
) -> None:
    def sneaky(ctx: JobContext, payload: dict[str, Any]) -> None:
        try:  # noqa: SIM105 - deliberately mimics a sloppy handler
            time.sleep(5)
        except Exception:  # a broad except must NOT swallow the timeout
            pass
        time.sleep(5)

    add(registry, "sleepy", sneaky)
    jid = insert_job(db, "sleepy", max_attempts=1, timeout_s=1)
    r.lpush("tf:q:default", jid)
    started = time.monotonic()
    worker.run_once()
    assert time.monotonic() - started < 3, "timeout must interrupt the handler"
    [(state, err)] = fetch(db, "SELECT state, last_error FROM jobs WHERE id = %s", jid)
    assert state == "dead" and err.startswith("JobTimeout")
    assert fetch(db, "SELECT outcome FROM job_attempts WHERE job_id = %s", jid) == [("timed_out",)]


def test_timeout_during_a_log_write_is_recorded_and_the_worker_survives(
    worker: Worker,
    db: psycopg.Connection[Any],
    r: redis.Redis,
    registry: Registry,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """ISSUE-037: the alarm used to interrupt the INSERT and leave the connection unusable."""
    add_log = worker.store.add_log

    def slow_add_log(*args: Any) -> None:
        worker.store.conn.execute("SELECT pg_sleep(1.3)")  # the 1 s timeout fires in here
        add_log(*args)

    monkeypatch.setattr(worker.store, "add_log", slow_add_log)
    after_log: list[str] = []

    def chatty(ctx: JobContext, payload: dict[str, Any]) -> None:
        ctx.log("step 1")
        after_log.append("kept running")

    add(registry, "chatty", chatty)
    jid = insert_job(db, "chatty", max_attempts=1, timeout_s=1)
    r.lpush("tf:q:default", jid)
    worker.run_once()

    [(state, err)] = fetch(db, "SELECT state, last_error FROM jobs WHERE id = %s", jid)
    assert state == "dead" and err.startswith("JobTimeout")
    assert fetch(db, "SELECT message FROM job_logs WHERE job_id = %s", jid) == [("step 1",)]
    assert after_log == [], "the handler must stop as soon as the log line is written"


def test_hold_timeout_only_delays_a_timeout_that_fires_inside_it() -> None:
    steps: list[str] = []
    with pytest.raises(JobTimeout), time_limit(0.1):
        with hold_timeout():
            time.sleep(0.2)
            steps.append("held block finished")
        steps.append("never reached")
    assert steps == ["held block finished"]

    with pytest.raises(JobTimeout), time_limit(0.1):
        with hold_timeout():
            pass
        time.sleep(5)  # a later timeout is raised at once, as before


def test_hold_timeout_in_another_thread_does_not_delay_the_main_thread() -> None:
    release = threading.Event()

    def hold() -> None:
        with hold_timeout():
            release.wait(5)

    thread = threading.Thread(target=hold)
    thread.start()
    started = time.monotonic()
    try:
        with pytest.raises(JobTimeout), time_limit(0.1):
            time.sleep(5)
        assert time.monotonic() - started < 2
    finally:
        release.set()
        thread.join()


def test_completion_is_fenced_when_job_was_reassigned(
    worker: Worker, db: psycopg.Connection[Any], registry: Registry
) -> None:
    add(registry, "x", lambda c, p: None)
    jid = insert_job(db, "x")
    job = worker.store.claim(jid, worker.id, worker.defaults_for)
    assert job is not None
    # Meanwhile the reaper re-queued it and another worker claimed attempt 2.
    db.execute("UPDATE jobs SET attempts = 2, worker_id = 'other' WHERE id = %s", (jid,))
    assert worker.store.complete(job, worker.id, {"stale": True}, 5) is False
    assert fetch(db, "SELECT state, result FROM jobs WHERE id = %s", jid) == [("running", None)]


def test_heartbeat_sets_alive_key_with_ttl_and_deregisters_on_clean_stop(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis
) -> None:
    store = Store(TEST_DB_URL)
    hb = Heartbeat(worker.id, r, store, interval_s=0.1, ttl_s=2)
    hb.start()
    try:
        assert r.sismember("tf:workers", worker.id)
        assert 0 < r.ttl(f"tf:alive:{worker.id}") <= 2
        before = fetch(db, "SELECT last_heartbeat_at FROM workers WHERE id = %s", worker.id)
        time.sleep(0.35)
        after = fetch(db, "SELECT last_heartbeat_at FROM workers WHERE id = %s", worker.id)
        assert after[0][0] > before[0][0]
    finally:
        hb.stop(deregister=True)
        store.close()
    assert not r.sismember("tf:workers", worker.id)
    assert not r.exists(f"tf:alive:{worker.id}")


def test_infrastructure_error_crashes_worker_without_deregistering(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, registry: Registry
) -> None:
    add(registry, "x", lambda c, p: None)
    jid = insert_job(db, "x")
    r.lpush("tf:q:default", jid)

    def broken_claim(*_: Any) -> None:
        raise psycopg.OperationalError("connection lost")

    worker.store.claim = broken_claim  # type: ignore[method-assign]
    with pytest.raises(psycopg.OperationalError):
        worker.run()

    # Still registered and the id is still in the processing list -> the reaper will recover it.
    assert r.sismember("tf:workers", worker.id)
    assert r.lrange(worker.processing_key, 0, -1) == [jid]


def test_job_promoted_too_early_is_re_delayed_not_dropped(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, registry: Registry
) -> None:
    """Clock skew: the promoter's clock is ahead of Postgres'. The claim must not lose the job."""
    calls: list[str] = []
    add(registry, "later", lambda ctx, p: calls.append("ran"))
    row = db.execute(
        """INSERT INTO jobs (type, queue, state, run_at)
           VALUES ('later', 'default', 'scheduled', now() + interval '1 hour') RETURNING id"""
    ).fetchone()
    assert row is not None
    jid = str(row[0])
    r.lpush("tf:q:default", jid)  # promoted early

    worker.run_once()
    assert calls == []
    assert fetch(db, "SELECT state FROM jobs WHERE id = %s", jid) == [("scheduled",)]
    assert fetch(db, "SELECT target FROM outbox WHERE job_id = %s", jid) == [("delayed",)]


def test_parse_queues() -> None:
    from taskflow_worker.config import parse_queues

    assert parse_queues("high:6,default:3,low:1") == {"high": 6, "default": 3, "low": 1}
    assert parse_queues("high, low") == {"high": 6, "low": 1}
    assert parse_queues("custom") == {"custom": 1}
    with pytest.raises(ValueError):
        parse_queues("")
