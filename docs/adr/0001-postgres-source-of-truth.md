# 0001. PostgreSQL is the source of truth; Redis is a disposable index

**Status:** Accepted

## Context
A job system needs fast dequeueing *and* durable state. Redis is fast but, with
`appendfsync everysec`, can lose up to a second of writes, and a `FLUSHALL`, an empty replica or a
damaged append-only file can lose everything. Systems that keep job state only in Redis lose jobs
in exactly those cases. The project's first goal is that an accepted job is never lost.

## Decision
Every job's state lives in PostgreSQL: the `jobs` row, its attempts, logs and result. Redis holds
only **job ids**, used for ordering (ready lists, delayed set) and notification (processing
lists, heartbeats). A worker must **claim** a job in Postgres with a conditional `UPDATE` before
running it, and records the outcome in Postgres, fenced on the attempt number.

## Consequences
- Redis can be wiped at any time: the coordinator detects the missing `tf:epoch` key and rebuilds
  every queue from Postgres. The chaos suite does this under load.
- A duplicate or stale id in Redis is harmless, because the claim simply fails.
- Every job costs at least two Postgres transactions (claim and outcome). This caps raw throughput
  below Redis-only systems; for real workloads (jobs that do work) it isn't the bottleneck.
- Postgres becomes the component that must be highly available.

## Alternatives considered
- **Redis only** (Sidekiq/BullMQ style): fastest, but loses jobs when Redis loses data.
- **Postgres only** (`SKIP LOCKED` polling, like Graphile Worker or Oban): simpler, with one store.
  Redis was kept so that idle workers poll a fast in-memory store instead of Postgres, weighted
  priority runs in one atomic script, and per-worker processing lists make crash recovery precise.
