# TaskFlow — Build Progress

Status legend: ⏳ in progress · ✅ completed · ⬜ not started

| Phase | Name | Status |
|---|---|---|
| 1 | Walking skeleton | ✅ |
| 2 | Reliability (retries, DLQ, timeouts, heartbeats, reaper, graceful shutdown) | ⬜ |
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
