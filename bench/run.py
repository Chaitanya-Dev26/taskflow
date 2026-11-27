#!/usr/bin/env python3
# ruff: noqa: E501  (the report section builds long Markdown lines)
"""TaskFlow benchmarks: throughput vs worker count, latency vs load, crash-recovery time.
Writes docs/benchmarks.md (report) and docs/benchmarks.json (raw numbers).

Full run (about 1.5 h; best overnight on a quiet machine, see "Running it well" in the report):

    docker compose up -d --build
    caffeinate -i worker/.venv/bin/python bench/run.py      # macOS; on Linux drop `caffeinate -i`

Quick check that everything works (a few minutes; keep its output out of docs/):

    worker/.venv/bin/python bench/run.py --quick --out-dir /path/to/scratch

Re-render the report from saved raw numbers:

    worker/.venv/bin/python bench/run.py --report-only

Method (what makes the numbers trustworthy):
- Throughput is counted inside a fixed time window (after a warm-up that is thrown away), using
  Postgres timestamps, so polling speed can't distort it. A run whose queue empties before the
  window closes is redone with more jobs.
- Every measurement is repeated (--repeats); repeats are interleaved across worker counts so slow
  drift (heat, background apps) spreads over all of them instead of biasing one.
- Latency uses an open-loop sender (jobs are sent on a fixed schedule, whatever the system does)
  and is measured from each job's *scheduled* send time, so a slow API is counted, not hidden
  (no "coordinated omission"). Host and Postgres clocks are aligned NTP-style before each run.
- CPU per service is sampled with `docker stats` during every throughput window, so bottleneck
  claims are backed by data.
- Each run deletes its own jobs afterwards (only rows tagged with that run's id) and vacuums, so
  every run starts from the same state and the disk doesn't fill up. Free disk is checked before
  each run and the benchmark stops safely below --min-free-gb.
- Dashboard, Grafana, Prometheus and the example shop are stopped during the run and restarted
  afterwards.
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import re
import shutil
import statistics
import subprocess
import sys
import threading
import time
import uuid
from collections.abc import Iterable
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
from typing import Any

import psycopg
from taskflow_client import TaskFlow

REPO = Path(__file__).resolve().parents[1]
API, KEY = "http://localhost:8080", "dev-secret-key"
DB = "postgresql://taskflow:taskflow@localhost:55432/taskflow"
SCHEMA = 2  # raw-results format version (docs/benchmarks.json)
EXTRAS = ["dashboard", "grafana", "prometheus", "shop", "shop-worker"]  # not needed to benchmark
KINDS: dict[str, tuple[str, dict[str, Any]]] = {
    "noop": ("noop", {}),  # empty job: pure TaskFlow overhead
    "10ms": ("send_email", {"to": "b@x.io", "latency_s": 0.01}),  # I/O-bound handler
}
SERVICES = ["postgres", "redis", "api", "coordinator", "worker", "other containers"]
tf = TaskFlow(API, KEY, timeout_s=10)


class Abort(RuntimeError):
    """A safety guard tripped (low disk, ...): stop, restore the stack, keep partial results."""


# ---------------------------------------------------------------- helpers


def sh(*a: str, check: bool = True) -> str:
    try:
        return subprocess.run(
            a, cwd=REPO, capture_output=True, text=True, check=check
        ).stdout.strip()
    except FileNotFoundError:  # e.g. sysctl on Linux
        if check:
            raise
        return ""


def compose(*a: str) -> str:
    return sh("docker", "compose", "--profile", "example", *a)


def q(sql: str, *params: Any) -> list[tuple[Any, ...]]:
    with psycopg.connect(DB, autocommit=True) as c:
        return [tuple(r) for r in c.execute(sql, params).fetchall()]


def ex(sql: str, *params: Any) -> None:
    with psycopg.connect(DB, autocommit=True) as c:
        c.execute(sql, params or None)


def pct(values: list[float], p: float) -> float:
    if not values:
        return float("nan")
    s = sorted(values)
    return s[min(len(s) - 1, int(round(p / 100 * (len(s) - 1))))]


def real(vals: Iterable[float]) -> list[float]:
    return [v for v in vals if v == v]  # drop NaN


def free_gb() -> float:
    return shutil.disk_usage("/").free / 2**30  # Docker Desktop's VM disk lives on this disk


def swap_used_mb() -> float | None:
    m = re.search(r"used = ([\d.]+)M", sh("sysctl", "-n", "vm.swapusage", check=False))
    if m:
        return float(m.group(1))
    try:
        info = {
            k: int(v.split()[0])
            for k, v in (ln.split(":", 1) for ln in Path("/proc/meminfo").read_text().splitlines())
        }
        return (info["SwapTotal"] - info["SwapFree"]) / 1024
    except (OSError, KeyError, ValueError):
        return None


def guard(min_free: float) -> None:
    if (f := free_gb()) < min_free:
        raise Abort(f"only {f:.1f} GB of disk free (minimum {min_free} GB); stopped safely")


def db_offset() -> float:
    """Seconds to add to this machine's time.time() to get Postgres' clock (best of 20 round
    trips, NTP-style; error is at most half the fastest round trip, well under 1 ms locally)."""
    best: tuple[float, float] | None = None
    with psycopg.connect(DB, autocommit=True) as c:
        for _ in range(20):
            t0 = time.time()
            row = c.execute("SELECT extract(epoch FROM clock_timestamp())::float8").fetchone()
            t1 = time.time()
            assert row is not None
            if best is None or t1 - t0 < best[0]:
                best = (t1 - t0, float(row[0]) - (t0 + t1) / 2)
    assert best is not None
    return best[1]


class CpuSampler(threading.Thread):
    """Samples `docker stats` until stopped; CPU is in % of ONE core, summed per service."""

    def __init__(self) -> None:
        super().__init__(daemon=True)
        self.halt = threading.Event()
        self.samples: list[dict[str, float]] = []

    def run(self) -> None:
        while not self.halt.is_set():
            out = sh(
                "docker", "stats", "--no-stream", "--format", "{{.Name}}\t{{.CPUPerc}}", check=False
            )
            snap: dict[str, float] = {}
            for line in out.splitlines():
                name, _, cpu = line.partition("\t")
                try:
                    v = float(cpu.strip().rstrip("%"))
                except ValueError:
                    continue
                svc = (
                    re.sub(r"-\d+$", "", name.removeprefix("taskflow-"))
                    if name.startswith("taskflow-")
                    else "other containers"
                )
                snap[svc] = snap.get(svc, 0.0) + v
            if snap:
                self.samples.append(snap)

    def stop(self) -> dict[str, float]:
        self.halt.set()
        self.join(timeout=20)
        keys = {k for s in self.samples for k in s}
        return {
            k: round(statistics.mean(s.get(k, 0.0) for s in self.samples), 1) for k in sorted(keys)
        }


# ---------------------------------------------------------------- stack control


def running_extras() -> list[str]:
    running = set(compose("ps", "--status", "running", "--services").splitlines())
    return [s for s in EXTRAS if s in running]


def other_containers() -> list[str]:
    out = sh("docker", "ps", "--format", '{{.Names}}\t{{.Label "com.docker.compose.project"}}')
    return [n for n, _, p in (ln.partition("\t") for ln in out.splitlines()) if p != "taskflow"]


def scale_workers(n: int) -> None:
    compose("up", "-d", "--scale", f"worker={n}", "--no-recreate", "worker")
    deadline = time.monotonic() + 90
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


# ---------------------------------------------------------------- job plumbing


def submit_many(tag: str, n: int, type_: str, payload: dict[str, Any]) -> float:
    """Submit n jobs with 32 concurrent clients; returns the seconds it took."""

    def one(i: int) -> None:
        tf.enqueue(
            type_, {**payload, "bench": tag, "i": i}, queue="default", idempotency_key=f"{tag}:{i}"
        )

    t0 = time.monotonic()
    with ThreadPoolExecutor(max_workers=32) as pool:
        list(pool.map(one, range(n)))
    return time.monotonic() - t0


def wait_relayed(n: int, timeout_s: float = 600) -> None:
    """Wait until the outbox relay has pushed all n ids into the (paused) Redis queue."""
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        depth = next(
            x["ready_depth"]
            for x in tf._request("GET", "/v1/queues")["queues"]
            if x["name"] == "default"
        )
        if depth >= n:
            return
        time.sleep(0.5)
    raise RuntimeError("outbox relay did not catch up")


def wait_done(tag: str, n: int, timeout_s: float = 1200) -> None:
    # Polling speed doesn't affect any result (timings come from Postgres timestamps), so poll
    # gently: this query scans the jobs table.
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        ((done,),) = q(
            "SELECT count(*) FROM jobs WHERE payload->>'bench' = %s AND state = 'succeeded'", tag
        )
        if done >= n:
            return
        time.sleep(1)
    raise RuntimeError(f"{tag}: timed out")


def cleanup(tag: str) -> None:
    """Delete this run's jobs only (attempts/logs/callbacks cascade) and let Postgres reuse the
    space, so every run starts from the same state and the disk doesn't fill."""
    ex("DELETE FROM jobs WHERE payload->>'bench' = %s", tag)
    ex("VACUUM (ANALYZE) jobs, job_attempts, job_logs, outbox")


