"""Sample handlers used by the demo, tests and benchmarks. Not real integrations."""

from __future__ import annotations

import hashlib
import random
import time
from typing import Any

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
