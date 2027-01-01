# TaskFlow — Build Progress

Status legend: ⏳ in progress · ✅ completed · ⬜ not started

| Phase | Name | Status |
|---|---|---|
| 1 | Walking skeleton | ✅ |
| 2 | Reliability (retries, DLQ, timeouts, heartbeats, reaper, graceful shutdown) | ✅ |
| 3 | Scheduling (delays, weighted priorities, pause, cron, leader election) | ✅ |
| 4 | Hardening (idempotency, cancel, Redis-wipe rebuild, PG sweep) | ✅ |
| 5 | Next.js dashboard, SDKs, HTTP target mode, example shop, callbacks | ✅ |
| 6 | Metrics, Grafana, structured logs | ✅ |
| 7 | Chaos suite, benchmarks, CI | ✅ |
| 8 | Docs, ADRs, incident write-up, deploy, video | ⏳ |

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

---

## Phase 3 — Scheduling ✅
**Completed:** 2026-11-27

### What was built
- **Delayed jobs:** `POST /v1/jobs` accepts `delay_ms` or `run_at` (ISO-8601, mutually exclusive). `run_at` is computed with **Postgres' clock**. A future job is `scheduled`, and its outbox row targets `tf:delayed`. `insertJobWithOutbox()` is shared by the API, `trigger` and the cron scheduler.
- **Weighted priorities:** `dequeue.lua` picks among non-empty, non-paused queues with probability ∝ weight (default `high:6, default:3, low:1`). Empty queues don't use up their share. The randomness is passed in from the caller so the script stays deterministic. Workers are configured with `WORKER_QUEUES=high:6,default:3,low:1` or `--queues`.
- **Clock-skew safety:** if a job reaches a worker before Postgres considers it due, the worker re-delays it through the outbox (`requeue_if_early`) instead of dropping it.
- **Pause/resume:** `POST /v1/queues/:name/pause|resume`. The `queues` table in Postgres is the source of truth, with write-through to `tf:paused`; the coordinator re-syncs every 5 s, so pauses survive a Redis wipe. `GET /v1/queues` returns, per queue: paused, Redis ready depth, counts by state, and the age of the oldest due-but-waiting job.
- **Cron schedules:** a `schedules` table and the API:
  - `GET/POST /v1/schedules`, `GET/PATCH/DELETE /v1/schedules/:id`
  - `POST /:id/trigger`
  - `GET /v1/schedules/preview?cron=&tz=&count=`

  Supports IANA timezones and 5- or 6-field cron (`cron-parser`). Validation errors: 400 `invalid_cron`/bad timezone, 409 for a duplicate name. Jobs link to their schedule through `jobs.schedule_id` (`ON DELETE SET NULL`).
- **Scheduler loop (every 1 s):** `FOR UPDATE SKIP LOCKED` plus `idempotency_key = sched:<id>:<fire time>` (UNIQUE), so **no double fires**, even with concurrent schedulers or a crash between insert and advance. **Misfire policy:** after an outage, it fires once and then jumps to the next future time (no burst).
- **Leader election:** a session-level `pg_try_advisory_lock`. The leader runs relay, promoter, reaper, scheduler and queue-sync; standbys poll every 2 s. If the lock connection errors or fails its 5 s health check, the leader exits (crash-only) and comes back as a standby. Correctness doesn't depend on the lock; every loop is already safe to run concurrently. Compose now runs **2 coordinators** (`replicas: 2`).

### Verification
| Check | Result |
|---|---|
| `tsc --noEmit` · `ruff` · `mypy --strict` | ✅ clean |
| `vitest` | ✅ **51/51**. New: scheduler (fires once and links the job; not-due/disabled ignored; misfire → single fire after 3 h of missed fires; **5 concurrent schedulers + a forced re-fire → exactly 1 job**); leader election (one leader, failover on release, `pg_terminate_backend` triggers `onLost`); paused-set resync; delayed jobs via the API; schedules CRUD (IST→UTC fire-time check), invalid cron/tz, 409, preview; queue stats; pause/resume writes PG and Redis |
| `pytest` | ✅ **29/29**. New: **weighted dequeue 6:3:1 over 1000 picks (low keeps ~10%)**, empty queues don't consume share, early-promoted job re-delayed rather than dropped, `parse_queues` |
| `scripts/e2e_scheduling.sh` (new, re-runnable) | ✅ delayed 3 s job started after 3.05–3.31 s; a paused queue held a job for 2 s and resume released it; a 2 s cron fired 4 times in ~7 s; **stopping the leader → the standby held the lock in 1–2.25 s** and ran a delayed job |
| `scripts/smoke.py --jobs 300 --flaky 30` after failover | ✅ 330/330 terminal; 29 flaky jobs succeeded after retries and 1 exhausted 5 attempts → dead (expected ≈3% at 50% failure) |