def paused_preload(tag: str, n: int, kind: str) -> float:
    type_, payload = KINDS[kind]
    tf._request("POST", "/v1/queues/default/pause")
    try:
        enq_s = submit_many(tag, n, type_, payload)
        wait_relayed(n)
    finally:
        tf._request("POST", "/v1/queues/default/resume")
    return enq_s


# ---------------------------------------------------------------- measurements


def probe(workers: int, kind: str) -> float:
    """Rough rate estimate (also a warm-up) used to size the real run."""
    n = workers * (300 if kind == "noop" else 40)
    tag = f"probe-{uuid.uuid4().hex[:8]}"
    paused_preload(tag, n, kind)
    t0 = time.monotonic()
    wait_done(tag, n)
    el = time.monotonic() - t0
    cleanup(tag)
    return n / el


def throughput(workers: int, kind: str, est_rate: float, a: argparse.Namespace) -> dict[str, Any]:
    """Preload a paused queue, resume, and count completions inside [warm-up, warm-up+duration]."""
    n = int(min(a.max_jobs, max(a.min_jobs, est_rate * (a.warmup + a.duration) * 1.5)))
    while True:
        guard(a.min_free_gb)
        tag = f"bench-{uuid.uuid4().hex[:8]}"
        enq_s = paused_preload(tag, n, kind)
        time.sleep(a.warmup)
        sampler = CpuSampler()
        sampler.start()
        time.sleep(a.duration)
        cpu = sampler.stop()
        wait_done(tag, n)
        rows = q(
            """SELECT extract(epoch FROM started_at)::float8, extract(epoch FROM finished_at)::float8
                 FROM jobs WHERE payload->>'bench' = %s""",
            tag,
        )
        cleanup(tag)
        starts, ends = [r[0] for r in rows], [r[1] for r in rows]
        w0 = min(starts) + a.warmup
        w1 = w0 + a.duration
        ran_dry = max(ends) < w1
        if ran_dry and n < a.max_jobs:  # queue emptied before the window closed: redo, bigger
            n = min(a.max_jobs, n * 2)
            continue
        end = min(w1, max(ends))
        done = sum(1 for f in ends if w0 <= f < end)
        return {
            "workers": workers,
            "kind": kind,
            "jobs": n,
            "window_s": round(end - w0, 2),
            "jobs_per_s": round(done / (end - w0), 1) if end > w0 else float("nan"),
            "enqueue_per_s": round(n / enq_s, 1),
            "ran_dry": ran_dry,
            "cpu": cpu,
        }


