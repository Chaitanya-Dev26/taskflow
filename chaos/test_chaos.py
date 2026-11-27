"""Chaos scenarios. Each one submits load, injects failures while jobs are flowing, waits for
every job to finish, then proves the invariants in harness.check_invariants:

  1. nothing lost       2. every job succeeded       3. every success really ran
  4. a job ran twice only if a worker died mid-job (at-least-once, bounded)
  5. delayed jobs never ran early                    6. one job per idempotency key
"""

from __future__ import annotations

import threading
import time

from .harness import (
    JOBS,
    Run,
    check_invariants,
    flush_and_restart_redis,
    kill_leader,
    kill_random_worker,
    restart_api,
    submit,
    wait_final,
)


def report(name: str, run: Run, stats: dict[str, int], started: float) -> None:
    print(f"\n[{name}] {stats} in {time.monotonic() - started:.1f}s")
    for e in run.events:
        print("   ", e)


def test_workers_killed_mid_job() -> None:
    run, t0 = Run(), time.monotonic()
    submit(run)
    for _ in range(3):  # three kill -9s while the backlog drains
        time.sleep(1.5)
        kill_random_worker(run)
    wait_final(run)
    stats = check_invariants(run)
    report("worker kills", run, stats, t0)


def test_redis_wiped_and_restarted_mid_run() -> None:
    run, t0 = Run(), time.monotonic()
    submit(run)
    time.sleep(1)
    flush_and_restart_redis(run)
    wait_final(run)
    stats = check_invariants(run)
    report("redis wipe", run, stats, t0)


def test_leader_coordinator_killed() -> None:
    run, t0 = Run(), time.monotonic()
    submit(run)  # 20% delayed: someone must keep promoting them after the leader dies
    time.sleep(1)
    kill_leader(run)
    wait_final(run)
    stats = check_invariants(run)
    report("leader kill", run, stats, t0)


def test_api_restarted_during_submission() -> None:
    run, t0 = Run(), time.monotonic()
    t = threading.Thread(target=submit, args=(run,), kwargs={"patient": True})
    t.start()
    time.sleep(0.5)
    restart_api(run)
    t.join()
    wait_final(run)
    stats = check_invariants(run)
    report("API restart", run, stats, t0)


def test_everything_at_once() -> None:
    """Worker kills + Redis wipe + leader kill + API restart, all during one run."""
    run, t0 = Run(), time.monotonic()
    t = threading.Thread(target=submit, args=(run, JOBS), kwargs={"patient": True})
    t.start()
    time.sleep(0.5)
    restart_api(run)
    kill_random_worker(run)
    time.sleep(1)
    flush_and_restart_redis(run)
    kill_leader(run)
    time.sleep(1)
    kill_random_worker(run)
    t.join()
    wait_final(run, timeout_s=300)
    stats = check_invariants(run)
    report("everything at once", run, stats, t0)