### Issues
ISSUE-006 ✅ (Docker engine stopped; you restarted it), ISSUE-007 ✅ (the failover test now really exercises the standby).

---

## Phase 4 — Hardening ✅
**Completed:** 2026-11-27

### What was built
- **Idempotency keys:** the `Idempotency-Key` header on `POST /v1/jobs`.
  - A repeated identical request returns **200** + `Idempotent-Replayed: true` with the original job.
  - Re-using a key with a *different* request returns **409** `idempotency_conflict`. Requests are compared by a SHA-256 fingerprint of key-order-independent JSON, stored in `jobs.idempotency_fingerprint`.
  - Concurrent duplicates are resolved by the UNIQUE index, so exactly one job is created.
  - The `sched:` prefix is reserved for the cron scheduler.
- **Cancel:** `POST /v1/jobs/:id/cancel` for `scheduled`/`queued`/`retrying` jobs; 409 for running or finished ones. Ids already in Redis are skipped at claim time. `retry` can revive a cancelled job.
- **Redis wipe recovery (`RedisRebuilder`):** a 1 s leader loop. If `tf:epoch` is missing, every waiting job (`queued`/`retrying`/`scheduled`) gets an outbox row again (ready or delayed by `run_at`), `tf:paused` is re-synced, and the epoch is rewritten.
- **Heartbeats re-register:** each beat pipelines `SET tf:alive EX` + `SADD tf:workers`, so live workers reappear in the registry within one interval after a wipe.
- **Postgres-side sweep:** recovers `running` jobs whose worker, according to Postgres, is missing, dead/stopped, or has had no heartbeat for `STALE_RUNNING_AFTER_S` (60 s). This covers a worker dying *after* a Redis wipe, when no processing list exists for the reaper to find.
- **Stale-queue reconciler:** every 5 min, it re-enqueues jobs that have been due for more than 10 min, never started, and have no pending outbox row. This covers partial Redis data loss (the AOF fsync window) when the epoch survived. The trade-off (harmless duplicate ids under very long backlogs) is documented in the code.
- **ISSUE-005 fixed:** stopped/dead worker rows are pruned after 24 h.
- Migration 4: `idempotency_fingerprint`, plus partial indexes for the sweep (`running` by worker) and the reconciler (waiting by `run_at`).

### Verification
| Check | Result |
|---|---|
| `tsc` · `ruff` · `mypy --strict` | ✅ clean |
| `vitest` | ✅ **63/63**. New: fingerprint key-order independence; idempotent replay (200 + header, one outbox row); a different body → 409; **10 concurrent same-key requests → exactly 1 job**; reserved prefix/length → 400; cancel + retry-after-cancel; cancel running/finished → 409; rebuild (correct ready/delayed targets, running/finished excluded, paused re-synced, second call no-op); PG sweep (stale/dead/unknown worker recovered, healthy untouched); reconciler (only old jobs without outbox rows); worker pruning |
| `pytest` | ✅ **31/31**. New: a cancelled job whose id is still in Redis never runs; **heartbeat re-registers after FLUSHDB** |
| `scripts/e2e_hardening.sh` (new) | ✅ idempotency (same id; different body 409) · a cancelled delayed job stays cancelled · **`FLUSHALL` during submission of 420 jobs (incl. delayed and retrying) → 420/420 succeeded**; the coordinator logged `redis epoch missing: rebuilt queues from postgres` (129–211 jobs requeued across runs) · **`FLUSHALL` then `kill -9` the worker mid-job → the Postgres sweep recovered it; succeeded 65 s after the kill** (60 s staleness + sweep interval) |
| Regression | ✅ `e2e_scheduling.sh` (standby takeover 2 s) and `smoke.py --jobs 300` pass |

### Issues
ISSUE-005 ✅ (fixed in this phase), ISSUE-008 ✅, ISSUE-009 ✅, ISSUE-010 ✅.

---

## Phase 5 — Integrations, SDKs, dashboard, example app ✅
Started: 2026-11-27. Split into sub-phases, each committed separately:

| Sub-phase | Scope | Status |
|---|---|---|
| 5a | HTTP target mode, signed callbacks, `/v1/stats`, `contracts/` | ✅ |
| 5b | SDKs: `@taskflow/client` (TS) and `taskflow-client` (Python) | ✅ |
| 5c | Next.js dashboard | ✅ |
| 5d | `examples/shop` integration demo | ✅ |