def latency(workers: int, load: float, rate: float, a: argparse.Namespace) -> dict[str, Any]:
    """Open-loop: send `rate` jobs/s on a fixed schedule; latency from each scheduled send time."""
    guard(a.min_free_gb)
    offset = db_offset()
    tag = f"lat-{uuid.uuid4().hex[:8]}"
    n = int(rate * (a.lat_warmup + a.lat_duration))
    late = [0.0] * n
    base = time.time() + 0.5

    def send(i: int, target: float) -> None:
        late[i] = time.time() - target  # >0 when the sender itself fell behind
        tf.enqueue(
            "send_email",
            {**KINDS["10ms"][1], "bench": tag, "i": i},
            queue="default",
            idempotency_key=f"{tag}:{i}",
        )

    with ThreadPoolExecutor(max_workers=64) as pool:
        for i in range(n):
            target = base + i / rate
            time.sleep(max(0.0, target - time.time()))
            pool.submit(send, i, target)
    wait_done(tag, n)
    rows = q(
        """SELECT (payload->>'i')::int, extract(epoch FROM started_at)::float8,
                  extract(epoch FROM finished_at)::float8
             FROM jobs WHERE payload->>'bench' = %s""",
        tag,
    )
    cleanup(tag)
    skip = int(rate * a.lat_warmup)
    start, e2e = [], []
    for i, s, f in rows:
        if i >= skip:
            sched = base + i / rate + offset  # scheduled send time on Postgres' clock
            start.append((s - sched) * 1000)
            e2e.append((f - sched) * 1000)
    return {
        "workers": workers,
        "load": load,
        "rate": round(rate, 1),
        "samples": len(start),
        "start_p50": pct(start, 50),
        "start_p90": pct(start, 90),
        "start_p99": pct(start, 99),
        "start_max": max(start, default=float("nan")),
        "e2e_p50": pct(e2e, 50),
        "e2e_p99": pct(e2e, 99),
        "e2e_max": max(e2e, default=float("nan")),
        "sender_late_p99_ms": pct(late[skip:], 99) * 1000,
    }


