#!/usr/bin/env python3
"""End-to-end smoke test against a running stack (`docker compose up -d`).

Submits N jobs through the public API and waits until every one reaches a terminal state.
Uses only the standard library so it runs anywhere.

    python3 scripts/smoke.py --jobs 200
"""

from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

TERMINAL = {"succeeded", "dead", "cancelled"}


def call(base: str, key: str, method: str, path: str, body: dict | None = None) -> dict:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(
        f"{base}{path}",
        data=data,
        method=method,
        headers={"X-API-Key": key, "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        return json.loads(resp.read())


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://localhost:8080")
    ap.add_argument("--key", default="dev-secret-key")
    ap.add_argument("--jobs", type=int, default=200)
    ap.add_argument("--timeout", type=float, default=60)
    ap.add_argument(
        "--flaky",
        type=int,
        default=0,
        help="also submit N flaky_task jobs (50%% failure rate, 5 attempts); they may end dead",
    )
    args = ap.parse_args()

    kinds = [
        {"type": "noop"},
        {"type": "send_email", "payload": {"to": "smoke@example.com", "latency_s": 0.01}},
        {"type": "generate_report", "payload": {"rows": 1000}, "queue": "low"},
        {"type": "noop", "queue": "high"},
    ]
    t0 = time.monotonic()
    with ThreadPoolExecutor(max_workers=16) as pool:
        ids = list(
            pool.map(
                lambda i: call(args.base, args.key, "POST", "/v1/jobs", kinds[i % len(kinds)])[
                    "job"
                ]["id"],
                range(args.jobs),
            )
        )
    flaky_body = {"type": "flaky_task", "payload": {"fail_rate": 0.5}}
    flaky_ids = [
        call(args.base, args.key, "POST", "/v1/jobs", flaky_body)["job"]["id"]
        for _ in range(args.flaky)
    ]
    ids += flaky_ids
    submit_s = time.monotonic() - t0
    print(f"submitted {len(ids)} jobs in {submit_s:.2f}s")

    pending = set(ids)
    states: dict[str, str] = {}
    deadline = time.monotonic() + args.timeout
    while pending and time.monotonic() < deadline:
        with ThreadPoolExecutor(max_workers=16) as pool:
            for jid, job in zip(
                list(pending),
                pool.map(
                    lambda j: call(args.base, args.key, "GET", f"/v1/jobs/{j}")["job"],
                    list(pending),
                ),
                strict=True,
            ):
                if job["state"] in TERMINAL:
                    states[jid] = job["state"]
                    pending.discard(jid)
        if pending:
            time.sleep(0.25)

    total_s = time.monotonic() - t0
    summary: dict[str, int] = {}
    for s in states.values():
        summary[s] = summary.get(s, 0) + 1
    print(f"terminal states: {summary}; still pending: {len(pending)}; total {total_s:.2f}s")
    flaky = set(flaky_ids)
    non_flaky_ok = all(states.get(j) == "succeeded" for j in ids if j not in flaky)
    if flaky:
        flaky_dead = sum(1 for j in flaky if states.get(j) == "dead")
        print(f"flaky jobs: {len(flaky) - flaky_dead} succeeded after retries, {flaky_dead} dead")
    ok = not pending and non_flaky_ok
    print("SMOKE PASS" if ok else "SMOKE FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
