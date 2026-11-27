"""Phase 4: cancellation and recovery from a Redis wipe (worker side)."""

from __future__ import annotations

import time
from typing import Any

import psycopg
import redis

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
