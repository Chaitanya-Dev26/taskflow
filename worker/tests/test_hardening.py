"""Cancellation, and recovery from a Redis wipe or a frozen worker (worker side)."""

from __future__ import annotations

import time
from typing import Any

import psycopg
import redis

from taskflow_worker.context import JobContext
from taskflow_worker.heartbeat import Heartbeat
from taskflow_worker.registry import Registry
from taskflow_worker.runtime import Worker
from taskflow_worker.store import Store

from .conftest import TEST_DB_URL, add


def test_cancelled_job_is_never_run(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, registry: Registry
) -> None:
    calls: list[str] = []
    add(registry, "x", lambda ctx, p: calls.append("ran"))
    row = db.execute(
        "INSERT INTO jobs (type, queue, state) VALUES ('x', 'default', 'cancelled') RETURNING id"
    ).fetchone()
    assert row is not None
    r.lpush("tf:q:default", str(row[0]))  # its id was already in Redis when it was cancelled
    assert worker.run_once() is True
    assert calls == []
    assert r.llen(worker.processing_key) == 0


def test_heartbeat_re_registers_worker_after_redis_wipe(worker: Worker, r: redis.Redis) -> None:
    store = Store(TEST_DB_URL)
    hb = Heartbeat(worker.id, r, store, interval_s=0.1, ttl_s=2)
    hb.start()
    try:
        r.flushdb()  # simulated FLUSHALL / empty replacement Redis
        deadline = time.monotonic() + 2
        while time.monotonic() < deadline and not r.sismember("tf:workers", worker.id):
            time.sleep(0.05)
        assert r.sismember("tf:workers", worker.id), "worker must re-register after a wipe"
        assert r.exists(f"tf:alive:{worker.id}")
    finally:
        hb.stop(deregister=True)
        store.close()


# ---- ISSUE-034: a worker that froze (e.g. laptop sleep) was declared dead, then resumed -------


def worker_status(db: psycopg.Connection[Any], worker_id: str) -> str | None:
    row = db.execute("SELECT status FROM workers WHERE id = %s", (worker_id,)).fetchone()
    return None if row is None else str(row[0])


def test_heartbeat_revives_a_worker_that_was_declared_dead(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis
) -> None:
    db.execute("UPDATE workers SET status = 'dead' WHERE id = %s", (worker.id,))
    Heartbeat(worker.id, r, worker.store, interval_s=1, ttl_s=2).beat()
    assert worker_status(db, worker.id) == "active"


def test_heartbeat_does_not_revive_a_worker_that_stopped_cleanly(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis
) -> None:
    worker.store.set_worker_status(worker.id, "stopped")
    Heartbeat(worker.id, r, worker.store, interval_s=1, ttl_s=2).beat()
    assert worker_status(db, worker.id) == "stopped"


def test_claiming_a_job_revives_a_worker_that_was_declared_dead(
    worker: Worker, db: psycopg.Connection[Any], registry: Registry
) -> None:
    """A resumed worker can claim before its next heartbeat. The claim itself must prove it is
    alive, or the Postgres sweep would take the new job away from it."""
    add(registry, "x", lambda ctx, p: None)
    db.execute(
        """UPDATE workers SET status = 'dead', last_heartbeat_at = now() - interval '1 hour'
            WHERE id = %s""",
        (worker.id,),
    )
    row = db.execute(
        "INSERT INTO jobs (type, queue, state) VALUES ('x', 'default', 'queued') RETURNING id"
    ).fetchone()
    assert row is not None
    assert worker.store.claim(str(row[0]), worker.id, worker.defaults_for) is not None

    state = db.execute(
        """SELECT status, current_job_id, last_heartbeat_at > now() - interval '10 seconds'
             FROM workers WHERE id = %s""",
        (worker.id,),
    ).fetchone()
    assert state == ("active", row[0], True)


def test_running_worker_re_registers_after_its_row_was_pruned(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, registry: Registry
) -> None:
    """Dead rows are deleted after 24 h, so a worker frozen for longer resumes without one."""
    seen: list[str | None] = []

    def prune_me_then_wait(ctx: JobContext, payload: dict[str, Any]) -> None:
        db.execute("DELETE FROM workers WHERE id = %s", (worker.id,))
        deadline = time.monotonic() + 2
        while time.monotonic() < deadline and worker_status(db, worker.id) is None:
            time.sleep(0.05)
        seen.append(worker_status(db, worker.id))
        worker.request_stop()

    add(registry, "prune", prune_me_then_wait)
    row = db.execute(
        "INSERT INTO jobs (type, queue, state) VALUES ('prune', 'default', 'queued') RETURNING id"
    ).fetchone()
    assert row is not None
    r.lpush("tf:q:default", str(row[0]))
    worker.run()
    assert seen == ["active"]
