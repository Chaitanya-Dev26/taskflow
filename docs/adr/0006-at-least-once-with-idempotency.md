# 0006. At-least-once delivery, with idempotency keys on submission

**Status:** Accepted

## Context
Exactly-once execution across a network is impossible in general: a worker can finish a job and
die before reporting it, and nobody can tell that apart from dying before finishing. A system must
choose between possibly running a job twice and possibly never running it.

## Decision
- **Execution is at-least-once.** A job whose worker stops heartbeating is requeued. Handlers are
  expected to be idempotent; the job id is available as `ctx.job_id` (and as `job_id` in
  HTTP-target requests) for that purpose.
- **Submission is deduplicated.** `POST /v1/jobs` accepts an `Idempotency-Key`. The key is unique
  in Postgres and stored with a **fingerprint of the request body**:
  - same key + same body → the original job (`200`, `Idempotent-Replayed: true`)
  - same key + different body → `409`
- Both SDKs always send a key (a random one if the caller doesn't pass one) and retry network
  errors and 5xx responses with the same key.
- Cron fires use the reserved key `sched:<schedule id>:<fire time>`, so a schedule creates at most
  one job per fire time.

## Consequences
- No job is lost; a job may run twice after a lost attempt. The chaos suite asserts that
  duplicates happen **only** for jobs that have a `lost` attempt.
- Client retries are safe, including when the API restarts mid-request (also covered by chaos).
- Handler authors must think about idempotency, which is stated prominently in the README.

## Alternatives considered
- **At-most-once** (delete before running): simpler, but loses jobs on every crash.
- **Exactly-once claims via distributed transactions with the handler's side effects:** not
  achievable for arbitrary side effects such as sending email or calling third-party APIs.