def recovery(trials: int, a: argparse.Namespace) -> list[dict[str, float]]:
    """kill -9 the worker running a job; time until it's marked lost/requeued and until done."""
    results = []
    for _ in range(trials):
        guard(a.min_free_gb)
        offset = db_offset()
        job = tf.enqueue("slow_task", {"seconds": 2, "bench": "recovery"}, queue="high")
        while (j := tf.get_job(job["id"]))["state"] != "running":
            time.sleep(0.05)
        host = j["worker_id"].split("-")[0]
        cid = next(
            c
            for c in compose("ps", "-q", "worker").splitlines()
            if sh("docker", "inspect", "-f", "{{.Config.Hostname}}", c) == host
        )
        t_before = time.time()
        sh("docker", "kill", "-s", "KILL", cid)
        t_kill = (t_before + time.time()) / 2 + offset  # on Postgres' clock
        tf.wait_for(job["id"], timeout_s=120, poll_s=0.2)
        ((lost_at, done_at),) = q(
            """SELECT (SELECT extract(epoch FROM finished_at)::float8 FROM job_attempts
                        WHERE job_id = j.id AND outcome = 'lost' ORDER BY attempt_no LIMIT 1),
                      extract(epoch FROM j.finished_at)::float8
                 FROM jobs j WHERE j.id = %s""",
            job["id"],
        )
        results.append(
            {"detect_s": round(lost_at - t_kill, 2), "complete_s": round(done_at - t_kill, 2)}
        )
        ex("DELETE FROM jobs WHERE id = %s", job["id"])
        sh("docker", "start", cid)  # supervisor brings the worker back
        scale_workers(2)
    return results


def machine() -> dict[str, Any]:
    info = json.loads(sh("docker", "info", "--format", "{{json .}}"))

    def sysctl(k: str) -> str:
        return sh("sysctl", "-n", k, check=False)

    model = ""
    if platform.system() == "Darwin":
        m = re.search(r"Model Name: (.+)", sh("system_profiler", "SPHardwareDataType", check=False))
        model = m.group(1).strip() if m else ""
    mem = int(sysctl("hw.memsize") or 0) or os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES")
    return {
        "cpu": sysctl("machdep.cpu.brand_string") or platform.processor() or platform.machine(),
        "model": model,
        "cpus": int(sysctl("hw.ncpu") or os.cpu_count() or 0),
        "perf_cores": int(sysctl("hw.perflevel0.physicalcpu") or 0),
        "eff_cores": int(sysctl("hw.perflevel1.physicalcpu") or 0),
        "ram_gb": round(mem / 2**30),
        "os": f"{platform.system()} {platform.release()}",
        "docker": info.get("ServerVersion"),
        "docker_os": info.get("OperatingSystem", ""),
        "vm_cpus": info.get("NCPU"),
        "vm_mem_gb": round(int(info.get("MemTotal", 0)) / 2**30, 1),
    }


# ---------------------------------------------------------------- orchestration