### 5a — HTTP target mode, callbacks, stats ✅ (2026-11-27)
**Built**
- **HTTP target mode (any language, serverless-friendly):**
  - `PUT /v1/targets/:job_type` registers an endpoint in the customer's app. A per-target signing secret (`tfsec_…`) is shown only on create or `rotate-secret`. Also `GET`/`DELETE`.
  - Or submit a job with `target_url` (signed with the global `TASKFLOW_SIGNING_SECRET`).
  - The worker POSTs `{job_id, type, queue, attempt, max_attempts, payload}`. **2xx** → success (the JSON body becomes the result). **429/5xx/timeout/connection error** → retry with backoff. **Other 4xx** → permanent failure. Redirects are not followed.
- **Signatures:** `X-TaskFlow-Signature: t=<unix>,v1=<HMAC-SHA256(secret, "t.body")>` with a 5-minute replay window. The Node and Python implementations are checked against the same fixed test vector.
- **SSRF guard (Node and Python):** blocks loopback/private/link-local (incl. `169.254.169.254`)/CGNAT/multicast/reserved/IPv4-mapped addresses unless `ALLOW_PRIVATE_TARGETS=true` (only on in local compose). The DNS-rebinding window is documented as a known limit.
- **Result callbacks:** `callback_url` on a job. A **Postgres trigger** writes a `callbacks` outbox row in the same transaction as the move to `succeeded`/`dead`/`cancelled`, whichever component made it. The coordinator delivers signed callbacks with exponential backoff (2^n s, max 1 h, 10 attempts).
- **`GET /v1/stats?window_min=`:** per-bucket attempt outcomes (succeeded/failed/timed_out/lost), p50/p95 run time, and totals by state. This feeds the dashboard.
- **`contracts/job.schema.json`:** JSON Schema for Job, TargetDispatch and Callback.
- **`scripts/demo_receiver.py`:** a stand-in "company app" that verifies signatures.

**Verified**
| Check | Result |
|---|---|
| `tsc` · `ruff` · `mypy` | ✅ clean |
| vitest | ✅ **87/87**. New: cross-language signature vector, tamper/replay rejection, 12 SSRF address cases, callback trigger fires only on final states, signed delivery, 503 retry → give up, private URL refused, targets API (secret shown once, rotate, delete, bad scheme 400), job `target_url`/`callback_url`, stats buckets and percentiles |
| pytest | ✅ **53/53**. New: signature vector, SSRF classification and URL checks, real local HTTP server: ad-hoc target success + signature, registered target uses its own secret, 503/429 retried, 422 → dead, unreachable → retried, private target blocked by default (no request sent) |
| `scripts/e2e_integrations.sh` (new) | ✅ The dockerized workers called an app on the host: registered target ✓ · ad-hoc `target_url` ✓ · 422 → dead after 1 attempt ✓ · 500 → retried → dead after 2 ✓ · **5/5 target requests and 2/2 callbacks carried valid signatures**; callbacks `job.succeeded` + `job.dead` ✓ |
| Regression `smoke.py --jobs 300` | ✅ |

**Issues:** ISSUE-011 ✅, ISSUE-012 ✅ (a real bug in the callback retry path, caught by tests).

### 5b — SDKs ✅ (2026-11-27)
**Built**
- `sdk/ts`: **`@taskflow/client`**, zero dependencies (built-in `fetch`), ESM with `.d.ts` output.
  - `enqueue` (delays like `"10m"`, `runAt`, queue, attempts, timeout, `targetUrl`, `callbackUrl`), `getJob`, `listJobs`, `cancel`, `retry`, `waitFor`, `schedules.*`, `targets.register`
  - typed `TaskFlowError`, `verifySignature()`
- `sdk/python`: **`taskflow-client`**, standard library only, with the same surface (`enqueue`, `get_job`, `wait_for`, `cancel`, `retry`, `create_schedule`, `verify_signature`).
- **Safe retries in both:** `enqueue()` always sends an `Idempotency-Key` (auto `sdk:<uuid>` unless given) and retries network errors and 5xx with the *same* key. Non-idempotent calls (cancel/retry) are never auto-retried.
- READMEs with Next.js and Flask receiver examples.

