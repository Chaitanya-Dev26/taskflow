#!/usr/bin/env python3
"""TaskFlow benchmarks: drain throughput vs worker count, latency under steady load, and
crash-recovery time. Writes docs/benchmarks.md.

    docker compose up -d --build
    worker/.venv/bin/python bench/run.py --workers 1,2,4,8 --jobs 2000

Everything (API, Postgres, Redis, coordinators, workers) runs on ONE machine under Docker
Desktop, so absolute numbers are a floor for this laptop, not a claim about production
hardware. The shape (how throughput scales with workers) is the interesting part.
"""

from __future__ import annotations

import argparse
import json
import platform
import statistics
import subprocess
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import psycopg
from taskflow_client import TaskFlow

REPO = Path(__file__).resolve().parents[1]
API, KEY = "http://localhost:8080", "dev-secret-key"
DB = "postgresql://taskflow:taskflow@localhost:55432/taskflow"
tf = TaskFlow(API, KEY, timeout_s=10)


def sh(*a: str, check: bool = True) -> str:
    return subprocess.run(a, cwd=REPO, capture_output=True, text=True, check=check).stdout.strip()


def compose(*a: str) -> str:
    return sh("docker", "compose", *a)


def q(sql: str, *params: Any) -> list[tuple[Any, ...]]:
    with psycopg.connect(DB, autocommit=True) as c:
        return [tuple(r) for r in c.execute(sql, params).fetchall()]


def pct(values: list[float], p: float) -> float:
    if not values:
        return float("nan")
    s = sorted(values)
    return s[min(len(s) - 1, int(round(p / 100 * (len(s) - 1))))]


def scale_workers(n: int) -> None:
    compose("up", "-d", "--scale", f"worker={n}", "--no-recreate", "worker")
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        live = [
            w
            for w in tf._request("GET", "/v1/workers")["workers"]
            if w["status"] == "active" and w["heartbeat_age_s"] < 8 and "shop" not in w["queues"]
        ]
        running = len(
            [c for c in compose("ps", "-q", "--status", "running", "worker").splitlines() if c]
        )
        if running == n and len(live) >= n:
            time.sleep(2)
            return
        time.sleep(1)
    raise RuntimeError(f"could not reach {n} live workers")


def submit_many(tag: str, n: int, type_: str, payload: dict[str, Any]) -> list[str]:
    def one(i: int) -> str:
        return tf.enqueue(
            type_, {**payload, "bench": tag, "i": i}, queue="default", idempotency_key=f"{tag}:{i}"
        )["id"]

    with ThreadPoolExecutor(max_workers=32) as pool:
        return list(pool.map(one, range(n)))


def wait_done(tag: str, n: int, timeout_s: float = 600) -> None:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        (done,) = q(
            "SELECT count(*) FROM jobs WHERE payload->>'bench' = %s AND state = 'succeeded'", tag
        )[0]
        if done >= n:
            return
        time.sleep(0.2)
    raise RuntimeError(f"{tag}: timed out")


def drain(workers: int, jobs: int, type_: str, payload: dict[str, Any]) -> dict[str, Any]:
    """Preload `jobs` into a paused queue, then measure how fast `workers` drain it."""
    tag = f"bench-{uuid.uuid4().hex[:8]}"
    tf._request("POST", "/v1/queues/default/pause")
    try:
        submit_many(tag, jobs, type_, payload)
        deadline = time.monotonic() + 120
        while time.monotonic() < deadline:  # wait until every id is in Redis (outbox relayed)
            depth = next(
                x["ready_depth"]
                for x in tf._request("GET", "/v1/queues")["queues"]
                if x["name"] == "default"
            )
            if depth >= jobs:
                break
            time.sleep(0.2)
    finally:
        t0 = time.monotonic()
        tf._request("POST", "/v1/queues/default/resume")
    wait_done(tag, jobs)
    elapsed = time.monotonic() - t0
    return {
        "workers": workers,
        "jobs": jobs,
        "seconds": round(elapsed, 2),
        "jobs_per_s": round(jobs / elapsed, 1),
    }


