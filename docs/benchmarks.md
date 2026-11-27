# TaskFlow benchmarks

> **⚠️ Preliminary results.** These numbers come from a first, short run (2026-11-27) on an 8 GB
> fanless laptop, produced by an earlier version of `bench/run.py`. The benchmark has since been
> rebuilt with a stricter method: time-window measurement, repeats, CPU per service, open-loop
> latency at several loads, and 20 recovery trials (see [Method gaps](#method-gaps-in-this-run)).
> The full run is planned on a more powerful machine; running `bench/run.py` regenerates this file.

## Setup
- **Host:** MacBook Air (fanless), Apple M2 with 4 performance + 4 efficiency cores, 8 GB RAM (macOS)
- **Docker 29.5.3** (Docker Desktop VM): 8 CPUs, 3.8 GB for containers
- **Everything on one machine:** API, Postgres 16, Redis 7 (AOF everysec), 2 coordinators and N
  workers share the VM's CPUs. The dashboard, Prometheus, Grafana and an unrelated local
  Kubernetes container were most likely running too.
- Each worker process runs one job at a time (scale = more processes).

## 1. Drain throughput vs worker count
A paused queue was preloaded, then resumed; the time until every job had succeeded was measured.
`noop` = 2,000 empty jobs (TaskFlow's own overhead per job: claim, record, outcome). `10 ms` =
1,000 jobs that wait 10 ms (an I/O-bound handler). Single run each.

| Workers | `noop` jobs/s | speed-up | `10 ms` jobs/s | speed-up | `noop` run length |
|---:|---:|---:|---:|---:|---:|
| 1 | 797 | 1.0× | 70 | 1.0× | 2.5 s |
| 2 | 998 | 1.3× | 140 | 2.0× | 2.0 s |
| 4 | 1,448 | 1.8× | 280 | 4.0× | 1.4 s |
| 8 | 2,116 | 2.7× | 446 | 6.3× | 0.95 s |

The `noop` runs lasted only 1–2.5 s and completion was checked every 0.2 s, so those figures
carry up to about ±20% error. The `10 ms` runs (2–14 s) are more reliable.

## 2. Latency under steady load (50 jobs/s, 10 ms handler, 15 s)
`wait` = job saved → claimed by a worker; `end-to-end` = job saved → succeeded. Timing starts
when the API saves the job, so time spent inside the API isn't included (the new benchmark
measures from the scheduled send time instead).

| Workers | wait p50 | wait p95 | wait p99 | end-to-end p50 | p95 | p99 |
|---:|---:|---:|---:|---:|---:|---:|
| 1 | 6 ms | 13 ms | 22 ms | 18 ms | 26 ms | 35 ms |
| 2 | 6 ms | 28 ms | 127 ms | 19 ms | 49 ms | 140 ms |
| 4 | 6 ms | 14 ms | 41 ms | 18 ms | 26 ms | 59 ms |
| 8 | 6 ms | 14 ms | 23 ms | 18 ms | 27 ms | 38 ms |

Each row has 750 jobs, so p99 rests on about 8 samples. The 127 ms p99 at 2 workers came from a
single run and has not been re-tested.

## 3. Crash recovery (`kill -9` the worker running a job)
`detect` = kill → attempt marked `lost` and the job requeued. `complete` = kill → job succeeded
on another worker (includes the job's own 2 s).

Expected detect range ≈ **10–20 s**: the alive key expires 15 s after the worker's *last*
heartbeat (sent every 5 s, so up to 5 s before the kill), and the reaper checks every 5 s.

| Trial | detect | complete |
|---:|---:|---:|
| 1 | 11.4 s | 13.6 s |
| 2 | 16.9 s | 19.0 s |
| 3 | 11.8 s | 14.0 s |
| **median** | **11.8 s** | **14.0 s** |

Only 3 trials: enough to confirm the 10–20 s range, not to describe its distribution.
Recovery time is a configuration trade-off: `ALIVE_TTL_S` (15 s) and `REAPER_INTERVAL_MS`
(5 s) bound it. Lower values detect crashes faster but risk reaping a worker that is merely slow
(at-least-once makes that safe, but it wastes work).

## 4. In context: other job systems

Published numbers from other projects (mostly their own benchmarks, on different and usually much
bigger hardware, often with 25–100 jobs running at once per process and with batching). They give
a sense of scale, not a fair head-to-head.

| System | Storage | Empty-job throughput (published) | Default crash-recovery window |
|---|---|---|---|
| Graphile Worker | Postgres | ~15,600/s unbatched, ~183,000/s batched; add→start ≈ 4 ms avg | – |
| Oban | Postgres | ~17,700/s (1M jobs in 57 s, one node) | `Lifeline` rescues after 1 h |
| Que | Postgres | ~7,700/s (gocardless queue-shootout) | – |
| Sidekiq | Redis | ~5,200/s (one process, 25 threads) | – |
| BullMQ | Redis/Valkey | ~5,000–34,000/s | stalled-job check every 30 s |
| **TaskFlow** | Postgres + Redis | ~2,100/s with 8 single-job processes on a laptop | ~10–20 s |

Sources: [Graphile Worker performance](https://worker.graphile.org/docs/performance),
[Oban: one million jobs a minute](https://getoban.pro/articles/one-million-jobs-a-minute-with-oban),
[Oban Lifeline](https://hexdocs.pm/oban/Oban.Plugins.Lifeline.html),
[queue-shootout](https://github.com/gocardless/queue-shootout),
[Sidekiq](https://github.com/mperham/sidekiq),
[BullMQ benchmarks](https://bullmq.io/articles/benchmarks/valkey-performance-across-versions/),
[BullMQ stalled jobs](https://www.mintlify.com/taskforcesh/bullmq/workers/stalled-jobs).

## What the numbers say (with the caveats above)

- **Latency is the strongest result:** a median of ≈ 6 ms from saving a job to a worker starting it,
  even though the job passes through Postgres → outbox → Redis → Postgres claim. That is the same
  range as Graphile Worker's published ≈ 4 ms.
- **Crash recovery is much faster than common defaults:** a median of 11.8 s, against 30 s for BullMQ's
  stall check and 1 h for Oban's Lifeline.
- **Jobs with real work scale almost linearly:** 2.0× / 4.0× / 6.3× at 2 / 4 / 8 workers.
- **Empty jobs scale less well** (2.7× at 8 workers). Each one is pure coordination (two durable
  Postgres writes), so a shared resource sets the limit. **Postgres is the likely bottleneck,
  but this run did not measure it.** The new benchmark records CPU per service to check.
- **The chip is part of the story:** the M2 has 4 fast and 4 slow cores. Above 4 workers, processes
  land on slow cores and share them with Postgres, Redis and the API, so part of the drop-off at
  8 workers is the hardware.
- **Raw empty-job throughput is below the mature systems** (§4). They run many jobs at once per
  process and batch database work; TaskFlow runs one job per process. Per-process concurrency and
  batched claims/completions are the known next optimisations.

## Method gaps in this run

Fixed in the current `bench/run.py`; this run predates those fixes:

| Gap in this run | What the new benchmark does |
|---|---|
| `noop` runs of 1–2.5 s, timed by polling every 0.2 s | Counts completions in a fixed window (default 30 s, after a 10 s warm-up) using Postgres timestamps |
| One run per data point | 3 repeats, shown as median (min–max), interleaved so drift spreads evenly |
| "Postgres-bound" was assumed | CPU per service sampled with `docker stats` during every window |
| Latency at one light load (50 jobs/s) | Open-loop latency at 25 / 50 / 80 / 95% of measured capacity |
| Latency timed from when the job was saved | Timed from each job's *scheduled* send time (no coordinated omission) |
| 3 recovery trials; host and Postgres clocks mixed | 20 trials; clocks aligned to Postgres before each trial |
| Progress query added load; table grew across runs | Gentle polling, and each run deletes its own jobs and vacuums |
| Dashboard / Grafana / other containers running | TaskFlow extras stopped during the run; other containers' CPU reported, with a warning |
| Enqueue rate not measured | API accept rate reported |

A 5-minute smoke test of the new script on this laptop showed why this matters. In one window,
an unrelated container used 180% CPU and halved TaskFlow's single-worker result, and the new
report flagged it automatically.

## Reproduce
```bash
docker compose up -d --build
caffeinate -i worker/.venv/bin/python bench/run.py      # full run, ~1.5 h (macOS; drop caffeinate on Linux)
worker/.venv/bin/python bench/run.py --quick --out-dir /tmp/tf-bench   # 5-minute smoke test
```
Raw numbers for this preliminary run are in `docs/benchmarks.json`, in the old format.
