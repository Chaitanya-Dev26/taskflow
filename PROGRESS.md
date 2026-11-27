# TaskFlow — Build Progress

Status legend: ⏳ in progress · ✅ completed · ⬜ not started

| Phase | Name | Status |
|---|---|---|
| 1 | Walking skeleton | ✅ |
| 2 | Reliability (retries, DLQ, timeouts, heartbeats, reaper, graceful shutdown) | ✅ |
| 3 | Scheduling (delays, weighted priorities, pause, cron, leader election) | ⬜ |
| 4 | Hardening (idempotency, cancel, Redis-wipe rebuild, PG sweep) | ⬜ |
| 5 | Next.js dashboard, SDKs, HTTP target mode, example shop, callbacks | ⬜ |
| 6 | Metrics, Grafana, structured logs | ⬜ |
| 7 | Chaos suite, benchmarks, CI | ⬜ |
| 8 | Docs, ADRs, incident write-up, deploy, video | ⬜ |

---

## Phase 1 — Walking skeleton ✅
**Completed:** 2026-11-27

### What was built
- **Repo + infrastructure:** `docker-compose.yml` with Postgres 16, Redis 7 (AOF `everysec`), a one-shot `migrate` service, `api`, `coordinator` and a scalable `worker` (`--scale worker=N`). Host ports: API 8080, Postgres 55432, Redis 56379 (chosen to avoid ports already in use on this machine).
- **Schema** (`server/migrations/1764201600000_init.sql`): `jobs`, `job_attempts`, `job_logs`, `workers`, `outbox`, plus a statement-level trigger that runs `pg_notify('tf_outbox')` on every outbox insert.
- **API** (Node 22, TypeScript, Express 5, Zod 4): `POST /v1/jobs` (job + outbox row in one transaction → `202` + `Location`), `GET /v1/jobs/:id` (with attempts and logs), `/healthz`, `/readyz`, `X-API-Key` auth (constant-time compare), consistent JSON errors.
- **Coordinator:** `OutboxRelay`. LISTEN/NOTIFY wake-up plus a 500 ms poll fallback; batches with `FOR UPDATE SKIP LOCKED`; pushes to Redis inside `MULTI` and deletes outbox rows only after Redis has accepted them.
- **Shared Lua:** `lua/dequeue.lua` atomically `LMOVE`s from the first non-paused priority queue into the worker's processing list.
- **Python worker package** (`taskflow-worker`): `@task` registry, `JobContext.log()`, a claim with a conditional `UPDATE` (duplicate-safe), completion fenced on the attempt number, an idle backoff of 5→200 ms, SIGTERM finishes the current job, structured JSON logs, and the `taskflow-worker --tasks module` CLI.
- **Sample handlers:** `noop`, `send_email`, `generate_report`, `flaky_task`, `slow_task`.
- **Design decision made during the phase:** `max_attempts`/`timeout_s` are nullable on the job. A NULL value means "use the `@task(...)` default, then the global default (3 / 30 s)", so handler authors can set sensible defaults.

### Not in Phase 1 (on purpose, coming later)
A handler failure currently goes straight to `dead` (retries and backoff are Phase 2). Delays, cron and weighted priority are Phase 3. `contracts/job.schema.json` comes with the SDKs in Phase 5.

### Verification
| Check | Command | Result |
|---|---|---|
| TypeScript types | `cd server && npx tsc --noEmit` | ✅ clean |
| Node unit + integration tests | `cd server && npx vitest run` | ✅ 20/20 passed (auth, validation, 404/400, outbox transaction, relay FIFO, multi-batch drain, Redis-down keeps outbox rows, LISTEN/NOTIFY wake-up) |
| Python lint/types | `ruff check .` · `mypy taskflow_worker` | ✅ clean |
| Python tests | `cd worker && .venv/bin/python -m pytest` | ✅ 14/14 passed (success path + logs, **duplicate Redis ids run once**, priority order, paused queue skipped, handler error → dead, unknown type, default resolution) |
| End-to-end smoke | `docker compose up -d --build --scale worker=2` then `python3 scripts/smoke.py --jobs 300` | ✅ 300/300 succeeded in 1.51 s; outbox empty afterwards; no leftover Redis processing lists |

### Issues
ISSUE-001, ISSUE-002, ISSUE-003 (all ✅). See `ISSUES.md`.

---

## Phase 2 — Reliability ✅
**Completed:** 2026-11-27