def latency(workers: int, rate: float, seconds: float) -> dict[str, Any]:
    """Submit at a steady rate; measure queue wait and end-to-end time per job."""
    tag = f"lat-{uuid.uuid4().hex[:8]}"
    n = int(rate * seconds)
    t0 = time.monotonic()
    with ThreadPoolExecutor(max_workers=16) as pool:
        for i in range(n):
            pool.submit(
                tf.enqueue,
                "send_email",
                {"to": "b@x.io", "latency_s": 0.01, "bench": tag, "i": i},
                queue="default",
                idempotency_key=f"{tag}:{i}",
            )
            time.sleep(max(0.0, t0 + (i + 1) / rate - time.monotonic()))
    wait_done(tag, n)
    rows = q(
        """SELECT extract(epoch FROM started_at - created_at) * 1000,
                       extract(epoch FROM finished_at - created_at) * 1000
                  FROM jobs WHERE payload->>'bench' = %s""",
        tag,
    )
    wait = [float(r[0]) for r in rows]
    e2e = [float(r[1]) for r in rows]
    return {
        "workers": workers,
        "rate": rate,
        "jobs": n,
        "wait_p50": pct(wait, 50),
        "wait_p95": pct(wait, 95),
        "wait_p99": pct(wait, 99),
        "e2e_p50": pct(e2e, 50),
        "e2e_p95": pct(e2e, 95),
        "e2e_p99": pct(e2e, 99),
    }


def recovery(trials: int) -> list[dict[str, float]]:
    """kill -9 the worker running a job; time until the job is requeued and until it's done."""
    results = []
    for _ in range(trials):
        job = tf.enqueue("slow_task", {"seconds": 2, "bench": "recovery"}, queue="high")
        while (j := tf.get_job(job["id"]))["state"] != "running":
            time.sleep(0.05)
        host = j["worker_id"].split("-")[0]
        cid = next(
            c
            for c in compose("ps", "-q", "worker").splitlines()
            if sh("docker", "inspect", "-f", "{{.Config.Hostname}}", c) == host
        )
        sh("docker", "kill", "-s", "KILL", cid)
        t_kill = datetime.now(UTC)
        done = tf.wait_for(job["id"], timeout_s=120, poll_s=0.2)
        lost = next(a for a in done["attempts_detail"] if a["outcome"] == "lost")
        (lost_at,) = q(
            "SELECT finished_at FROM job_attempts WHERE job_id = %s AND attempt_no = %s",
            job["id"],
            lost["attempt_no"],
        )[0]
        finished = datetime.fromisoformat(done["finished_at"].replace("Z", "+00:00"))
        results.append(
            {
                "detect_s": (lost_at - t_kill).total_seconds(),
                "complete_s": (finished - t_kill).total_seconds(),
            }
        )
        sh("docker", "start", cid)  # supervisor brings the worker back
        time.sleep(5)
    return results


def machine() -> dict[str, str]:
    info = json.loads(sh("docker", "info", "--format", "{{json .}}"))
    cpu = sh("sysctl", "-n", "machdep.cpu.brand_string", check=False) or platform.processor()
    mem = int(sh("sysctl", "-n", "hw.memsize", check=False) or 0)
    return {
        "host": f"{cpu}, {sh('sysctl', '-n', 'hw.ncpu', check=False)} CPUs, {mem / 2**30:.0f} GB RAM ({platform.system()} {platform.release()})",
        "docker": f"Docker {info.get('ServerVersion')} VM: {info.get('NCPU')} CPUs, {int(info.get('MemTotal', 0)) / 2**30:.1f} GB",
    }