**Verified**
| Check | Result |
|---|---|
| TS SDK `tsc` + `vitest` | ✅ **14/14**: durations, the shared signature vector (string and Buffer), option mapping and auth header, **3 tries (network error → 503 → 202) reuse one idempotency key**, no auto-retry for cancel, `TaskFlowError` mapping, `waitFor` polling, **live test against the running stack** (dedupe by key + result) |
| Python SDK `ruff` + `mypy --strict` + `pytest` | ✅ **11/11**: the same cases against a local fake server, plus a live test |
| `npm run build` | ✅ emits `dist/*.js` + `*.d.ts` |
it
### 5c — Next.js dashboard ✅ (2026-11-27)
**Built** (`dashboard/`). Next.js **16.4.6** (the current stable; the plan said 15, and this is the same framework one major later), App Router with Cache Components, React 19, Tailwind v4, TanStack Query, Recharts, **Lucide icons**.
- **Design (your direction): monochrome, modern, clean.**
  - Zinc tokens for light and dark (the toggle remembers your choice; the default follows the OS).
  - Geist + Geist Mono, thin borders, soft shadows.
  - Job states are told apart by **icon + fill**, not color: `dead` is inverted (solid), `retrying` dashed, `running` spinning, `cancelled` struck through.
  - Queue priority shows as signal bars; attempts as dots.
- **Pages:**
  - **Overview:** 6 stat tiles with sparklines (dead-letter tile inverts when > 0), stacked throughput chart, run-time percentiles, queue backlog bars, recent dead letters, 15m/1h/6h/24h window.
  - **Jobs:** state filter chips, type search, queue filter, keyset pagination, "New job" popover.
  - **Job detail:** attempt timeline (outcome icons, worker, duration, error), terminal-style logs, details, payload/result JSON with copy, retry/cancel.
  - **Queues:** pause/resume, Redis depth, oldest wait, per-state counts.
  - **Workers:** live heartbeat age, current job link, processed count.
  - **Schedules:** toggle, run-now, delete, create form with a **live "next runs" preview**.
  - **Dead letter:** per-row retry plus filtered bulk replay.
  - **HTTP targets:** register, signing secret shown once with copy, rotate, delete.
- **Security:** the browser only calls `/api/tf/*`, a server-side proxy that adds the API key, so the **key is never in the client bundle** (verified: 0 matches in `.next/static`). Non-`/v1` paths → 404. `DASHBOARD_READ_ONLY=true` blocks writes for a public demo.
- **Docker:** `output: "standalone"` image; Compose service `dashboard` on **http://localhost:3100**.

**Verified**
| Check | Result |
|---|---|
| `eslint` · `tsc` · `next build` | ✅ clean; all routes prerendered except `/jobs/[id]` (partial prerender) and the proxy |
| Visual review (headless Chrome screenshots, light and dark) | ✅ overview, jobs, job detail, queues, schedules, workers. Found and fixed ISSUE-015 (metric bug) and ISSUE-016 (chart honesty) this way |
| Proxy write path | ✅ pause → `{"paused":true}`, resume → `{"paused":false}` via `/api/tf` |
| Read-only mode | ✅ POST → 403 `read_only`; GET → 200 |
| API key secrecy | ✅ `grep dev-secret-key .next/static` → 0 files |
| Docker | ✅ `docker compose up -d dashboard` → 200; proxy → api over the compose network |
| Server tests after the stats fix | ✅ vitest 87/87 |

**Issues:** ISSUE-013 … ISSUE-017 (all ✅).

### 5d — Example shop app ✅ (2026-11-27)
**Built** (`examples/shop/`, **Monochrome Goods**). A separate Next.js 16 app that integrates TaskFlow like a real customer, with TaskFlow's code unchanged:
- Integration footprint, about 6 pieces:
  - the SDK, installed as a real package (`npm pack` tarball)
  - `src/lib/taskflow.ts`
  - 2 routes that submit jobs (`/api/signup`, `/api/checkout`)
  - 2 routes that **verify signatures** and receive TaskFlow's calls (`/api/jobs/invoice`, `/api/taskflow/callback`)
  - a startup hook that registers the cron (`instrumentation.ts`)
  - `worker/shop_tasks.py` plus a 3-line Dockerfile built `FROM` the TaskFlow worker image
- What the shop demonstrates:
  - **Python worker mode:** the welcome email runs on the shop's own worker; a double signup produces one email (idempotency)
  - **HTTP target mode:** the invoice is dispatched back into the shop's Next.js route
  - **Signed callbacks:** orders flip to "invoiced"
  - **Cron:** the nightly sales report, which the shop worker computes from the shop's own data
  - **Retries:** a "flaky warehouse" product fails twice, then succeeds
- **UI:** monochrome, matching the dashboard: products, live orders with links to each job in the dashboard, signup with welcome-email status read through the SDK, and a **"TaskFlow traffic" feed** showing each call between the shop and TaskFlow.
- **Docker:** opt-in Compose profile, `docker compose --profile example up -d --build` → shop on **http://localhost:3200**.
- **New TaskFlow feature, worker roles** (from ISSUE-021): `WORKER_HTTP_TARGETS=false` / `--no-http-targets`.