def run_all(a: argparse.Namespace, res: dict[str, Any]) -> None:
    counts = [int(x) for x in a.workers.split(",")]
    loads = [float(x) for x in a.loads.split(",")]
    est: dict[tuple[int, str], float] = {}
    for r in range(a.repeats):  # repeats outermost: drift spreads over every configuration
        for n in counts:
            scale_workers(n)
            for kind in KINDS:
                if (n, kind) not in est:
                    est[(n, kind)] = probe(n, kind)
                t = throughput(n, kind, est[(n, kind)], a) | {"repeat": r}
                res["throughput"].append(t)
                if t["jobs_per_s"] == t["jobs_per_s"]:
                    est[(n, kind)] = t["jobs_per_s"]
                print("throughput", {k: v for k, v in t.items() if k != "cpu"}, flush=True)
    for r in range(a.repeats):
        for n in counts:
            scale_workers(n)
            cap = statistics.median(
                real(
                    t["jobs_per_s"]
                    for t in res["throughput"]
                    if t["workers"] == n and t["kind"] == "10ms"
                )
            )
            for load in loads:
                lat = latency(n, load, load * cap, a) | {"repeat": r}
                res["latency"].append(lat)
                print("latency", {k: round(v, 1) for k, v in lat.items()}, flush=True)
    scale_workers(2)
    res["recovery"] = recovery(a.recovery_trials, a)
    print("recovery", res["recovery"], flush=True)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    ap.add_argument("--workers", default="1,2,4,8", help="worker counts to test")
    ap.add_argument("--repeats", type=int, default=3)
    ap.add_argument("--warmup", type=float, default=10, help="throughput warm-up seconds")
    ap.add_argument("--duration", type=float, default=30, help="throughput window seconds")
    ap.add_argument("--loads", default="0.25,0.5,0.8,0.95", help="latency loads (x capacity)")
    ap.add_argument("--lat-warmup", type=float, default=5)
    ap.add_argument("--lat-duration", type=float, default=20)
    ap.add_argument("--recovery-trials", type=int, default=20)
    ap.add_argument("--min-jobs", type=int, default=2000)
    ap.add_argument("--max-jobs", type=int, default=300_000, help="cap per run (disk safety)")
    ap.add_argument("--min-free-gb", type=float, default=5, help="stop below this free disk")
    ap.add_argument("--out-dir", default="docs")
    ap.add_argument("--quick", action="store_true", help="tiny smoke run to check it works")
    ap.add_argument("--report-only", action="store_true", help="re-render from benchmarks.json")
    a = ap.parse_args()
    if a.quick:
        a.workers, a.repeats, a.warmup, a.duration = "1,2", 1, 2, 5
        a.loads, a.lat_warmup, a.lat_duration = "0.5", 1, 5
        a.recovery_trials, a.min_jobs = 2, 500
    out = Path(a.out_dir) if Path(a.out_dir).is_absolute() else REPO / a.out_dir
    raw = out / "benchmarks.json"

    if a.report_only:
        r = json.loads(raw.read_text())
        if r.get("schema") != SCHEMA:
            sys.exit(f"{raw} was recorded by an older bench/run.py; run the benchmark again.")
        write_report(r, out)
        return

    guard(a.min_free_gb)
    res: dict[str, Any] = {
        "schema": SCHEMA,
        "complete": False,
        "machine": machine(),
        "env": {
            "started": datetime.now().isoformat(timespec="seconds"),
            "free_gb_before": round(free_gb(), 1),
            "swap_mb_before": swap_used_mb(),
            "other_containers": other_containers(),
            "settings": {k: v for k, v in vars(a).items() if k not in ("report_only", "out_dir")},
        },
        "throughput": [],
        "latency": [],
        "recovery": [],
    }
    extras = running_extras()
    if extras:
        compose("stop", *extras)
    try:
        run_all(a, res)
        res["complete"] = True
    except Abort as e:
        print(f"ABORTED: {e}", file=sys.stderr)
        res["env"]["aborted"] = str(e)
    finally:
        compose("up", "-d", "--scale", "worker=2", "worker")
        if extras:
            compose("start", *extras)
        res["env"] |= {
            "finished": datetime.now().isoformat(timespec="seconds"),
            "free_gb_after": round(free_gb(), 1),
            "swap_mb_after": swap_used_mb(),
        }
        out.mkdir(parents=True, exist_ok=True)
        raw.write_text(json.dumps(res, indent=2) + "\n")
        print(f"wrote {raw}")
    write_report(res, out)


# ---------------------------------------------------------------- report


def spread(vals: Iterable[float], d: int = 0) -> str:
    v = real(vals)
    if not v:
        return "–"
    md = statistics.median(v)
    if len(v) == 1:
        return f"{md:,.{d}f}"
    return f"**{md:,.{d}f}** ({min(v):,.{d}f}–{max(v):,.{d}f})"


def med(vals: Iterable[float]) -> float:
    v = real(vals)
    return statistics.median(v) if v else float("nan")


CONTEXT = """## 4. In context: other job systems

Published numbers from other projects (mostly their own benchmarks, on different and usually much
bigger hardware, often with 25–100 jobs running at once per process and with batching). They give
a sense of scale, not a fair head-to-head; only a run on the same machine would be fair.

| System | Storage | Empty-job throughput (published) | Default crash-recovery window |
|---|---|---|---|
| Graphile Worker | Postgres | ~15,600/s unbatched, ~183,000/s batched; add→start ≈ 4 ms avg | – |
| Oban | Postgres | ~17,700/s (1M jobs in 57 s, one node) | `Lifeline` rescues after 1 h |
| Que | Postgres | ~7,700/s (gocardless queue-shootout) | – |
| Sidekiq | Redis | ~5,200/s (one process, 25 threads) | – |
| BullMQ | Redis/Valkey | ~5,000–34,000/s | stalled-job check every 30 s |
| **TaskFlow** | Postgres + Redis | see §1 (one job at a time per process) | see §3 (~10–20 s) |

TaskFlow's crash recovery is configured much more aggressively than these defaults, and its
submit→start latency is in the same range as Graphile Worker's. Its raw empty-job throughput is
lower: every job does two durable Postgres writes and each worker process runs one job at a time.
Per-process concurrency and batched claims/completions are the known next optimisations.

Sources: [Graphile Worker performance](https://worker.graphile.org/docs/performance),
[Oban: one million jobs a minute](https://getoban.pro/articles/one-million-jobs-a-minute-with-oban),
[Oban Lifeline](https://hexdocs.pm/oban/Oban.Plugins.Lifeline.html),
[queue-shootout](https://github.com/gocardless/queue-shootout),
[Sidekiq](https://github.com/mperham/sidekiq),
[BullMQ benchmarks](https://bullmq.io/articles/benchmarks/valkey-performance-across-versions/),
[BullMQ stalled jobs](https://www.mintlify.com/taskforcesh/bullmq/workers/stalled-jobs).
"""

