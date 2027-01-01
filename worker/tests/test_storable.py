"""ISSUE-036: whatever a handler or an HTTP target returns, raises or logs must never stop the
worker, even when Postgres can't store it (NaN, null characters, lone surrogates, huge ints)."""

from __future__ import annotations

from typing import Any

import psycopg
import pytest
import redis

from taskflow_worker.context import JobContext
from taskflow_worker.errors import PermanentError
from taskflow_worker.registry import Registry
from taskflow_worker.runtime import Worker

from .conftest import add


class Unprintable(Exception):
    def __str__(self) -> str:
        raise RuntimeError("broken __str__")

    __repr__ = __str__


def deeply_nested(depth: int = 100_000) -> list[Any]:
    out: list[Any] = []
    for _ in range(depth):
        out = [out]
    return out


def run_job(
    db: psycopg.Connection[Any], r: redis.Redis, worker: Worker, **cols: Any
) -> tuple[str, Any, str | None]:
    row = db.execute(
        """INSERT INTO jobs (type, queue, state, max_attempts)
           VALUES ('t', 'default', 'queued', %s) RETURNING id""",
        (cols.get("max_attempts", 1),),
    ).fetchone()
    assert row is not None
    r.lpush("tf:q:default", str(row[0]))
    assert worker.run_once() is True  # raises if the worker would have crashed
    out = db.execute(
        "SELECT state, result, last_error FROM jobs WHERE id = %s", (row[0],)
    ).fetchone()
    assert out is not None
    return out[0], out[1], out[2]


@pytest.mark.parametrize(
    ("value", "stored"),
    [
        (float("nan"), None),
        ({"score": float("inf"), "ok": 1.5}, {"score": None, "ok": 1.5}),
        ({"te\x00xt": ["a\x00b"]}, {"te\ufffdxt": ["a\ufffdb"]}),
        ("half an emoji \ud83d", "half an emoji \ufffd"),
        ({"emoji": "😀", "path": "C:\\u0000"}, {"emoji": "😀", "path": "C:\\u0000"}),
    ],
)
def test_unstorable_values_in_a_result_are_replaced(
    worker: Worker,
    db: psycopg.Connection[Any],
    r: redis.Redis,
    registry: Registry,
    value: Any,
    stored: Any,
) -> None:
    add(registry, "t", lambda ctx, p: value)
    assert run_job(db, r, worker) == ("succeeded", stored, None)


@pytest.mark.parametrize("make", [lambda: 10**5000, deeply_nested, Unprintable])
def test_results_that_cannot_be_serialised_still_complete_the_job(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, registry: Registry, make: Any
) -> None:
    add(registry, "t", lambda ctx, p: make())
    state, result, _ = run_job(db, r, worker)
    assert state == "succeeded" and list(result) == ["repr"]


@pytest.mark.parametrize("error", [RuntimeError, PermanentError])
def test_null_character_in_an_error_is_recorded_as_a_normal_failure(
    worker: Worker,
    db: psycopg.Connection[Any],
    r: redis.Redis,
    registry: Registry,
    error: type[Exception],
) -> None:
    def boom(ctx: JobContext, payload: dict[str, Any]) -> None:
        raise error("bad\x00input")

    add(registry, "t", boom)
    assert run_job(db, r, worker) == ("dead", None, f"{error.__name__}: bad\ufffdinput")
    assert run_job(db, r, worker, max_attempts=5)[0] == (
        "retrying" if error is RuntimeError else "dead"
    )


def test_error_whose_text_cannot_be_read_is_a_normal_failure(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, registry: Registry
) -> None:
    def boom(ctx: JobContext, payload: dict[str, Any]) -> None:
        raise Unprintable

    add(registry, "t", boom)
    assert run_job(db, r, worker) == ("dead", None, "Unprintable: <no readable message>")


def test_null_character_in_a_log_line_does_not_fail_the_job(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, registry: Registry
) -> None:
    add(registry, "t", lambda ctx, p: ctx.log("raw\x00bytes"))
    assert run_job(db, r, worker)[0] == "succeeded"
    assert db.execute("SELECT message FROM job_logs").fetchall() == [("raw\ufffdbytes",)]


def test_result_postgres_still_rejects_is_replaced_by_the_reason(
    worker: Worker,
    db: psycopg.Connection[Any],
    r: redis.Redis,
    registry: Registry,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Last resort. The work is done, so the job must not run again because of its result."""
    import taskflow_worker.store as store

    calls: list[Any] = []

    def first_call_unchanged(value: Any) -> Any:
        calls.append(value)
        return value

    monkeypatch.setattr(store, "to_jsonable", first_call_unchanged, raising=False)
    add(registry, "t", lambda ctx, p: "a\x00b")
    state, result, _ = run_job(db, r, worker)
    assert state == "succeeded" and "Unicode" in result["unstorable"]
