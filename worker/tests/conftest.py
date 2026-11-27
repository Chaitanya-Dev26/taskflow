"""Shared fixtures. Python integration tests use their OWN database `taskflow_test_py` and
Redis DB 14, separate from the Node suite (`taskflow_test`, Redis DB 15). Sharing them let one
suite TRUNCATE the other's jobs mid-test when both ran at once (ISSUE-022)."""

from __future__ import annotations

import os
import subprocess
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import psycopg
import pytest
import redis

from taskflow_worker.config import Settings
from taskflow_worker.registry import Registry, TaskSpec
from taskflow_worker.runtime import Worker
from taskflow_worker.store import Store

REPO = Path(__file__).resolve().parents[2]
ADMIN_URL = os.environ.get(
    "TEST_ADMIN_DATABASE_URL", "postgresql://taskflow:taskflow@localhost:55432/taskflow"
)
TEST_DB_NAME = "taskflow_test_py"
TEST_DB_URL = os.environ.get(
    "PY_TEST_DATABASE_URL", f"postgresql://taskflow:taskflow@localhost:55432/{TEST_DB_NAME}"
)
TEST_REDIS_URL = os.environ.get("PY_TEST_REDIS_URL", "redis://localhost:56379/14")


@pytest.fixture(scope="session")
def migrated_db() -> str:
    try:
        with psycopg.connect(ADMIN_URL, autocommit=True, connect_timeout=3) as conn:
            exists = conn.execute(
                "SELECT 1 FROM pg_database WHERE datname = %s", (TEST_DB_NAME,)
            ).fetchone()
            if not exists:
                conn.execute(f"CREATE DATABASE {TEST_DB_NAME}")
    except psycopg.OperationalError as exc:
        pytest.skip(f"Postgres not reachable ({exc}); run `docker compose up -d postgres redis`")
    subprocess.run(
        ["npx", "node-pg-migrate", "up", "-m", "migrations", "--no-verbose"],
        cwd=REPO / "server",
        env={**os.environ, "DATABASE_URL": TEST_DB_URL},
        check=True,
        capture_output=True,
    )
    return TEST_DB_URL


@pytest.fixture
def db(migrated_db: str) -> Iterator[psycopg.Connection[Any]]:
    with psycopg.connect(migrated_db, autocommit=True) as conn:
        conn.execute("TRUNCATE jobs, job_attempts, job_logs, workers, outbox CASCADE")
        yield conn


@pytest.fixture
def r() -> Iterator[redis.Redis]:
    client = redis.Redis.from_url(TEST_REDIS_URL, decode_responses=True)
    client.flushdb()
    yield client
    client.close()


@pytest.fixture
def registry() -> Registry:
    return Registry()


@pytest.fixture
def worker(db: psycopg.Connection[Any], r: redis.Redis, registry: Registry) -> Iterator[Worker]:
    settings = Settings(
        database_url=TEST_DB_URL,
        redis_url=TEST_REDIS_URL,
        lua_dir=REPO / "lua",
        retry_base_ms=1000,
        retry_cap_ms=5000,
        heartbeat_interval_s=0.2,
        alive_ttl_s=2,
        metrics_port=0,  # don't open :9100 inside the test process
    )
    store = Store(TEST_DB_URL)
    w = Worker(settings, registry, store=store, redis_client=r, worker_id="test-worker-1")
    store.register_worker(w.id, "testhost", 1, list(settings.queues))
    yield w
    store.close()


def add(registry: Registry, name: str, fn: Any, **kw: Any) -> None:
    registry.register(TaskSpec(name=name, fn=fn, **kw))