**Verified**
| Check | Result |
|---|---|
| Shop `tsc` · `eslint` · `next build` | ✅ clean |
| Worker `ruff` · `mypy` · `pytest` | ✅ 57/57 (+3 worker-role tests) |
| Server `vitest` | ✅ 87/87 |
| `scripts/e2e_shop.sh` (new) | ✅ **5 consecutive passes**: welcome email ran on the shop worker, and a double signup gave the same job · invoice → `invoiced` via callback · flaky product: `1:failed, 2:failed, 3:succeeded` · forged dispatch → 401, unsigned callback → 401 · cron registered at startup; manual trigger → `sales_report` result `{orders, invoiced, revenue}` |
| Worker roles in practice | ✅ 24/24 invoice attempts ran on core workers, 0 on the shop worker; 9 releases logged |
| Visual check | ✅ screenshot reviewed (light); product card alignment polished |

**Issues:** ISSUE-021 ✅, ISSUE-023 ✅, ISSUE-022 🔴 (flaky test, not reproduced; to be hunted in Phase 7).

### Follow-up after 5d: open issues closed ✅ (2026-11-27)
| Issue | Result |
|---|---|
| ISSUE-019 (mixed fleets) | ✅ **Verified live**: 30/30 shop-only jobs ran on the shop worker on attempt 1; a type nobody handles is dead-lettered after the grace period with a clear error. The grace period is now configurable in Compose. |
| ISSUE-024 (new, found during that check) | ✅ Useless workers no longer starve the capable one: 0 wrongly dead (was 2 of 10), 60% fewer hand-backs. |
| ISSUE-022 (intermittent test) | ✅ Root cause found and reproduced: the Node and Python suites shared a test database and wiped each other's data. Now isolated; 5/5 concurrent rounds pass (59/59 Python and 87/87 Node). |

**All 24 logged issues are now ✅ resolved.** Final checks: pytest 59/59, vitest 87/87, `e2e_shop.sh` 3/3.

---

## Phase 6 — Metrics, Grafana, structured logs ✅
**Completed:** 2026-11-27

### What was built
- **Prometheus metrics from every component** (all prefixed `tf_`, low-cardinality labels only: never job ids):
  - **API** (`GET /metrics`):
    - `tf_http_request_duration_seconds{method,route,status}`, labelled by route *pattern* (`/v1/jobs/:id`), never raw URLs
    - `tf_jobs_enqueued_total{queue,mode}`, `tf_idempotent_replays_total`, plus Node process metrics
  - **Coordinator** (its own `:9464/metrics`, since it has no HTTP API):
    - counters for relay, promotion, recoveries `{source,outcome}`, cron fires, callbacks, Redis rebuilds
    - a leader gauge
    - **gauges computed at scrape time:** queue depth, delayed set size, jobs by state (Postgres), outbox lag, workers by status
  - **Worker** (`:9100/metrics`, each replica):
    - `tf_worker_jobs_total{type,outcome}` (succeeded/retry/timed_out/dead/released)
    - run-time histogram by type, **queue-wait histogram** (due → claimed) by queue
    - busy gauge, HTTP-dispatch status classes
