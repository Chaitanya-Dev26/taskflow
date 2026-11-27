"""Chaos-test harness: drive load through the public API while breaking things, then prove
TaskFlow's guarantees with an invariant checker.

Runs against the docker compose stack on this machine:
    docker compose up -d --build --scale worker=2
    worker/.venv/bin/python -m pytest chaos -v             # full (CHAOS_JOBS=300)
    CHAOS_JOBS=80 worker/.venv/bin/python -m pytest chaos  # quick (CI)
"""

from __future__ import annotations

import os
import random
import subprocess
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any

import psycopg
from taskflow_client import TaskFlow, TaskFlowError

REPO = Path(__file__).resolve().parents[1]
API = os.environ.get("TASKFLOW_URL", "http://localhost:8080")
KEY = os.environ.get("TASKFLOW_API_KEY", "dev-secret-key")
DB = os.environ.get("CHAOS_DATABASE_URL", "postgresql://taskflow:taskflow@localhost:55432/taskflow")
JOBS = int(os.environ.get("CHAOS_JOBS", "300"))
FINAL = {"succeeded", "dead", "cancelled"}


def sh(*args: str, check: bool = True) -> str:
    out = subprocess.run(args, cwd=REPO, capture_output=True, text=True, check=check)
    return out.stdout.strip()


def compose(*args: str, check: bool = True) -> str:
    return sh("docker", "compose", *args, check=check)


def containers(service: str) -> list[str]:
    """Running containers of a compose service."""
    return [c for c in compose("ps", "-q", "--status", "running", service).splitlines() if c]


def db() -> psycopg.Connection[Any]:
    return psycopg.connect(DB, autocommit=True)


def ensure_executions_table() -> None:
    with db() as c:
        c.execute(
            """CREATE TABLE IF NOT EXISTS chaos_executions (
                 id bigserial PRIMARY KEY, job_id uuid NOT NULL, attempt int NOT NULL,
                 worker_id text NOT NULL, ts timestamptz NOT NULL DEFAULT now())"""
        )
        c.execute("CREATE INDEX IF NOT EXISTS chaos_executions_job ON chaos_executions (job_id)")


@dataclass
class Run:
    """One chaos run: N chaos_task jobs tagged with a unique run id."""

    tag: str = field(default_factory=lambda: f"chaos-{uuid.uuid4().hex[:8]}")
    jobs: dict[str, datetime] = field(default_factory=dict)  # job_id -> run_at at submission
    keys: dict[str, str] = field(default_factory=dict)  # idempotency key -> job_id
    submit_errors: int = 0
    events: list[str] = field(default_factory=list)

    def note(self, msg: str) -> None:
        self.events.append(f"+{time.monotonic() - self._t0:5.1f}s {msg}")

    def __post_init__(self) -> None:
        self._t0 = time.monotonic()


def submit(run: Run, n: int = JOBS, delayed_share: float = 0.2, patient: bool = False) -> None:
    """Submit n jobs; ~20% are delayed 2–6 s. With patient=True every submission is retried
    (same idempotency key) until the API accepts it, as a robust client would during an
    API restart."""
    tf = TaskFlow(API, KEY, max_retries=2, timeout_s=5)
    rnd = random.Random(run.tag)
    lock = threading.Lock()

    def one(i: int) -> None:
        key = f"{run.tag}:{i}"
        opts: dict[str, Any] = {
            "idempotency_key": key,
            "queue": rnd.choice(["high", "default", "low"]),
        }
        if rnd.random() < delayed_share:
            opts["delay"] = rnd.randint(2000, 6000)
        deadline = time.monotonic() + (60 if patient else 0)
        while True:
            try:
                job = tf.enqueue("chaos_task", {"run": run.tag, "i": i, "work_ms": 20}, **opts)
                break
            except TaskFlowError:
                if time.monotonic() > deadline:
                    with lock:
                        run.submit_errors += 1
                    return
                time.sleep(0.25)
        with lock:
            run.jobs[job["id"]] = datetime.fromisoformat(job["run_at"].replace("Z", "+00:00"))
            if key in run.keys and run.keys[key] != job["id"]:
                raise AssertionError(f"idempotency broken: {key} -> two jobs")
            run.keys[key] = job["id"]

    with ThreadPoolExecutor(max_workers=16) as pool:
        list(pool.map(one, range(n)))


def wait_final(run: Run, timeout_s: float = 240) -> None:
    deadline = time.monotonic() + timeout_s
    ids = list(run.jobs)
    with db() as c:
        while time.monotonic() < deadline:
            row = c.execute(
                "SELECT count(*) FROM jobs WHERE id = ANY(%s) AND state = ANY(%s)",
                (ids, list(FINAL)),
            ).fetchone()
            if row and row[0] == len(ids):
                return
            time.sleep(1)
    raise AssertionError(f"not all jobs reached a final state within {timeout_s}s")