### What was built
- **Retries:** exponential backoff with *full jitter* (`delay = rand(0, min(cap, base·2^(n-1)))`, defaults base 1 s and cap 5 min, configurable). A retry is scheduled in the same transaction as the attempt record and its outbox row (target `delayed`).
- **Promoter (pulled forward from Phase 3, because retries need it):** `lua/promote.lua` atomically moves due members of `tf:delayed` to their ready lists. Members are `queue|job_id`. An unknown queue falls back to the lowest-priority list, so no job is ever dropped.
- **Dead-letter queue:** a job that is out of attempts goes to `dead`. New endpoints:
  - `GET /v1/dead-letter`
  - `POST /v1/dead-letter/replay` (bulk, with type/queue filter, `SKIP LOCKED`)
  - `POST /v1/jobs/:id/retry` (`extra_attempts`, default 1; returns 409 for jobs that aren't dead)
- **`PermanentError`:** a handler can raise it to skip the remaining attempts (for example, invalid input).
- **Timeouts:** `SIGALRM` via `setitimer`. `JobTimeout` subclasses `BaseException`, so a handler's `except Exception` can't swallow it. The attempt outcome is `timed_out`.
- **Effective defaults are now saved in the job row:** at claim time, NULL `max_attempts`/`timeout_s` are filled from the `@task` defaults, so the coordinator sees the real values.
- **Heartbeats:** a background thread sets `tf:alive:{id}` (TTL 15 s) every 5 s and updates `workers.last_heartbeat_at`. The alive key is set *before* the worker joins `tf:workers`.
- **Reaper:** for each worker in `tf:workers` without an alive key, each id in its processing list is handled in a row-locked transaction:
  - job running on that worker: mark the attempt `lost` and requeue the job (or move it to `dead` if out of attempts)
  - job queued/retrying/scheduled (**the worker took the id but crashed before claiming it**): restore the id through the outbox
  - otherwise: skip

  Ids are removed only after their recovery commits.
- **Graceful shutdown:** SIGTERM lets the current job finish, then the worker deregisters. `stop_grace_period: 30s`.
- **Crash-only worker:** on an infrastructure error, the worker exits *without* deregistering, so the reaper recovers its in-flight job. `restart: unless-stopped` brings it back.
- **More API:** `GET /v1/jobs` with state/type/queue filters and an exact keyset cursor (microsecond epoch + id; a JS `Date` would lose microseconds and skip rows). `GET /v1/workers` returns heartbeat age.
- Migration 2: `max_attempts` sanity cap raised to 1000 (manual retries add attempts; the API still caps submissions at 25); a `(created_at, id)` index for keyset pagination.

### Verification
| Check | Result |
|---|---|
| `npx tsc --noEmit` | ✅ clean |
| `npx vitest run` | ✅ 34/34. New: promoter (only due jobs move, queue routing, unknown queue → lowest list, multi-batch, NOSCRIPT recovery); reaper (requeued / dead / restored / skipped all in one scenario, live workers untouched, another worker's job untouched, delayed restore); API (cursor pagination with no gaps or duplicates, filters, retry 202/409/404, bulk replay with filters, workers) |
| `ruff` · `mypy --strict` | ✅ clean |
| `pytest` | ✅ 26/26. New: delayed retry via outbox, last attempt → dead with no outbox row, `PermanentError`, timeout interrupts a handler that tries to swallow it (finishes in under 3 s), stale completion is fenced, heartbeat TTL and deregistration, crash keeps the registration and the processing list |
| **E2E: `kill -9` a worker mid-job** | ✅ The job's attempt 1 shows `lost (heartbeat expired)`; attempt 2 succeeded on another worker. **The job finished 19 s after the kill** (≈15 s TTL + up to 5 s reaper interval, overlapping the 4 s re-run). The killed container was restarted automatically. |
| E2E: smoke with retries | ✅ `smoke.py --jobs 200 --flaky 60`: 260/260 terminal; 56 failed attempts retried; all 60 flaky jobs eventually succeeded |
| E2E: dead-letter + replay | ✅ 3 jobs with `fail_rate=1.0, max_attempts=2` went to dead; replay → `{"replayed":3}` → each got exactly one more attempt (3/3) |
| E2E: graceful shutdown | ✅ `docker stop` during a 4 s job: the job succeeded on attempt 1, and the worker logged `stop requested` → `job succeeded` → `worker stopped`, status `stopped` |

### Issues
ISSUE-004 ✅, ISSUE-005 🔴 (worker-row pruning, scheduled for Phase 4).
