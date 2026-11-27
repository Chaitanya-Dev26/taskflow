"""Prometheus metrics for a worker process (served on METRICS_PORT, default 9100).

Each worker replica is its own scrape target; Prometheus discovers them all through the
`worker` DNS name. Labels stay low-cardinality: job TYPE and QUEUE, never job ids.
"""

from __future__ import annotations

from prometheus_client import Counter, Gauge, Histogram, start_http_server

JOBS = Counter(
    "tf_worker_jobs",
    "Job executions finished by this worker",
    ["type", "outcome"],  # succeeded | retry | dead | timed_out | released
)
RUN_SECONDS = Histogram(
    "tf_worker_job_run_seconds",
    "Handler run time",
    ["type"],
    buckets=(0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60),
)
WAIT_SECONDS = Histogram(
    "tf_worker_job_wait_seconds",
    "Time from when a job was due (run_at) until a worker claimed it",
    ["queue"],
    buckets=(0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60, 300),
)
BUSY = Gauge("tf_worker_busy", "1 while this worker is executing a job")
HTTP_DISPATCH = Counter(
    "tf_worker_http_dispatch", "HTTP-target dispatches by response class", ["status_class"]
)


OUTCOMES = ("succeeded", "retry", "timed_out", "dead", "released")


def zero_init(job_types: list[str], queues: list[str]) -> None:
    """Export known label combinations at 0 from startup. Otherwise a series first appears
    already at 1 and Prometheus' increase()/rate() can't see that first event (ISSUE-025)."""
    for t in job_types:
        for o in OUTCOMES:
            JOBS.labels(type=t, outcome=o)
        RUN_SECONDS.labels(type=t)
    for q in queues:
        WAIT_SECONDS.labels(queue=q)
    for c in ("2xx", "3xx", "4xx", "5xx", "error"):
        HTTP_DISPATCH.labels(status_class=c)


def serve(port: int) -> None:
    if port > 0:
        start_http_server(port)
