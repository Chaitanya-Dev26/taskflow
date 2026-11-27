"""Sample handlers used by the demo, tests and benchmarks. Not real integrations."""

from __future__ import annotations

import hashlib
import os
import random
import threading
import time
from typing import Any

import psycopg

from taskflow_worker import JobContext, task


@task("noop")
def noop(ctx: JobContext, payload: dict[str, Any]) -> None:
    """Does nothing: used to measure TaskFlow's own overhead in benchmarks."""
    return None


@task("send_email", max_attempts=5, timeout=30)
def send_email(ctx: JobContext, payload: dict[str, Any]) -> dict[str, Any]:
    to = payload.get("to", "user@example.com")
    ctx.log(f"pretending to send email to {to}")
    time.sleep(float(payload.get("latency_s", 0.05)))
    return {"delivered_to": to, "message_id": hashlib.sha1(ctx.job_id.encode()).hexdigest()[:12]}


@task("generate_report", timeout=120)
def generate_report(ctx: JobContext, payload: dict[str, Any]) -> dict[str, Any]:
    rows = int(payload.get("rows", 50_000))
    ctx.log(f"aggregating {rows} rows")
    total = 0
    for i in range(rows):
        total += (i * 2654435761) % 1000
    return {"rows": rows, "checksum": total}


@task("flaky_task", max_attempts=5)
def flaky_task(ctx: JobContext, payload: dict[str, Any]) -> dict[str, Any]:
    fail_rate = float(payload.get("fail_rate", 0.5))
    if random.random() < fail_rate:
        raise RuntimeError(f"simulated failure (fail_rate={fail_rate})")
    return {"ok": True, "attempt": ctx.attempt}


@task("slow_task", timeout=5)
def slow_task(ctx: JobContext, payload: dict[str, Any]) -> dict[str, Any]:
    seconds = float(payload.get("seconds", 2))
    ctx.log(f"sleeping {seconds}s")
    time.sleep(seconds)
    return {"slept": seconds}


# ---- chaos testing -------------------------------------------------------------------------
_chaos_conn: psycopg.Connection[Any] | None = None
_chaos_lock = threading.Lock()


@task("chaos_task", max_attempts=10, timeout=30)
def chaos_task(ctx: JobContext, payload: dict[str, Any]) -> dict[str, Any]:
    """Records EVERY execution, so the chaos suite can prove "no job lost" and "a job ran twice
    only if a worker died mid-job". The insert commits before the handler returns: if the
    worker is killed after it but before the job is marked succeeded, the execution is
    recorded AND the attempt shows up as `lost`, which is the allowed at-least-once case."""
    global _chaos_conn
    time.sleep(float(payload.get("work_ms", 20)) / 1000)
    with _chaos_lock:
        if _chaos_conn is None or _chaos_conn.closed:
            _chaos_conn = psycopg.connect(os.environ["DATABASE_URL"], autocommit=True)
        _chaos_conn.execute(
            "INSERT INTO chaos_executions (job_id, attempt, worker_id) VALUES (%s, %s, %s)",
            (ctx.job_id, ctx.attempt, os.environ.get("HOSTNAME", "?")),
        )
    return {"attempt": ctx.attempt}
