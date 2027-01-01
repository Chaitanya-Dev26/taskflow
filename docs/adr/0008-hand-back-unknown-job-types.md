# 0008. Workers hand back jobs they can't run instead of failing them

**Status:** Accepted

## Context
Fleets are often mixed: TaskFlow's own workers, a customer's worker image with extra handlers, and
workers that may not deliver HTTP-target jobs (for example, no outbound network). Early on, a
worker that took a job it had no handler for marked the job as failed, and with enough such
workers a job was dead-lettered even though a capable worker existed (ISSUE-019, ISSUE-021).

## Decision
A worker that claims a job it **cannot run** (no handler for the type, or an HTTP-target job when
its `WORKER_HTTP_TARGETS` role is off) **releases** it: the claim is undone, the attempt counter is
restored, and the job is re-queued through the outbox after a delay. The delay grows with how
long the job has gone unhandled (1 s, rising to 5 s), and a hand-back doesn't count as useful work,
so idle incapable workers keep backing off (ISSUE-024). Only if no worker runs the job within
`UNKNOWN_TYPE_GRACE_S` (600 s by default) of the first hand-back is it dead-lettered, with an error
naming the job type. The clock starts at the first hand-back (`jobs.unhandled_since`), not at
creation, because a delayed job is old before any worker has seen it (ISSUE-035).

## Consequences
- A job type is never dead-lettered just because the wrong worker picked it up first.
- Worker roles (`WORKER_HTTP_TARGETS=false` / `--no-http-targets`) let operators split
  responsibilities safely.
- A job can bounce between incapable workers before reaching a capable one, adding seconds of
  latency in mixed fleets. Type-aware routing is listed as a known limitation in
  [design.md](../design.md).
- A typo in a job type is reported after the grace period, not instantly.

## Alternatives considered
- **Fail immediately:** the original behaviour; wrong in mixed fleets.
- **Per-type queues or capability-aware dequeue:** no bouncing, but changes the Redis layout and
  the Lua scripts; a candidate for a later version.
- **Workers advertise capabilities and the API rejects unknown types:** couples submission to
  worker availability and breaks jobs submitted before a worker is deployed.
