# 0002. Jobs reach Redis through a transactional outbox

**Status:** Accepted

## Context
Submitting a job touches two systems: insert into Postgres and push to Redis. Doing both from the
API cannot be atomic. If Redis is pushed first and the insert fails, a worker finds an id with no
job. If Postgres is written first and the push fails or the API crashes, the job is stored but
never runs.

## Decision
The API writes the job **and an `outbox` row in the same transaction**. A coordinator loop, the
outbox relay, is woken by `LISTEN/NOTIFY` (with a 500 ms poll as a fallback). It locks a batch of
outbox rows (`FOR UPDATE SKIP LOCKED`), pushes the ids to Redis, then deletes the rows and
commits. Every other path that re-queues a job (retries, recovered jobs, restored ids, Redis
rebuilds, early-promotion corrections) also writes an outbox row instead of touching the ready
queues directly.

## Consequences
- A job that is committed is guaranteed to be pushed eventually, even if Redis or the
  coordinator is down when it is submitted.
- If the relay crashes after pushing but before committing, the ids are pushed again: an
  at-least-once relay. Duplicates are skipped at claim time ([0001](0001-postgres-source-of-truth.md)).
- One extra insert and delete per job, and a small delay (milliseconds with `NOTIFY`).
- All queue writes go through one well-tested path, which made Redis rebuilds trivial.

## Alternatives considered
- **Write Redis from the API after commit:** loses jobs on a crash between commit and push.
- **Two-phase commit / distributed transactions:** not supported by Redis, and far more complex.
- **Postgres logical replication or CDC (Debezium):** robust but heavy infrastructure for one table.