def bar(v: float, vmax: float, width: int = 24) -> str:
    n = int(round(width * v / vmax)) if vmax else 0
    return "█" * n + "░" * (width - n)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", default="1,2,4,8")
    ap.add_argument("--jobs", type=int, default=2000)
    ap.add_argument("--recovery-trials", type=int, default=3)
    a = ap.parse_args()
    counts = [int(x) for x in a.workers.split(",")]

    compose("--profile", "example", "stop", "shop-worker")  # only core workers during benchmarks
    noop, sleepy, lat = [], [], []
    try:
        for n in counts:
            scale_workers(n)
            noop.append(drain(n, a.jobs, "noop", {}))
            print("noop ", noop[-1], flush=True)
            sleepy.append(drain(n, a.jobs // 2, "send_email", {"to": "b@x.io", "latency_s": 0.01}))
            print("10ms ", sleepy[-1], flush=True)
            lat.append(latency(n, rate=50, seconds=15))
            print(
                "lat  ",
                {k: round(v, 1) if isinstance(v, float) else v for k, v in lat[-1].items()},
                flush=True,
            )
        scale_workers(2)
        rec = recovery(a.recovery_trials)
        print("recovery", rec, flush=True)
    finally:
        compose("up", "-d", "--scale", "worker=2", "worker")
        compose("--profile", "example", "start", "shop-worker")
    write_report(machine(), noop, sleepy, lat, rec, a.jobs)


def write_report(m, noop, sleepy, lat, rec, jobs) -> None:
    top = max(r["jobs_per_s"] for r in noop + sleepy)
    base_noop, base_sleep = noop[0]["jobs_per_s"], sleepy[0]["jobs_per_s"]
    lines = [
        "# TaskFlow benchmarks",
        "",
        f"_Generated by `bench/run.py` on {datetime.now().strftime('%Y-%m-%d %H:%M')}._",
        "",
        "## Setup",
        f"- **Host:** {m['host']}",
        f"- **{m['docker']}**",
        "- **Everything on one machine:** API, Postgres 16, Redis 7 (AOF everysec), 2 coordinators and N workers all share the Docker VM's CPUs. Numbers are a floor for this laptop, not a production claim; the *scaling shape* is the point.",
        "- Each worker process runs one job at a time (scale = more processes).",
        "",
        "## 1. Drain throughput vs worker count",
        f"Preload a paused queue, resume, time until every job has succeeded. `noop` = {jobs} empty jobs (TaskFlow's own overhead per job: claim + record + outcome). `10 ms` = {jobs // 2} jobs that sleep 10 ms (an I/O-bound handler).",
        "",
        "| Workers | `noop` jobs/s | | speed-up | `10 ms` jobs/s | | speed-up |",
        "|---:|---:|---|---:|---:|---|---:|",
    ]
    for a_, b_ in zip(noop, sleepy, strict=True):
        lines.append(
            f"| {a_['workers']} | **{a_['jobs_per_s']}** | `{bar(a_['jobs_per_s'], top)}` | {a_['jobs_per_s'] / base_noop:.1f}× "
            f"| **{b_['jobs_per_s']}** | `{bar(b_['jobs_per_s'], top)}` | {b_['jobs_per_s'] / base_sleep:.1f}× |"
        )
    lines += [
        "",
        "## 2. Latency under steady load (50 jobs/s, 10 ms handler, 15 s)",
        "`wait` = created → claimed by a worker; `end-to-end` = created → succeeded. Includes the API transaction, outbox relay (LISTEN/NOTIFY), Redis dequeue and the Postgres claim.",
        "",
        "| Workers | wait p50 | wait p95 | wait p99 | end-to-end p50 | p95 | p99 |",
        "|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for r in lat:
        lines.append(
            f"| {r['workers']} | {r['wait_p50']:.0f} ms | {r['wait_p95']:.0f} ms | {r['wait_p99']:.0f} ms | {r['e2e_p50']:.0f} ms | {r['e2e_p95']:.0f} ms | {r['e2e_p99']:.0f} ms |"
        )
    lines += [
        "",
        "## 3. Crash recovery (`kill -9` the worker running a job)",
        "`detect` = kill → attempt marked `lost` and job requeued (heartbeat TTL 15 s + reaper tick ≤ 5 s). `complete` = kill → job succeeded on another worker (incl. the 2 s handler).",
        "",
        "| Trial | detect | complete |",
        "|---:|---:|---:|",
    ]
    for i, r in enumerate(rec, 1):
        lines.append(f"| {i} | {r['detect_s']:.1f} s | {r['complete_s']:.1f} s |")
    det = [r["detect_s"] for r in rec]
    lines += [
        f"| **median** | **{statistics.median(det):.1f} s** | **{statistics.median([r['complete_s'] for r in rec]):.1f} s** |",
        "",
        "Recovery time is a configuration trade-off: `ALIVE_TTL_S` (15 s) and `REAPER_INTERVAL_MS` (5 s) bound it. Lower values detect crashes faster but risk reaping a worker that is merely slow (at-least-once makes that safe, but it wastes work).",
        "",
        "## Reproduce",
        "```bash",
        "docker compose up -d --build",
        "worker/.venv/bin/python bench/run.py --workers 1,2,4,8 --jobs 2000",
        "```",
    ]
    out = REPO / "docs" / "benchmarks.md"
    out.parent.mkdir(exist_ok=True)
    out.write_text("\n".join(lines) + "\n")
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
