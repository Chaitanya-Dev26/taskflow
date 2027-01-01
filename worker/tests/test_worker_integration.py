"""Worker against real Postgres + Redis (database taskflow_test_py, Redis DB 14)."""

from __future__ import annotations

import time
from typing import Any

import psycopg
import redis

from taskflow_worker.context import JobContext
from taskflow_worker.registry import Registry
from taskflow_worker.runtime import Outcome, Worker

from .conftest import add


def insert_job(db: psycopg.Connection[Any], type_: str, queue: str = "default", **cols: Any) -> str:
    row = db.execute(
        """INSERT INTO jobs (type, queue, state, max_attempts)
           VALUES (%s, %s, 'queued', %s) RETURNING id""",
        (type_, queue, cols.get("max_attempts")),
    ).fetchone()
    assert row is not None
    return str(row[0])


def job(db: psycopg.Connection[Any], job_id: str) -> tuple[Any, ...]:
    row = db.execute(
        "SELECT state, attempts, result, last_error FROM jobs WHERE id = %s", (job_id,)
    ).fetchone()
    assert row is not None
    return tuple(row)


def test_runs_a_job_to_success_and_records_attempt_and_logs(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, registry: Registry
) -> None:
    def hello(ctx: JobContext, payload: dict[str, Any]) -> dict[str, Any]:
        ctx.log("hi there")
        return {"echo": payload, "attempt": ctx.attempt}

    add(registry, "hello", hello)
    jid = insert_job(db, "hello")
    r.lpush("tf:q:default", jid)

    assert worker.run_once() is True
    state, attempts, result, err = job(db, jid)
    assert (state, attempts, err) == ("succeeded", 1, None)
    assert result == {"echo": {}, "attempt": 1}
    outcome = db.execute("SELECT outcome FROM job_attempts WHERE job_id = %s", (jid,)).fetchone()
    assert outcome is not None and outcome[0] == "succeeded"
    logs = db.execute("SELECT message FROM job_logs WHERE job_id = %s", (jid,)).fetchall()
    assert [row[0] for row in logs] == ["hi there"]
    assert r.llen(worker.processing_key) == 0, "processing list must be cleaned up"


def test_duplicate_ids_in_redis_run_the_job_only_once(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, registry: Registry
) -> None:
    calls: list[str] = []
    add(registry, "count", lambda ctx, p: calls.append(ctx.job_id))
    jid = insert_job(db, "count")
    r.lpush("tf:q:default", jid, jid)  # e.g. the relay crashed after push, before delete

    assert worker.run_once() and worker.run_once()
    assert calls == [jid]
    assert job(db, jid)[:2] == ("succeeded", 1)


def test_weighted_priority_serves_queues_roughly_6_3_1_and_never_starves_low(
    worker: Worker, r: redis.Redis
) -> None:
    # Ids don't need DB rows: we only exercise dequeue.lua here.
    for q in ("high", "default", "low"):
        r.lpush(f"tf:q:{q}", *[f"{q}-{i}" for i in range(1000)])
    worker.rng.seed(1234)
    picks = {"high": 0, "default": 0, "low": 0}
    for _ in range(1000):
        job_id = worker.dequeue()
        assert job_id is not None
        picks[job_id.split("-")[0]] += 1
    assert 540 <= picks["high"] <= 660
    assert 240 <= picks["default"] <= 360
    assert 60 <= picks["low"] <= 140, "low must keep ~10% even while high is busy"


def test_empty_queues_do_not_consume_their_share(worker: Worker, r: redis.Redis) -> None:
    r.lpush("tf:q:low", "only-low-1", "only-low-2")
    assert worker.dequeue() == "only-low-1"
    assert worker.dequeue() == "only-low-2"
    assert worker.dequeue() is None


def test_paused_queue_is_skipped(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, registry: Registry
) -> None:
    add(registry, "rec", lambda ctx, p: None)
    r.lpush("tf:q:high", insert_job(db, "rec", "high"))
    r.sadd("tf:paused", "high")
    assert worker.run_once() is False
    r.srem("tf:paused", "high")
    assert worker.run_once() is True


def test_handler_exception_on_last_attempt_marks_job_dead(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, registry: Registry
) -> None:
    def boom(ctx: JobContext, payload: dict[str, Any]) -> None:
        raise ValueError("bad input")

    add(registry, "boom", boom)
    jid = insert_job(db, "boom", max_attempts=1)
    r.lpush("tf:q:default", jid)
    worker.run_once()
    state, _, _, err = job(db, jid)
    assert state == "dead"
    assert err == "ValueError: bad input"


def test_unknown_job_type_is_released_not_failed_and_runs_on_a_capable_worker(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis
) -> None:
    """Mixed fleet: a worker without the handler must hand the job to one that has it."""
    jid = insert_job(db, "shop_email")
    r.lpush("tf:q:default", jid)
    worker.run_once()  # this worker has no handler for shop_email

    row = db.execute(
        "SELECT state, attempts, max_attempts, last_error FROM jobs WHERE id = %s", (jid,)
    ).fetchone()
    assert row is not None
    state, attempts, max_attempts, err = row
    assert (state, attempts, max_attempts) == ("queued", 0, None)  # no attempt used, no defaults
    assert "no handler" in err
    assert db.execute("SELECT count(*) FROM job_attempts WHERE job_id = %s", (jid,)).fetchone() == (
        0,
    )
    assert db.execute("SELECT target FROM outbox WHERE job_id = %s", (jid,)).fetchone() == (
        "delayed",
    )

    # A shop worker that has the handler (with its own @task defaults) picks it up.
    shop_registry = Registry()
    add(shop_registry, "shop_email", lambda ctx, p: {"sent": True}, max_attempts=7)
    shop = Worker(
        worker.settings, shop_registry, store=worker.store, redis_client=r, worker_id="shop-1"
    )
    worker.store.register_worker("shop-1", "h", 2, ["default"])
    db.execute("UPDATE jobs SET run_at = now() WHERE id = %s", (jid,))
    r.lpush("tf:q:default", jid)
    shop.run_once()
    final = db.execute(
        "SELECT state, attempts, max_attempts FROM jobs WHERE id = %s", (jid,)
    ).fetchone()
    assert final == ("succeeded", 1, 7)