def check_invariants(run: Run, expected: int = JOBS) -> dict[str, int]:
    """The guarantees TaskFlow claims, checked against Postgres and the execution log."""
    ids = list(run.jobs)
    with db() as c:
        rows = c.execute(
            """SELECT j.id::text, j.state,
                      (SELECT count(*) FROM job_attempts a
                        WHERE a.job_id = j.id AND a.outcome = 'lost'),
                      (SELECT count(*) FROM chaos_executions e WHERE e.job_id = j.id),
                      (SELECT min(e.ts) FROM chaos_executions e WHERE e.job_id = j.id)
                 FROM jobs j WHERE j.id = ANY(%s)""",
            (ids,),
        ).fetchall()
        per_key = c.execute(
            """SELECT count(*) FROM (SELECT idempotency_key FROM jobs
                 WHERE idempotency_key LIKE %s GROUP BY 1 HAVING count(*) > 1) d""",
            (f"{run.tag}:%",),
        ).fetchone()

    found = {r[0]: r for r in rows}
    problems: list[str] = []
    # 1. Nothing lost: every accepted job exists and every submission was accepted.
    if len(ids) + run.submit_errors != expected:
        problems.append(f"submitted {len(ids)} + {run.submit_errors} errors != {expected}")
    if run.submit_errors:
        problems.append(f"{run.submit_errors} submissions were never accepted")
    missing = [i for i in ids if i not in found]
    if missing:
        problems.append(f"{len(missing)} accepted jobs missing from Postgres")
    stats = {"jobs": len(rows), "succeeded": 0, "duplicate_runs": 0, "lost_attempts": 0}
    for job_id, state, lost, executions, first_ts in rows:
        stats["lost_attempts"] += lost
        # 2. Every job finished successfully (chaos_task never fails on its own).
        if state != "succeeded":
            problems.append(f"{job_id} ended {state}")
            continue
        stats["succeeded"] += 1
        # 3. It really ran.
        if executions == 0:
            problems.append(f"{job_id} succeeded without any execution")
        # 4. At-least-once, bounded: a second run is only allowed if an attempt was lost.
        if executions > 1:
            stats["duplicate_runs"] += 1
            if lost == 0:
                problems.append(f"{job_id} ran {executions}x without any lost attempt")
        # 5. Delayed jobs never run early.
        if first_ts is not None and first_ts < run.jobs[job_id]:
            problems.append(
                f"{job_id} ran {(run.jobs[job_id] - first_ts).total_seconds():.2f}s early"
            )
    # 6. One job per idempotency key, even with client retries during an API restart.
    if per_key and per_key[0]:
        problems.append(f"{per_key[0]} idempotency keys map to more than one job")
    if problems:
        raise AssertionError("invariants violated:\n  " + "\n  ".join(problems[:20]))
    return stats


# ---- fault injection -----------------------------------------------------------------------


def supervise_restart(cid: str, after_s: float = 2.0) -> None:
    """Act as the process supervisor (systemd / Kubernetes / ECS) and bring a killed container
    back after a short delay. Docker's restart policy does not reliably restart a container
    stopped with `docker kill` (it can count as a manual stop), so we don't depend on it."""

    def _start() -> None:
        time.sleep(after_s)
        sh("docker", "start", cid, check=False)

    threading.Thread(target=_start, daemon=True).start()


def kill_random_worker(run: Run) -> None:
    cs = containers("worker")
    victim = random.choice(cs)
    sh("docker", "kill", "-s", "KILL", victim)
    supervise_restart(victim)
    run.note(f"kill -9 worker {victim[:12]} (supervisor restarts it in 2s)")


def flush_and_restart_redis(run: Run) -> None:
    compose("exec", "-T", "redis", "redis-cli", "FLUSHALL")
    run.note("Redis FLUSHALL")
    compose("restart", "redis")
    run.note("Redis container restarted")


def kill_leader(run: Run) -> None:
    with db() as c:
        row = c.execute(
            """SELECT host(client_addr) FROM pg_locks l JOIN pg_stat_activity a USING (pid)
                WHERE l.locktype = 'advisory' AND l.granted
                  AND l.objid = (7461726001::bigint & 4294967295)::oid"""
        ).fetchone()
    leader_ip = row[0] if row else None
    for cid in containers("coordinator"):
        ip = sh(
            "docker",
            "inspect",
            "-f",
            "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}",
            cid,
        )
        if ip == leader_ip:
            sh("docker", "kill", "-s", "KILL", cid)
            supervise_restart(cid)
            run.note(f"kill -9 leader coordinator {cid[:12]} (it rejoins as standby)")
            return
    raise AssertionError("no leader found")


def restart_api(run: Run) -> None:
    compose("restart", "api")
    run.note("API container restarted")


def wait_healthy(timeout_s: float = 60) -> None:
    """After a scenario: the stack is back to full strength before the next one starts."""
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        try:
            ok = TaskFlow(API, KEY, max_retries=0, timeout_s=2)._request("GET", "/v1/queues")
            if ok and len(containers("worker")) >= 2:
                return
        except (TaskFlowError, subprocess.CalledProcessError, OSError):
            pass
        time.sleep(1)
    raise AssertionError("stack did not become healthy again")