RUNNING = """## Running it well

- **Quiet machine:** plugged in, Low Power Mode off, browsers/IDEs/other Docker containers
  stopped. The script stops TaskFlow's own extras (dashboard, Grafana, Prometheus, shop) itself.
- **Disk:** at least 20–25 GB free. Each run deletes its own jobs afterwards, and the script stops
  safely below `--min-free-gb` (default 5 GB).
- **Memory:** keep Activity Monitor's *Memory Pressure* green. The report records swap use
  before and after; a big jump means the numbers are polluted.
- **Leave it alone:** run under `caffeinate -i` (macOS) so the machine doesn't sleep, ideally
  overnight. A full run takes about 1.5 hours.
- **Best:** a Linux machine (or a short-lived cloud VM) avoids Docker Desktop's virtual-machine
  overhead entirely.

```bash
docker compose up -d --build
caffeinate -i worker/.venv/bin/python bench/run.py                    # full run (~1.5 h)
worker/.venv/bin/python bench/run.py --quick --out-dir /tmp/tf-bench  # smoke test (~5 min)
worker/.venv/bin/python bench/run.py --report-only                    # re-render from benchmarks.json
```
"""


def write_report(r: dict[str, Any], out: Path) -> None:
    m, env, s = r["machine"], r["env"], r["env"]["settings"]
    thr, lat, rec = r["throughput"], r["latency"], r["recovery"]
    counts = sorted({t["workers"] for t in thr})
    laptop = "Docker Desktop" in (m.get("docker_os") or "")
    cores = (
        f"{m['perf_cores']} performance + {m['eff_cores']} efficiency cores"
        if m.get("eff_cores")
        else f"{m['cpus']} CPUs"
    )
    host = " ".join(x for x in (m.get("model"), m["cpu"]) if x)
    L: list[str] = [
        "# TaskFlow benchmarks",
        "",
        f"_Generated by `bench/run.py` on {env.get('finished', env['started'])[:16].replace('T', ' ')}._",
        "",
    ]
    if not r.get("complete"):
        L += [f"> ⚠️ **Incomplete run:** {env.get('aborted', 'stopped early')}.", ""]
    if laptop:
        L += [
            "> **Laptop run.** Everything (API, Postgres, Redis, coordinators, workers) shares one "
            "laptop's CPUs inside Docker Desktop's virtual machine. Treat absolute numbers as a "
            "floor; the scaling *shape* and the latency/recovery behaviour are the point.",
            "",
        ]
    L += [
        "## Setup",
        f"- **Host:** {host}, {cores}, {m['ram_gb']} GB RAM ({m['os']})",
        f"- **Docker {m['docker']}** ({m['docker_os']}): {m['vm_cpus']} CPUs, {m['vm_mem_gb']} GB for containers",
        "- Postgres 16, Redis 7 (AOF everysec), 2 coordinators (leader + standby), N workers; "
        "each worker process runs one job at a time.",
        f"- **Settings:** {s['repeats']} repeat(s); throughput window {s['duration']:.0f} s after a "
        f"{s['warmup']:.0f} s warm-up; latency {s['lat_duration']:.0f} s per load after a "
        f"{s['lat_warmup']:.0f} s warm-up; {s['recovery_trials']} recovery trials.",
        f"- **Machine state:** free disk {env['free_gb_before']} → {env.get('free_gb_after', '?')} GB; "
        f"swap used {env['swap_mb_before']:.0f} → {env.get('swap_mb_after') or 0:.0f} MB.",
    ]
    if env["other_containers"]:
        L.append(
            f"- **Also running (not TaskFlow):** {', '.join(env['other_containers'])}. "
            "They compete for the same CPUs; see the *other containers* CPU column."
        )
    if "MacBook Air" in (m.get("model") or ""):
        L.append(
            "- **Fanless laptop:** a MacBook Air slows itself down under sustained load. Repeats "
            "are interleaved so this spreads over all configurations; it still lowers every number."
        )
    sb, sa = env.get("swap_mb_before"), env.get("swap_mb_after")
    if sb is not None and sa is not None and sa - sb > 500:
        L.append(
            f"- ⚠️ **Swap grew by {sa - sb:.0f} MB during the run:** memory was short, numbers are noisier."
        )

    if thr:
        base = {
            k: med(t["jobs_per_s"] for t in thr if t["kind"] == k and t["workers"] == counts[0])
            for k in KINDS
        }
        L += [
            "",
            "## 1. Throughput vs worker count",
            f"A paused queue is preloaded, then resumed; completions are counted inside a {s['duration']:.0f} s "
            "window after the warm-up (Postgres timestamps). `noop` = empty jobs (TaskFlow's own "
            "per-job cost: dequeue, claim, record outcome). `10 ms` = jobs that wait 10 ms "
            "(an I/O-bound handler) and write one log line. Values: **median** (min–max) jobs/s "
            "over the repeats.",
            "",
            "| Workers | `noop` jobs/s | speed-up | `10 ms` jobs/s | speed-up | API accept rate (jobs/s, 32 clients) |",
            "|---:|---:|---:|---:|---:|---:|",
        ]
        for n in counts:
            row = [str(n)]
            for k in KINDS:
                v = [t["jobs_per_s"] for t in thr if t["kind"] == k and t["workers"] == n]
                dry = any(t["ran_dry"] for t in thr if t["kind"] == k and t["workers"] == n)
                row += [spread(v) + (" †" if dry else ""), f"{med(v) / base[k]:.1f}×"]
            row.append(spread(t["enqueue_per_s"] for t in thr if t["workers"] == n))
            L.append("| " + " | ".join(row) + " |")
        if any(t["ran_dry"] for t in thr):
            L += [
                "",
                "† the queue emptied before the window closed in at least one repeat (hit `--max-jobs`).",
            ]

        L += [
            "",
            "### Where the CPU went",
            "Average CPU during the measurement window, in **% of one core** (the VM has "
            f"{m['vm_cpus']} cores = {(m['vm_cpus'] or 0) * 100}%). `worker` is all workers together.",
            "",
            "| Run | " + " | ".join(SERVICES) + " | total |",
            "|---|" + "---:|" * (len(SERVICES) + 1),
        ]
        for k in KINDS:
            for n in counts:
                runs = [t["cpu"] for t in thr if t["kind"] == k and t["workers"] == n and t["cpu"]]
                vals = [med(c.get(svc, 0.0) for c in runs) for svc in SERVICES]
                tot = med(sum(c.values()) for c in runs)
                L.append(
                    f"| `{k}`, {n} worker{'s' if n > 1 else ''} | "
                    + " | ".join(f"{v:.0f}%" for v in vals)
                    + f" | {tot:.0f}% |"
                )
        noisy = [
            f"`{t['kind']}`, {t['workers']} worker{'s' if t['workers'] > 1 else ''} "
            f"(repeat {t['repeat'] + 1}): {t['cpu']['other containers']:.0f}%"
            for t in thr
            if t["cpu"].get("other containers", 0) > 50
        ]
        if noisy:
            L += [
                "",
                "⚠️ **Outside noise:** containers that aren't part of TaskFlow used more than half a "
                "core during these measurements, so those numbers are unreliable: "
                + "; ".join(noisy)
                + ".",
            ]

    if lat:
        L += [
            "",
            "## 2. Latency vs load (10 ms handler)",
            "Jobs are sent on a fixed schedule (open loop) at a fraction of the measured `10 ms` "
            "capacity for that worker count. Latency is measured from each job's **scheduled** send "
            "time, so time spent in a slow API counts too. `start` = scheduled → a worker starts "
            "the job; `end-to-end` = scheduled → succeeded. Medians over repeats; p99 shows "
            "(min–max) across repeats.",
            "",
            "| Workers | load | jobs/s | samples | start p50 | start p99 | end-to-end p50 | end-to-end p99 | worst |",
            "|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
        ]
        for n in sorted({x["workers"] for x in lat}):
            for load in sorted({x["load"] for x in lat}):
                rs = [x for x in lat if x["workers"] == n and x["load"] == load]
                if not rs:
                    continue
                L.append(
                    f"| {n} | {load:.0%} | {med(x['rate'] for x in rs):.0f} | {sum(x['samples'] for x in rs):,} "
                    f"| {med(x['start_p50'] for x in rs):.1f} ms | {spread(x['start_p99'] for x in rs)} ms "
                    f"| {med(x['e2e_p50'] for x in rs):.1f} ms | {spread(x['e2e_p99'] for x in rs)} ms "
                    f"| {max(x['e2e_max'] for x in rs):.0f} ms |"
                )
        late = max(x["sender_late_p99_ms"] for x in lat)
        if late > 5:
            L += [
                "",
                f"Note: the load generator itself fell behind by up to {late:.0f} ms (p99) in some "
                "runs; that delay is included in the latencies above (measured from the schedule).",
            ]

    if rec:
        det, comp = [x["detect_s"] for x in rec], [x["complete_s"] for x in rec]
        L += [
            "",
            "## 3. Crash recovery (`kill -9` the worker running a job)",
            "`detect` = kill → attempt marked `lost` and the job requeued. `complete` = kill → job "
            "succeeded on another worker (includes the job's own 2 s). Both clocks are aligned to "
            "Postgres' before each trial.",
            "",
            "Expected detect range ≈ **10–20 s**: the alive key expires 15 s after the worker's "
            "*last* heartbeat (sent every 5 s, so up to 5 s before the kill), and the reaper checks "
            "every 5 s.",
            "",
            f"| {len(rec)} trials | min | median | p90 | max |",
            "|---|---:|---:|---:|---:|",
            f"| detect | {min(det):.1f} s | **{statistics.median(det):.1f} s** | {pct(det, 90):.1f} s | {max(det):.1f} s |",
            f"| complete | {min(comp):.1f} s | **{statistics.median(comp):.1f} s** | {pct(comp, 90):.1f} s | {max(comp):.1f} s |",
            "",
            "Recovery time is a configuration trade-off: `ALIVE_TTL_S` (15 s) and "
            "`REAPER_INTERVAL_MS` (5 s) bound it. Lower values detect crashes faster but risk "
            "reaping a worker that is merely slow (at-least-once makes that safe, but wastes work).",
        ]

    L += ["", CONTEXT]

    if thr:
        L += ["## What the numbers say", ""]
        first, top = counts[0], counts[-1]

        def rate(kind: str, n: int) -> float:
            return med(t["jobs_per_s"] for t in thr if t["kind"] == kind and t["workers"] == n)

        noop1, ten1 = rate("noop", first), rate("10ms", first)
        if first == 1:
            L.append(
                f"- **Per-job overhead:** one worker completes {noop1:,.0f} empty jobs/s "
                f"(≈{1000 / noop1:.1f} ms each) and {ten1:,.0f} 10 ms jobs/s "
                f"(≈{1000 / ten1 - 10:.1f} ms on top of the handler, including its log write)."
            )
        if top != first:
            L.append(
                f"- **Scaling:** at {top} workers, 10 ms jobs run {rate('10ms', top) / ten1:.1f}× and "
                f"empty jobs {rate('noop', top) / noop1:.1f}× faster than with {first}. Jobs with "
                "real work scale close to linearly; empty jobs are pure coordination and hit a "
                "shared limit sooner."
            )
        cpu_top = [
            t["cpu"] for t in thr if t["kind"] == "noop" and t["workers"] == top and t["cpu"]
        ]
        if cpu_top:
            per = {svc: med(c.get(svc, 0.0) for c in cpu_top) for svc in SERVICES}
            shared = [x for x in per if x not in ("worker", "other containers")]
            busiest = max(shared, key=lambda x: per[x])
            total = med(sum(c.values()) for c in cpu_top)
            cap = (m["vm_cpus"] or 1) * 100
            verdict = (
                "the machine's CPUs were close to fully used, so the shared hardware is the "
                "ceiling here rather than one component"
                if total > 0.8 * cap
                else f"the machine still had spare CPU, which points at {busiest} (or waiting on "
                "it, e.g. locks or disk flushes) as the limit; confirming that needs Postgres' own "
                "statistics (pg_stat_statements / wait events)"
            )
            L.append(
                f"- **Bottleneck (empty jobs, {top} workers):** {busiest} was the busiest shared "
                f"service at {per[busiest]:.0f}% of one core; all containers together used "
                f"{total:.0f}% of {cap}%. So {verdict}."
            )
        if m.get("eff_cores") and top > m["perf_cores"]:
            L.append(
                f"- **The chip matters:** this CPU has {m['perf_cores']} fast and {m['eff_cores']} "
                f"slow cores. Above {m['perf_cores']} workers, processes land on the slow cores and "
                "share them with Postgres, Redis and the API, so part of the drop-off at "
                f"{top} workers is the hardware, not TaskFlow."
            )
        if lat:
            lo, hi = min(x["load"] for x in lat), max(x["load"] for x in lat)
            p50 = med(x["start_p50"] for x in lat if x["load"] == lo)
            p_lo = med(x["start_p99"] for x in lat if x["load"] == lo)
            text = (
                f"- **Latency:** at {lo:.0%} load the median job starts {p50:.1f} ms after it was "
                f"due to be sent (p99 {p_lo:.0f} ms)"
            )
            if hi != lo:
                p_hi = med(x["start_p99"] for x in lat if x["load"] == hi)
                text += (
                    f"; at {hi:.0%} load p99 is {p_hi:.0f} ms. How sharply it rises near full "
                    "load shows how much headroom to keep"
                )
            L.append(text + ".")
        if rec:
            L.append(
                f"- **Crash recovery** is set by configuration, not load: median "
                f"{statistics.median([x['detect_s'] for x in rec]):.1f} s to detect, "
                f"{statistics.median([x['complete_s'] for x in rec]):.1f} s until the job finished "
                "elsewhere, far tighter than the defaults of the systems in §4."
            )
        L.append("")

    L.append(RUNNING)
    out.mkdir(parents=True, exist_ok=True)
    (out / "benchmarks.md").write_text("\n".join(L).rstrip() + "\n")
    print(f"wrote {out / 'benchmarks.md'}")


if __name__ == "__main__":
    main()