def test_unknown_job_type_is_dead_lettered_after_the_grace_period(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis
) -> None:
    jid = insert_job(db, "nobody_handles_this")
    db.execute("UPDATE jobs SET unhandled_since = now() - interval '1 hour' WHERE id = %s", (jid,))
    r.lpush("tf:q:default", jid)
    worker.run_once()
    state, _, _, err = job(db, jid)
    assert state == "dead" and "no worker handled job type" in err


def test_old_job_is_handed_back_the_first_time_a_worker_cannot_run_it(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis
) -> None:
    """ISSUE-035: a job delayed by an hour (or stuck in a long backlog) is old before any worker
    sees it. Its age says nothing about whether a capable worker exists."""
    jid = insert_job(db, "shop_email")
    db.execute("UPDATE jobs SET created_at = now() - interval '1 hour' WHERE id = %s", (jid,))
    r.lpush("tf:q:default", jid)
    worker.run_once()
    assert job(db, jid)[:2] == ("queued", 0)


def test_grace_period_runs_from_the_first_hand_back(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis
) -> None:
    jid = insert_job(db, "shop_email")
    r.lpush("tf:q:default", jid)
    worker.run_once()
    first = db.execute("SELECT unhandled_since FROM jobs WHERE id = %s", (jid,)).fetchone()
    assert first is not None and first[0] is not None

    db.execute("UPDATE jobs SET run_at = now() WHERE id = %s", (jid,))
    r.lpush("tf:q:default", jid)
    worker.run_once()  # a second hand-back must not restart the clock
    assert db.execute("SELECT unhandled_since FROM jobs WHERE id = %s", (jid,)).fetchone() == first


def test_running_on_a_capable_worker_resets_the_grace_period(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, registry: Registry
) -> None:
    """A capable worker exists, so a later retry must get a full grace period again."""

    def boom(ctx: JobContext, payload: dict[str, Any]) -> None:
        raise RuntimeError("try again")

    add(registry, "shop_email", boom)
    jid = insert_job(db, "shop_email", max_attempts=5)
    db.execute("UPDATE jobs SET unhandled_since = now() - interval '9 min' WHERE id = %s", (jid,))
    r.lpush("tf:q:default", jid)
    worker.run_once()
    row = db.execute("SELECT state, unhandled_since FROM jobs WHERE id = %s", (jid,)).fetchone()
    assert row == ("retrying", None)


def test_claim_fills_effective_defaults_into_the_row(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, registry: Registry
) -> None:
    add(registry, "t", lambda c, p: None, max_attempts=6, timeout=11)
    jid = insert_job(db, "t")
    r.lpush("tf:q:default", jid)
    worker.run_once()
    row = db.execute("SELECT max_attempts, timeout_s FROM jobs WHERE id = %s", (jid,)).fetchone()
    assert row is not None and tuple(row) == (6, 11)


def test_effective_max_attempts_resolution(worker: Worker, registry: Registry) -> None:
    add(registry, "t", lambda c, p: None, max_attempts=7)
    assert worker.effective_max_attempts({"type": "t", "max_attempts": None}) == 7
    assert worker.effective_max_attempts({"type": "t", "max_attempts": 2}) == 2
    assert worker.effective_max_attempts({"type": "other", "max_attempts": None}) == 3


def test_outcome_of_running_handing_back_and_skipping(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, registry: Registry
) -> None:
    """The poll loop's speed depends on this. Handing a job back must slow it down, or useless
    workers starve the capable one (ISSUE-024)."""
    add(registry, "known", lambda ctx, p: None)
    unknown = insert_job(db, "shop_only_type")
    known = insert_job(db, "known")

    r.lpush("tf:q:default", unknown)
    assert worker.run_once() is True and worker.last_outcome is Outcome.HANDED_BACK

    r.lpush("tf:q:default", known)
    assert worker.run_once() is True and worker.last_outcome is Outcome.RAN

    r.lpush("tf:q:default", known)  # a duplicate
    assert worker.run_once() is True and worker.last_outcome is Outcome.SKIPPED


def test_cancelled_ids_do_not_delay_the_next_job(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, registry: Registry
) -> None:
    """ISSUE-038: each skipped id used to cost the idle backoff, up to 200 ms."""
    started: list[float] = []

    def handler(ctx: JobContext, payload: dict[str, Any]) -> None:
        started.append(time.monotonic())
        worker.request_stop()

    add(registry, "real", handler)
    for _ in range(20):
        jid = insert_job(db, "real")
        db.execute("UPDATE jobs SET state = 'cancelled' WHERE id = %s", (jid,))
        r.lpush("tf:q:default", jid)
    r.lpush("tf:q:default", insert_job(db, "real"))

    begin = time.monotonic()
    worker.run()
    assert started[0] - begin < 1.5  # about 3 s when every skip waits


def test_release_delay_grows_with_age_and_is_capped(worker: Worker) -> None:
    assert worker.release_delay_ms(0) == 1000
    assert worker.release_delay_ms(40) == 3000
    assert worker.release_delay_ms(10_000) == 5000