- **Prometheus** (`prom/prometheus:v3.7.3`, http://localhost:9090) with **Docker DNS service discovery**: every coordinator and worker replica is found automatically (`--scale worker=8` needs no config change).
- **Grafana** (`grafana/grafana:12.3.0`, **http://localhost:3300**, anonymous read-only viewer for local dev, telemetry off). The **"TaskFlow overview"** dashboard is provisioned as code and generated by `deploy/grafana/build_dashboard.py`:
  - **Health tiles:** throughput, failure rate, p95 queue wait, backlog, outbox lag, workers up, leader (must be 1)
  - **Throughput & latency:** outcomes/s, queue wait p50/p95/p99, handler run time by type, API p95 by route
  - **Queues & pipeline:** depth per queue, jobs by state, enqueue → relay → promote rates
  - **Reliability:** recoveries, callbacks, dead letters and Redis rebuilds
  - **Monochrome** to match the rest of the project, using grey level × line style to tell series apart
- **Request tracing:** the API honours a valid incoming `X-Request-Id` (or generates one), echoes it, puts it in every API log line, **stores it on the job** (`jobs.request_id`, migration 5), and the worker binds it into every log line for that job. One id links API → Postgres → worker.
- **Structured JSON logs** everywhere (pino / structlog) with `request_id`, `job_id`, `worker_id`, `type`, `attempt`.

### Verified
| Check | Result |
|---|---|
| `tsc` · `ruff` · `mypy --strict` | ✅ clean |
| vitest | ✅ **93/93**. New: request-id echo and persistence, unsafe id replaced, `/metrics` without the API key using route patterns (raw ids absent), scrape-time gauges (queue depth, delayed, jobs by state, outbox lag ≥ 7 s, workers), relay counter + lag back to 0, zero-initialised counters |
| pytest | ✅ **62/62**. New: outcome counters for succeeded/retry/dead/released, run and wait histograms, busy gauge, `request_id` returned by claim, zero-init |
| Prometheus targets | ✅ all **6 discovered and up**: api, 2 coordinators, 3 workers (incl. the shop worker) |
| Metrics vs reality | ✅ `tf_jobs_enqueued_total` = **663** = 660 (smoke) + 3 (shop; the double signup counted once) · exactly **1 leader** · outbox lag 0 · Redis rebuilds = 2 after 2 deliberate FLUSHALLs · a recovery after a live `kill -9` shows up in `increase()` |
| Request tracing | ✅ `X-Request-Id: trace-demo-18679` found in the response header, API log, `jobs.request_id` and the worker's `job succeeded` log line |
| Grafana | ✅ healthy (12.3.0), dashboard auto-provisioned in folder "TaskFlow"; screenshots reviewed |
| Full regression | ✅ `e2e_scheduling`, `e2e_hardening`, `e2e_integrations`, `e2e_shop`, `smoke.py` all pass |

### Issues
ISSUE-025 ✅ (first counter event invisible to `increase()`), ISSUE-026 ✅ (Grafana series indistinguishable).

---

## Phase 7 — Chaos suite, benchmarks, CI ✅
**Completed:** 2026-11-27

### What was done
- **Chaos suite** (`chaos/`): **5/5 scenarios passed at 300 jobs each**: worker kills, Redis wipe + restart, leader kill, API restart during submission, and everything at once. Results are in the final Phase 7 write-up.
- ISSUE-027 and ISSUE-028 (found by the chaos run when Docker died) fixed.
- **SDK compatibility (ISSUE-029, option A):** SDK built with TypeScript 5; `npm run test:compat` passes on TS 5.0 / 5.4 / 5.9 / 7.0.

- **Server checks (your decision B):** keep TypeScript 7, **no ESLint** for the server. Strict type checking now also covers the **test files** (`npm run typecheck:test`, 12 files, 0 errors; a deliberate error was caught). Linting still exists elsewhere: Ruff (worker, chaos, bench) and ESLint (dashboard, shop).

- **Benchmarks (your approval C):** `bench/run.py` measured drain throughput at 1/2/4/8 workers, latency under steady load and crash recovery → **`docs/benchmarks.md`** (raw numbers in `docs/benchmarks.json`; `--report-only` re-renders the report). Headlines on an Apple M2 laptop with everything in one Docker VM:
  - 10 ms jobs: **70 → 140 → 280 → 446 jobs/s** (2.0× / 4.0× / 6.3×)
  - empty jobs: 797 → 2 116 jobs/s (Postgres-bound)
  - median **6 ms** submit → start, **18 ms** end-to-end
  - crash recovery median **11.8 s** detect / **14.0 s** done
- Report reviewed before committing: bars rescaled per column, recovery wording corrected (the real range is 10–20 s, since the TTL counts from the *last* heartbeat), and an analysis section added, including the one p99 outlier (127 ms at 2 workers) as measured.

- **Benchmark review and upgrade (your choice A; ISSUE-030):** research against published numbers
  (Graphile Worker, Oban, Que, Sidekiq, BullMQ) found TaskFlow's latency (~6 ms) and crash
  recovery (~12 s) competitive. It also found gaps in the benchmark method.
  - `bench/run.py` was rebuilt:
    - time-window throughput with warm-up
    - 3 interleaved repeats
    - CPU per service
    - open-loop latency at 25 / 50 / 80 / 95% load, timed from the scheduled send
    - 20 recovery trials with aligned clocks
    - per-run cleanup
    - disk and swap guards
    - TaskFlow extras stopped during the run
    - an outside-noise warning
    - `--quick` smoke mode
  - `docs/benchmarks.md` is now labelled **preliminary**:
    - the unproven "Postgres-bound" claim was corrected
    - notes added on the 4 fast / 4 slow cores and the fanless laptop
    - a comparison with other systems was added
  - **Verified:** `--quick` smoke run end to end (throughput, latency, recovery, report). It caught
    real outside noise (an unrelated container at 180% CPU). The stack was restored afterwards.
  - **Full run deferred** to a more powerful machine, at your request (~1.5 h, one command).

- **CI (`.github/workflows/ci.yml`)**, written locally; **nothing pushed**. It runs on every push to
  `main` and on every pull request, as six jobs:

  | Job | Checks |
  |---|---|
  | Server | type-check (source + tests), build, unit + integration tests against Postgres/Redis service containers, `npm audit` |
  | Worker + Python SDK | Ruff lint + format (whole repo), strict mypy for both packages, worker and SDK tests |
  | TypeScript SDK | type-check, tests, customer compatibility on TypeScript 5.0 → 7, `npm audit` |
  | Dashboard / Example shop | ESLint, production build (includes type-check), `npm audit` |
  | End-to-end (after Server + Python pass) | full Docker stack → smoke test → chaos run (60 jobs per scenario) → container logs uploaded on failure → torn down |

  Design choices:
  - service containers use the same ports as `docker-compose.yml`, so there's no CI-only configuration
  - Python tools pinned (ruff 0.17.6, mypy 2.4.1, pytest 9.2.0)
  - read-only permissions
  - superseded PR runs are cancelled
- **Verified:**
  - `actionlint` 1.7.7: clean
  - every job's commands were run on a **fresh copy containing only the files git would commit**, with Python 3.12 as in CI:
    - server: 11 test files / 93 tests
    - Python: ruff + mypy clean, worker 62/62, SDK 11/11
    - TypeScript SDK: 14/14 and compatibility on TS 5.0 / 5.4 / 5.9 / 7.0
    - dashboard and shop: lint + build
    - shop: re-verified with an empty npm cache
  - end-to-end steps against the local stack: smoke 200/200, chaos 5/5 at 60 jobs in 65 s
- **Published (your OK):** https://github.com/Chaitanya-Dev26/taskflow (public). Commits use your GitHub no-reply address.
- **First CI run on GitHub ✅** ([run 46043951699](https://github.com/Chaitanya-Dev26/taskflow/actions/runs/46043951699)): all 6 jobs green in about 3 min wall-clock.
  - server: 11 test files
  - worker: 62 passed
  - Python SDK: 10 passed, 1 skipped (the live-API test; no API runs in that job)
  - end-to-end: stack built from scratch → smoke 200/200 → chaos **5/5 in 34.6 s** → `down -v`
  - This also covers the end-to-end steps that were deliberately not run locally.
- **Found and fixed while doing this:**
  - ISSUE-031 (unlinted Python files)
  - ISSUE-032 (the shop's Docker image could no longer be built)
  - ISSUE-001 re-checked: still a moderate advisory with no upstream fix; CI fails only on high/critical
- **Shop on the new image (your OK):** `scripts/e2e_shop.sh` **5/5 passed**.

**Issues this phase:** ISSUE-027, 028, 029, 030, 031, 032 ✅. ISSUE-001 re-checked.

---

## Phase 8 — Docs, ADRs, incident write-up, deploy, video ⏳
Started: 2026-11-27 · **Not completed:** the open tasks below are planned but not done, on purpose (your instruction).

### Done
- **README rewritten** for recruiters and integrators:
  - highlights, Mermaid architecture diagram, how a job flows, quickstart with service URLs
  - **"Integrate TaskFlow into your project"** (your request):
    - Step 1: run TaskFlow (secrets, production note)
    - Step 2: submit jobs (REST from any language; TypeScript and Python SDKs; how to install them, since they aren't published)
    - Step 3a: Python worker mode (`@task`, `ctx`, `PermanentError`, worker image, `docker run`, worker roles)
    - Step 3b: HTTP target mode (registration, the signed request, verifying it, response-code table)
    - Step 4: results (polling, signed callbacks)
    - cron schedules; the example shop as a complete reference
  - full REST API table, configuration table, failure-handling table (each row says which test covers it), observability, development and CI, project layout, further reading
  - **Every fact checked against the code** while writing. Corrections caught that way:
    - `retry` accepts only `dead`/`cancelled` jobs
    - backoff defaults are 1 s / 5 min
    - the default for `max_attempts` is 3
    - the damaged-AOF repair is verified by hand, not by a test
- **`docs/design.md`:** goals and non-goals, components, data model (tables and Redis keys), job-lifecycle state diagram, coordinator loops with real intervals, guarantees, failure handling, security, performance, known limitations. Checked against the code; examples:
  - the SSRF guard's address ranges were tested directly (CGNAT, metadata address and IPv4-mapped IPv6 are blocked)
  - the callback trigger and the coordinator's loop wiring were read
  - the success fence (`state IN ('running','retrying') AND attempts = …`) defines the documented "late results" rule
- **`docs/adr/`: 8 decision records** plus an index:
  - Postgres as source of truth, transactional outbox, lists + Lua vs. Streams, weighted priority, advisory-lock leader election, at-least-once with idempotency keys, HTTP target mode, handing back unrunnable jobs
  - two wrong statements caught by checking the code: workers *poll* (5 → 200 ms idle backoff) rather than block; a queue weight of 0 is accepted and skipped
- **Verified (without Docker):**
  - README TypeScript samples type-check against the real SDK (TypeScript 5, strict)
  - the Python SDK installs from the public GitHub repo, and its README example ran a job end to end (before Docker was closed)
  - 0 broken links or anchors in README, design doc and ADRs

- **README turned into a front page (2027-01-01):** what TaskFlow is and why, features, quickstart, short code samples, how it works, reliability, performance, project status, and dashboard screenshots in light and dark (real dashboard, demo data).
  - The step-by-step guide moved to `docs/integration.md`; the REST API, configuration and monitoring moved to `docs/reference.md`. Failure cases beyond the main ones are in `docs/design.md` §7.
- **Website as the front page (2027-01-01):** `site/`, a landing page with pricing, docs and contact, opens first at http://localhost:3100. The dashboard moved to `/dashboard`.
  - There are no accounts yet, so "Sign in" and "Start free" open a launch page with a countdown. Its date (1 March 2027) is a placeholder.
  - The two stay separate apps. A new Compose service `site` (nginx) serves the website as plain files and passes `/dashboard` on, so the website can also go online alone.
  - The website shows features that aren't built yet. `site/README.md` lists which ones.
  - CI checks the website too, and `scripts/e2e_website.sh` tests both behind one address.

### Open tasks and how we'll do them
| # | Task | Plan | Needs |
|---|---|---|---|
| 1 | **Finish the README checks that need Docker** | The custom worker image from Step 3a was built, but no job ran on it (the stack stopped, ISSUE-033). Re-run: build `FROM taskflow-worker:dev`, run it with `WORKER_HTTP_TARGETS=false`, submit one good and one bad job (expect `succeeded` and `dead` via `PermanentError`). Then register and delete a target, and call the schedule preview from the README. Remove the test container and image afterwards. | Docker open (your OK) |
| 2 | ~~Check the Mermaid diagrams on GitHub~~ | ✅ Done 2027-01-01: all of them render. The README's was so wide that GitHub shrank it until the text was unreadable, so the README and integration diagrams were redrawn vertically and the detailed version moved to `docs/design.md` §2. | – |
| 3 | **Incident write-up** (`docs/incidents/`) | Write one real bug as a blameless postmortem: summary, impact, timeline, root cause, fix, verification, lessons. Best candidate: **ISSUE-028** (a damaged Redis AOF kept all of TaskFlow down; the fix had a bug of its own). Alternatives: ISSUE-024 (capable worker starved) or ISSUE-032 (unbuildable image hidden by npm's cache). | Your choice of incident |
| 4 | **Deploy a live demo** | One small Linux VPS running `docker compose` with secrets set, HTTPS through a reverse proxy, only the dashboard (read-only) and the API exposed, Postgres/Redis/Grafana private. | Your permission: costs money, needs an account |
| 5 | **Demo GIF and 2–3 min video** | Script: submit jobs → dashboard → kill a worker and wipe Redis live → every job still completes → Grafana → the shop integration. Record with screen capture; add the GIF to the README. | Docker open; you record or approve the recording |
| 6 | **Full benchmark run** (from ISSUE-030) | `caffeinate -i worker/.venv/bin/python bench/run.py` (~1.5 h) on a more powerful machine, quiet, ≥ 20 GB free disk; regenerates `docs/benchmarks.md`. | A more powerful machine |
| 7 | ~~Push the pending commits~~ | ✅ Done 2027-01-01: pushed as `fix/review-2026-12-30`, CI green, then merged into `main`. | – |
| 8 | ~~ISSUE-001 decision~~ | ✅ Done 2027-01-01: patched `glob`/`minimatch` through an npm `override`, all tests re-run. | – |

**Issues this phase:** none open.
- **ISSUE-033** ✅ the containers were stopped from the Docker Desktop window; not a TaskFlow bug.
- **ISSUE-034 to ISSUE-044** ✅ found in a code review on 2026-12-30, all fixed by 2027-01-01 on the branch `fix/review-2026-12-30`. pytest 95/95, vitest 118/118. Two new migrations (`unhandled_since`, `requeued_at`).
- **ISSUE-001** ✅ `npm audit` is clean.
- **CI on the fixes ✅** ([run 53134409380](https://github.com/Chaitanya-Dev26/taskflow/actions/runs/53134409380)): all 6 jobs green, including the Docker stack, the smoke test and the chaos suite (5/5 in 33.8 s at 60 jobs per scenario).
