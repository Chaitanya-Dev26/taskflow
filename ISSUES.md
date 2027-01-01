# TaskFlow — Issues Log

Every error or problem hit during the build is recorded here.
Status: 🔴 open · ✅ resolved

| ID | Phase | Title | Status |
|---|---|---|---|
| ISSUE-001 | 1 | `npm audit`: moderate ReDoS advisory in node-pg-migrate's `glob`/`minimatch` | ✅ resolved (patched 2027-01-01) |
| ISSUE-002 | 1 | Scaffolding script failed to write `server/src/api/routes/jobs.ts` | ✅ resolved |
| ISSUE-003 | 1 | Worker lint/type findings (import order, line length, redundant cast) | ✅ resolved |
| ISSUE-004 | 2 | Lint `SIM105` on a test that deliberately mimics a sloppy handler | ✅ resolved |
| ISSUE-005 | 2 | `workers` table keeps rows for stopped/dead workers forever | ✅ resolved (Phase 4) |
| ISSUE-006 | 3 | Docker engine shut down mid-phase (`Docker Desktop is unable to start`) | ✅ resolved |
| ISSUE-007 | 3 | First failover test passed without actually testing the standby | ✅ resolved |
| ISSUE-008 | 4 | 3 relay tests failed after `jobs.create()` began returning `{ job, created }` | ✅ resolved |
| ISSUE-009 | 4 | `e2e_hardening.sh` aborted silently in check 4 (`pipefail` + `[ ] && echo`) | ✅ resolved |
| ISSUE-010 | 4 | Jobs recovered by the Postgres sweep were labelled "heartbeat expired" | ✅ resolved |
| ISSUE-011 | 5a | HTTP-target test read headers case-sensitively (`KeyError: 'X-TaskFlow-Signature'`) | ✅ resolved |
| ISSUE-012 | 5a | **Bug:** callback retry UPDATE failed: `inconsistent types deduced for parameter $2` | ✅ resolved |
| ISSUE-013 | 5c | First dashboard scaffold left half-installed after an interrupted command | ✅ resolved |
| ISSUE-014 | 5c | Build error: `usePathname()` outside `<Suspense>` blocks prerendering of `/jobs/[id]` | ✅ resolved |
| ISSUE-015 | 5c | **Metric bug:** p50/p95 run time included `lost` attempts (detection latency, ~65 s) | ✅ resolved |
| ISSUE-016 | 5c | Charts misrepresented data (interpolated across idle gaps; bars re-animated every poll) | ✅ resolved |
| ISSUE-017 | 5c | Chrome DevTools tool unusable (its profile was locked by another running browser) | ✅ worked around |
| ISSUE-018 | 5c | **Bug (found by you):** a dead worker showed as "active" and "running" a job forever | ✅ resolved |
| ISSUE-019 | 5d | **Bug:** a worker without the handler dead-lettered jobs other workers could run | ✅ resolved + verified live |
| ISSUE-020 | 5c | **UI bug (found by you):** "New job" and Live buttons flickered on hover | ✅ resolved |
| ISSUE-021 | 5d | **Bug:** HTTP-target job dead-lettered when picked up by a worker with a different network policy | ✅ resolved |
| ISSUE-022 | 5d | Intermittent test failure: `test_adhoc_target_url_success_is_signed_and_result_stored` (1 in 8 full runs) | ✅ resolved |
| ISSUE-023 | 5d | Shop bug: idempotency key reused across restarts, so a new order got an old order's finished job | ✅ resolved |
| ISSUE-024 | 5d | **Bug:** workers that couldn't run a job starved the one worker that could (2 of 10 wrongly dead) | ✅ resolved |
| ISSUE-025 | 6 | **Observability bug:** the first event of a labelled counter was invisible to `increase()`/`rate()` (dashboard showed 0 recoveries after a real one) | ✅ resolved |
| ISSUE-026 | 6 | Grafana: series in per-type/per-route panels were indistinguishable (all near-white) | ✅ resolved |
| ISSUE-027 | 7 | Postgres/Redis had no restart policy; the chaos harness relied on Docker restarting `docker kill`ed containers | ✅ resolved |
| ISSUE-028 | 7 | **Reliability bug:** a damaged Redis AOF after an unclean shutdown kept Redis (and all of TaskFlow) down | ✅ resolved |
| ISSUE-029 | 7 | SDK type files were built with TypeScript 7, a risk for customers on older TypeScript (raised by you) | ✅ resolved |
| ISSUE-030 | 7 | Benchmark method too weak to trust the throughput numbers (raised by you) | ✅ resolved (full run deferred) |
| ISSUE-031 | 7 | Some Python files were never linted (Grafana generator, shop worker, scripts) | ✅ resolved |
| ISSUE-032 | 7 | **Build bug:** the example shop's Docker image could no longer be built (`EINTEGRITY` on the SDK tarball) | ✅ resolved |
| ISSUE-033 | 8 | All TaskFlow containers were stopped from outside (twice) during the README checks | ✅ resolved |
| ISSUE-034 | 8 | **Bug:** a healthy worker stayed marked `dead` after a freeze, so its longer jobs ran twice | ✅ resolved |
| ISSUE-035 | 8 | **Bug:** delayed or old jobs were dead-lettered by the first worker that couldn't run them | ✅ resolved |
| ISSUE-036 | 8 | **Bug:** a result or error Postgres can't store (`NaN`, null character) crashed the worker | ✅ resolved |
| ISSUE-037 | 8 | **Bug:** a timeout that fired inside `ctx.log()` crashed the worker | ✅ resolved |
| ISSUE-038 | 8 | Each cancelled or duplicate id cost a worker up to 200 ms | ✅ resolved |
| ISSUE-039 | 8 | The stale-queue reconciler got stuck on a large backlog or paused queue and piled up duplicate ids | ✅ resolved |
| ISSUE-040 | 8 | The API answered 500 instead of 4xx for oversized bodies, null characters and other bad requests | ✅ resolved |
| ISSUE-041 | 8 | A disabled schedule accepted an invalid cron expression | ✅ resolved |
| ISSUE-042 | 8 | The relay's LISTEN connection was retried only once after it dropped | ✅ resolved |
| ISSUE-043 | 8 | Stopping the API could fail a request that was still in progress | ✅ resolved |
| ISSUE-044 | 8 | **Security:** callbacks could reach private addresses hidden inside IPv6 ones | ✅ resolved |
| ISSUE-045 | 8 | React error 418 on the dashboard's Overview and Queues pages | ✅ resolved |
| ISSUE-046 | 8 | Website: a link to the place you are already at did nothing | ✅ resolved |
| ISSUE-047 | 8 | Website: the two big buttons at the top of the front page couldn't be clicked | ✅ resolved |
| ISSUE-048 | 9 | The API wrote the API key into its logs | ✅ resolved |
| ISSUE-049 | 9 | The end of a long job log was missing | ✅ resolved |
| ISSUE-050 | 9 | **Security:** a secret in an app's address ended up in errors and logs | ✅ resolved |
| ISSUE-051 | 9 | Schedules couldn't reach apps that get their jobs over HTTP | ✅ resolved |
| ISSUE-052 | 9 | The MCP server only worked well with one agent | ✅ resolved |

---

## ISSUE-001 — npm audit: moderate advisory in migration tooling ✅
- **Phase:** 1
- **Symptom:** `npm audit` → `3 moderate severity vulnerabilities` — `minimatch 7.0.0 - 11.0.0 … denial of service via globparts amplification (GHSA-g3hv-75wg-m249)`, pulled in by `node-pg-migrate >=7.7.0-rc.0` via `glob`.
- **Root cause:** a transitive dependency of the migration CLI. The suggested `npm audit fix --force` would *downgrade* node-pg-migrate to 7.6.1 (a breaking change).
- **Decision / fix:** accepted risk. The vulnerable code only runs at migration time on file paths we control (`-m migrations`); it never sees user input, and the API and coordinator never call it. No downgrade.
- **Follow-up:** re-run `npm audit` in Phase 7 (CI) and upgrade when node-pg-migrate ships a patched `glob`.
- **Phase 7 re-check (2026-11-27):** still 3 moderate, unchanged.
  - node-pg-migrate **9.0.0 is the latest release** and still pins `glob ~13.0.0` (installed: glob 13.0.7 → minimatch 10.2.6).
  - Patched versions exist upstream (glob 14.x, minimatch 11.x), so the only fix today would be forcing them with npm `overrides`, a combination node-pg-migrate hasn't tested. Not done without your OK.
  - CI runs `npm audit --omit=dev --audit-level=high` in every Node job: this moderate item stays visible in the log, and any **high/critical** advisory fails the build.
  - The other three packages (SDK, dashboard, shop) have **0 vulnerabilities**.
- **Resolved (2027-01-01):** `node-pg-migrate` 9.0.1 plus an npm `override` that selects the patched `glob` 15 (and with it `minimatch` 11). `npm audit`: **0 vulnerabilities**.
  - **Problem while fixing:** updating alone wasn't enough. 9.0.1 pins `glob ~14.0.0`, which the advisories also cover, so the override is still needed. It can be removed once node-pg-migrate allows glob 15.
  - **Verified:** only the migration tool's own dependencies changed in the lock file; `npm ci`, all server and worker tests, and the migrations up, all 8 down, and up again on a real database.

## ISSUE-002 — scaffolding wrote to a missing directory ✅
- **Phase:** 1
- **Symptom:** `no such file or directory: …/server/src/api/routes/jobs.ts`
- **Root cause:** the initial `mkdir -p` created `server/src/api` but not `server/src/api/routes`.
- **Fix:** created the folder and re-wrote the file.
- **Verified:** `tsc --noEmit` clean; the route is covered by `test/unit/app.test.ts`.

## ISSUE-003 — worker lint/type findings ✅
- **Phase:** 1
- **Symptom:** `ruff`: import order (I001), `E501 Line too long (105 > 100)` in a test; `mypy --strict`: `store.py:68: error: Redundant cast to "dict[str, Any]"`.
- **Root cause:** psycopg's `dict_row` factory already types rows as `dict[str, Any]`, so the cast did nothing; the other two were style.
- **Fix:** removed the cast, wrapped the SQL string, ran `ruff --fix` + `ruff format`.
- **Verified:** `ruff check` → All checks passed; `mypy` → no issues in 8 files; pytest 14/14.

## ISSUE-004 — lint SIM105 on an intentional test pattern ✅
- **Phase:** 2
- **Symptom:** `SIM105 Use contextlib.suppress(Exception) instead of try-except-pass` in `tests/test_reliability.py`.
- **Root cause:** the test *deliberately* wraps `time.sleep` in `try/except Exception: pass`. It proves that a handler's broad `except` cannot swallow `JobTimeout`, which is why `JobTimeout` subclasses `BaseException`. Rewriting it with `suppress` would still be correct, but would hide what the test is about.
- **Fix:** a targeted `# noqa: SIM105` with an explanation on that one line.
- **Verified:** `ruff check` clean; `test_timeout_interrupts_handler_and_records_timed_out` passes in under 3 s.

## ISSUE-005 — `workers` table grows without bound ✅
- **Phase:** found in Phase 2 (end-to-end shutdown test)
- **Symptom:** after restarts, `GET /v1/workers` lists many `stopped`/`dead` rows. Every process start creates a new worker id (`hostname-pid-random`).
- **Root cause:** nothing ever removes old worker rows.
- **Planned fix (Phase 4):** the coordinator prunes `stopped`/`dead` workers whose last heartbeat is older than a retention window (default 24 h). Job history keeps the `worker_id` string, so no data is lost.
- **Fix (Phase 4):** `pruneWorkers()` in `server/src/coordinator/maintenance.ts` runs every 10 min on the leader (`WORKER_RETENTION_H`, default 24). Active workers are never pruned, however old their heartbeat.
- **Verified:** `maintenance.test.ts › pruneWorkers` deletes old stopped/dead rows and keeps recent-stopped and active ones.

## ISSUE-006 — Docker engine stopped during Phase 3 end-to-end testing ✅
- **Phase:** 3
- **Symptom:** `docker compose up -d --build` hung for 10 min; then `docker compose ps` → `Error response from daemon: Docker Desktop is unable to start`.
- **Investigation:** `~/Library/Containers/com.docker.docker/Data/log/host/com.docker.backend.log` shows `engine linux/virtualization-framework shutdown requested` at 2026-11-27 14:57:49 (local), then a graceful stop of all containers and `backend state changed to stopped`. This was an explicit shutdown request (Docker Desktop UI/tray or the OS), not a TaskFlow crash. The Docker Desktop app processes are still running, but the engine is stopped.
- **Impact:** blocks only the Phase 3 end-to-end checks (two coordinators, failover, live cron). Phase 3 code and its unit/integration tests (51 Node + 29 Python) had already passed against the stack before the stop.
- **Next step:** asked the user whether to restart the Docker engine (in case they stopped it on purpose).
- **Resolution:** the user restarted Docker Desktop. The engine was up within 2 s. The first `docker compose up` attempt was wrapped in GNU `timeout`, which doesn't exist on macOS (`exit=127`), so it never ran. The restarted api/worker/coordinator containers crash-looped until Postgres/Redis came up, which is the intended crash-only behaviour. Re-ran `docker compose up -d --build` without the wrapper → all 7 containers up, one leader plus one standby.
- **Verified:** `scripts/e2e_scheduling.sh` passes and `scripts/smoke.py` passes (see Phase 3).

## ISSUE-007 — first failover test didn't exercise the standby ✅
- **Phase:** 3
- **Symptom:** the first version of the e2e failover check (`docker kill -s KILL <leader>`) passed, but the logs showed the **same** container re-acquiring leadership. `restart: unless-stopped` restarted it in about 1 s, which beat the standby's 2 s lock poll. The test proved recovery, not standby takeover.
- **Root cause:** the test design. It also found the leader by grepping logs, which is ambiguous after restarts.
- **Fix:** the test now (a) finds the leader by asking Postgres who holds the advisory lock (`pg_locks` ⨝ `pg_stat_activity` → client IP → container), (b) `docker stop`s the leader so it stays down, (c) waits until a *different* IP holds the lock, (d) checks that the new leader promotes and runs a delayed job, then (e) restarts the old leader, which rejoins as standby.
- **Verified:** standby takeover in 1–2.25 s across runs (bounded by `LEADER_RETRY_MS=2000`).

## ISSUE-008 — relay tests broke after an API change ✅
- **Phase:** 4
- **Symptom:** `relay.test.ts`: `AssertionError: expected undefined to be 'queued'` (3 tests).
- **Root cause:** to support idempotent replays, `JobsRepo.create()` now returns `{ job, created }` instead of the row. These older tests still read `.state`/`.id` from the return value.
- **Fix:** the tests now destructure `{ job }`. The production callers had already been updated (`tsc` doesn't check `test/`; noted for the CI typecheck in Phase 7).
- **Follow-up (Phase 7, your decision B):** `server/tsconfig.test.json` + `npm run typecheck:test` now type-check all 12 test files too, so a change like this fails the type check immediately instead of only at test runtime. Verified: 0 errors; a deliberately wrong probe line was caught (`TS2322`).
- **Verified:** vitest 63/63.

## ISSUE-009 — e2e script aborted silently under `pipefail` ✅
- **Phase:** 4
- **Symptom:** `scripts/e2e_hardening.sh` printed `== 4. …` and exited with no `FAIL` message.
- **Root cause:** `C=$(docker ps | while read c; do [ … ] && echo "$c"; done)`. When the *last* container doesn't match, the loop's status is 1. With `set -o pipefail`, the command substitution fails and `set -e` exits.
- **Fix:** `if …; then echo; fi` inside the loop, `|| true` on the pipeline, and an explicit `FAIL: no container` check.
- **Verified:** the script passes all 4 checks.

## ISSUE-010 — misleading recovery reason ✅
- **Phase:** 4
- **Symptom:** a job recovered by the Postgres sweep showed `worker … lost (heartbeat expired)`, the Redis reaper's wording, which would mislead someone debugging.
- **Fix:** `Reaper.recoverJob()` takes a `reason`. The sweep records `no heartbeat in postgres for 60s`.
- **Verified:** `maintenance.test.ts` asserts the new message.

## ISSUE-011 — test read HTTP headers case-sensitively ✅
- **Phase:** 5a
- **Symptom:** `KeyError: 'X-TaskFlow-Signature'` in `test_http_targets.py` (2 tests), although the job succeeded.
- **Root cause:** Python's `urllib` normalises header names on outgoing requests (`X-taskflow-signature`). Header names are case-insensitive in HTTP, so real receivers (Express, Next.js, `demo_receiver.py`) are unaffected; the test's dict lookup was the problem.
- **Fix:** the test server lower-cases header names before recording them.
- **Verified:** pytest 53/53; `e2e_integrations.sh` confirms that real receivers validate every signature.

## ISSUE-012 — callback retry path threw a Postgres type error ✅ (real bug, caught by tests)
- **Phase:** 5a
- **Symptom:** `error: inconsistent types deduced for parameter $2` in `CallbackDispatcher.deliverDue()` whenever a callback delivery **failed**. The success path worked, so a demo would have looked fine. In production, every failed callback would have thrown, rolled back the whole batch, and been retried forever without backoff.
- **Root cause:** `$2` was used both as `attempts = $2` (integer) and in `power(2, $2)` (double precision), so Postgres could not infer one type.
- **Fix:** explicit casts `$2::int` and `$5::boolean`.
- **Verified:** `callbacks.test.ts` (503 retried with backoff → failed after 3 attempts; unsafe URL → permanent failure) passes. vitest 87/87.

## ISSUE-013 — interrupted scaffold left a broken `dashboard/` folder ✅
- **Phase:** 5c
- **Symptom:** re-running `create-next-app` → `Either try using a new directory name, or remove the files listed above`. The existing folder had only 27 packages and no `node_modules/.bin/next`.
- **Root cause:** the first scaffold command was interrupted mid-install (you paused to give design direction).
- **Fix:** removed that folder (created only by the interrupted command, inside `taskflow/`) and scaffolded again → `Success!`.

## ISSUE-014 — `usePathname()` blocked prerendering ✅
- **Phase:** 5c
- **Symptom:** `next build` → `Route "/jobs/[id]": Next.js encountered URL data usePathname() in a Client Component outside of <Suspense>` (from `sidebar.tsx`, used in the root layout).
- **Root cause:** with Cache Components (on by default in Next 16), the URL is runtime data on dynamic routes; reading it outside Suspense blocks the static shell.
- **Fix:** the sidebar is split into `Sidebar` (reads the path) and `SidebarView`. The layout renders `<Suspense fallback={<SidebarFallback/>}>`, an identical sidebar with no active item, so the shell prerenders and the highlight streams in. The lint error `set-state-in-effect` in the theme toggle was fixed in the same pass with `useSyncExternalStore` + `MutationObserver`.
- **Verified:** `next build` ✓, all routes static except `/jobs/[id]` (partial prerender) and the proxy (dynamic).

## ISSUE-015 — run-time percentiles included "lost" attempts ✅ (metric bug, found visually)
- **Phase:** 5c
- **Symptom:** in the first dashboard screenshot the Run time chart looked empty. Its Y axis went to 1 minute while real handlers took milliseconds.
- **Root cause:** `/v1/stats` computed p50/p95 over all attempts, including `lost` ones. A lost attempt's `duration_ms` is the time until the reaper noticed the dead worker (~65 s in the Phase 4 test), not handler run time. The metric was wrong, not just the chart.
- **Fix:** the percentiles use `FILTER (WHERE outcome <> 'lost')`. Lost attempts still count as outcomes in the throughput chart.
- **Verified:** `api.test.ts` adds a 65 s lost attempt next to a 40 ms success and asserts p50 = p95 = 40 ms; vitest 87/87.

## ISSUE-016 — charts misrepresented sparse data ✅
- **Phase:** 5c
- **Symptom:** (a) the latency area chart used `monotone` + `connectNulls`, drawing a smooth curve across 30 idle minutes, which shows invented data; (b) a later screenshot showed no throughput bars at all.
- **Root cause:** (a) interpolation across null buckets; (b) Recharts re-animates bars from 0 on every 2 s refetch. The screenshot caught them mid-animation, and the redraw is also distracting on a live dashboard.
- **Fix:** run time is shown as p95 **bars** with p50 **markers** (idle intervals stay visibly empty); animations are off on live charts.
- **Verified:** re-captured screenshots show both charts correctly.

## ISSUE-017 — Chrome DevTools tool unusable ✅ (worked around)
- **Phase:** 5c
- **Symptom:** `The browser is already running for ~/.cache/chrome-devtools-mcp/chrome-profile`.
- **Root cause:** another Chrome instance is using that profile, possibly another session of yours, so I left it alone.
- **Workaround:** screenshots with headless Chrome and a throwaway profile in the session scratch folder (`--headless=new --user-data-dir=<scratch> --virtual-time-budget=6000 --screenshot`). Light mode was forced with `--blink-settings=preferredColorScheme=1`.

## ISSUE-018 — dead worker shown as "active" forever ✅ (found by you while testing the dashboard)
- **Phase:** found during the 5c review; root cause in Phase 4
- **Symptom:** Workers page: `321238ad4a82-1-f3b1 · high · default · low · 61e04ddc`, still "running" 36 minutes after its container was killed.
- **What happened:** this is the worker killed with `kill -9` right after a Redis `FLUSHALL` in the Phase 4 e2e test. Its job `61e04ddc` was correctly recovered by the Postgres sweep (attempt 1 `lost`, attempt 2 `succeeded` on another worker), so no data was lost.
- **Root cause:** `Reaper.sweepStaleRunning()` recovered the *jobs* of stale workers but never updated the *worker rows*. The Redis reaper does mark workers dead, but after a Redis wipe the worker isn't in `tf:workers`, so nothing ever retired it. Its row stayed `active` with a stale `current_job_id`.
- **Fix:** each sweep tick also runs `UPDATE workers SET status='dead', current_job_id=NULL WHERE status IN ('active','stopping') AND last_heartbeat_at < now() - 60s`.
- **Verified:** `maintenance.test.ts` asserts the stale and dead workers are retired, their current job is cleared, and the healthy worker is untouched (vitest 87/87). Deployed to the running coordinators: within one tick the log showed `marked stale workers dead (postgres sweep) ["321238ad4a82-1-f3b1"]`, and the Workers page now lists only the 2 real workers as active.

## ISSUE-019 — wrong worker dead-lettered jobs it couldn't handle ✅
- **Phase:** found while designing 5d (the example shop runs its own worker next to the core workers)
- **Symptom (by design review, then a test):** since Phase 1, a worker that dequeued a job type it had no handler for marked the job `dead`. It also saved *its* default `max_attempts`/`timeout` into the job at claim time.
- **Impact:** in any mixed fleet (several teams or apps sharing queues), jobs would be dead-lettered or get the wrong retry budget, depending on which worker happened to pick them up.
- **Fix:** the worker **releases** the job (claim undone, attempt counter restored, attempt row removed, re-enqueued via the outbox after 1 s) so a capable worker can take it. Dead-lettering happens only if no worker handled the type within `UNKNOWN_TYPE_GRACE_S` (600 s). Defaults are saved only by a worker that has the handler.
- **Verified:** pytest 54/54. A new two-worker test shows a job released by a worker without the handler and then run by the "shop" worker with the shop's `@task(max_attempts=7)`; a separate test covers dead-lettering after the grace period.
- **Verified live (after 5d, on the running stack):**
  - The grace period is now configurable in Compose (`UNKNOWN_TYPE_GRACE_S`, default 600 s); it was set to 20 s for the test.
  - 30 × `send_welcome_email` submitted straight to the API: **30/30 succeeded on attempt 1, all on the shop worker** (after the ISSUE-024 fix).
  - `nobody_handles_this` was dead-lettered after the grace with `no worker handled job type 'nobody_handles_this' within 20s`.
  - The default 600 s was restored afterwards; `e2e_shop.sh` passed 3/3.
  - Observed side effect (by design): while the only capable worker is restarting, its jobs wait (one welcome email took ~35 s during a deliberate restart).

## ISSUE-020 — header buttons flickered on hover ✅ (found by you)
- **Phase:** 5c review
- **Symptom:** on the Jobs page, the "New job" button and the Live pill flickered, especially while hovering over "New job".
- **Reproduced with measurements:** headless Chrome driven over the DevTools Protocol sampled the header every 100 ms for 10 s. The Live pill text alternated `Live · 2s` ↔ `Live · syncing`, its width jumped **86.7 px ↔ 113.2 px**, and the New job button's x-position jumped **1219.5 ↔ 1193 px** (4 moves in 10 s).
- **Root cause:** a layout shift. The header actions are right-aligned, so every 2 s refetch widened the Live pill by 26.5 px and pushed the buttons left, then back. A button under a resting cursor slid out from under it and back, toggling its hover state on and off.
- **Fix:** `LiveIndicator` has fixed text and size. Refresh activity is shown only by the dot (a tiny spinning ring inside a fixed 8×8 px box), with a tooltip "Refreshing…".
- **Verified:** same probe after the fix: **0 moves** on Jobs over 15 s, **0 moves under load** (500-job smoke test running), and 0 moves on Schedules and Dead letter. One x-position and one pill width (88.7 px) throughout.

## ISSUE-021 — an HTTP-target job is runnable by EVERY worker, but not every worker can reach the target ✅
- **Phase:** 5d (shop end-to-end test)
- **Symptom:** checkout of the flaky product: attempts 1–2 → `HTTP 503` (expected), attempt 3 → `UnsafeUrlError: refusing to call private/reserved address 172.25.0.11` → **dead**, although attempt 3 should have succeeded.
- **Root cause:** HTTP-target jobs can be claimed by any worker. Attempt 3 happened to land on the *shop's* worker, which (unlike the core workers) was not configured with `ALLOW_PRIVATE_TARGETS=true`. The SSRF guard then correctly refused, and that refusal is a permanent error. A fleet where workers differ in network access or policy will randomly fail HTTP-target jobs.
- **Running the shop without Docker (your request) makes this certain to happen:** the shop runs on the Mac at `localhost:3200`. The Docker workers reach it only as `host.docker.internal:3200`, a name the Mac itself cannot resolve (`gaierror: nodename nor servname provided`). So whichever URL the shop gives, one group of workers can't reach it.
- **Status (then):** the shop containers were removed at your request while you decided.
- **Decision (yours):** run the shop in Docker **and** add worker roles.
- **Fix:**
  1. *Config:* the shop worker now has the same network policy as every other worker (`ALLOW_PRIVATE_TARGETS`, `TASKFLOW_SIGNING_SECRET`).
  2. *Worker roles (new TaskFlow feature):* `WORKER_HTTP_TARGETS=false` / `taskflow-worker --no-http-targets`. A worker without the HTTP role **releases** HTTP-target jobs (attempt not used, no defaults saved) for workers that have it. It is dead-lettered only if no HTTP-capable worker picks the job up within the grace period. This uses the same release mechanism as ISSUE-019. The shop's worker runs with the role off.
- **Verified:**
  - pytest 57/57. 3 new tests: release to a capable worker (no request sent to the target by the non-HTTP worker, then one request by the capable worker); dead-letter after grace; Python jobs still run on a non-HTTP worker.
  - `e2e_shop.sh` passed 5 runs in a row.
  - Across those runs, **24/24 invoice attempts ran on core workers and 0 on the shop worker**. The shop worker logged 9 releases (`does not run HTTP-target jobs (http_targets off)`).
  - The only dead `make_invoice` job dates from 13:09:37, before the fix.

## ISSUE-022 — one intermittent worker-test failure ✅
- **Phase:** 5d (while adding worker roles)
- **Symptom:** in 1 of 8 full `pytest` runs, `test_adhoc_target_url_success_is_signed_and_result_stored` failed. The captured log shows the worker's claim matched no row (`skipped id (duplicate, cancelled or finished)`), so the job never ran. That run was also slower (14.6 s vs ~8 s).
- **Not reproduced:** the test passed alone 3/3, and the full suite passed 7 more times in a row (57/57).
- **Hypotheses to check:** (a) something else touching the shared test database or Redis DB 15 at the same moment; (b) a timing edge between the job's `run_at` and the claim's `now()`; (c) leftover state from an earlier test.
- **Plan (then):** run the suite repeatedly with extra diagnostics in the claim-skip path to find the real cause. It stays 🔴 until it's understood; no marking it fixed just because it stopped showing up.
- **Investigation (after 5d):**
  1. Added diagnostics: the claim-skip log now includes the job's actual `state / attempts / worker_id / due_in_s`, or `found=None` if the row no longer exists.
  2. 25 consecutive solo runs → **0 failures**, so the cause is outside the worker suite.
  3. Hypothesis: the **Node and Python suites shared one test database (`taskflow_test`) and Redis DB 15**, and the Node suite `TRUNCATE`s the jobs table before every test. Running both at the same time reproduced it every round: Python 4 failed and Node 1–5 failed per round, with the signature `skipped id … found=None`, meaning the job row was deleted between insert and claim. That is the same symptom as the original failure.
- **Root cause:** the shared test database and Redis between the two suites. It's very likely what happened in the original run too; that run predates the diagnostics, so its exact trigger can't be proven.
- **Fix:** the Python suite now uses its own database `taskflow_test_py` and Redis DB 14. The Node suite keeps `taskflow_test` and DB 15. Env vars `PY_TEST_DATABASE_URL` / `PY_TEST_REDIS_URL` override them.
- **Verified:** **5/5 concurrent rounds**: Python 59/59 and Node 87/87 every round, where every concurrent round failed before. This also matters for Phase 7, where CI may run both suites in parallel.

## ISSUE-023 — the shop reused idempotency keys across restarts ✅ (bug in the example app)
- **Phase:** 5d
- **Symptom:** after the shop restarted, a new order `ORD-0001` stayed "pending" forever, while TaskFlow reported its job as `succeeded`.
- **Root cause:** the shop numbered orders from an in-memory counter (restarting at `ORD-0001`) and used `invoice:ORD-0001` as the idempotency key. With the same key **and** the same body, TaskFlow correctly returned the *previous run's* finished job (`200 Idempotent-Replayed`), so the new order was never invoiced. TaskFlow behaved as specified; the client chose non-unique keys.
- **Fix:** each order has a random `uid` (UUID). The key is `invoice:<uid>`, while the display number stays `ORD-0001`. The `welcome:<email>` key stays as it is on purpose: one welcome email per email address, ever.
- **Lesson (worth putting in the docs):** idempotency keys must be unique for the *lifetime of the data*, not just within one process run.
- **Verified:** `e2e_shop.sh` passes repeatedly across shop restarts.

## ISSUE-024 — useless workers starved the capable one ✅ (found while verifying ISSUE-019 live)
- **Phase:** 5d follow-up
- **Symptom:** live test with 10 `send_welcome_email` jobs (only the shop worker has that handler) and a 20 s grace period: **2 of 10 were dead-lettered** with `no worker handled job type 'send_welcome_email' within 20s`, although the shop worker was idle the whole time. The core workers logged 58 hand-backs (5.8 per job).
- **Root cause:** the poll loop speeds up after "work" (5 ms) and slows down when idle (up to 200 ms), and **handing a job back counted as work**. The two core workers that couldn't run the jobs kept polling every few ms and grabbed each released job the moment it reappeared, while the capable shop worker idled at 200 ms and lost almost every race.
- **Fix:**
  1. `process()` returns whether useful work happened. A hand-back or a skipped duplicate is **not** useful, so the loop keeps backing off, and every worker competes on equal footing.
  2. The hand-back delay grows with the job's age: `min(5 s, 1 s + age/20)`, which cuts churn when few workers can run a type.
- **Verified:**
  - 2 new tests (hand-back and duplicate skip are not useful work, a successful run is; delay growth and cap); pytest 59/59 ×3.
  - Live re-test with **30 jobs** and the same 20 s grace: **30/30 succeeded on attempt 1 on the shop worker**, 2.3 hand-backs per job (−60%), average 5.0 s and worst 11.3 s from submit to done.
- **Known limitation (for the design doc):** a type that only some workers can run pays a routing delay. Per-type queues would remove it; recorded as a future improvement rather than built now.

## ISSUE-025 — first event of a labelled counter was invisible ✅ (found during Phase 6 regression)
- **Phase:** 6
- **Symptom:** after the hardening e2e test (a worker killed mid-job, the job recovered), `sum(increase(tf_recovered_jobs_total[10m]))` returned **0**, so the "Recovered jobs" panel showed nothing. Yet the raw counter was 1: `tf_recovered_jobs_total{source="pg_sweep",outcome="requeued"} = 1`.
- **Root cause:** a classic Prometheus pitfall. A labelled counter series only appears on its first increment, already at **1**. `increase()`/`rate()` need an earlier sample to compare against, so the first event is never counted. The panel would miss *the first* recovery, the first failed callback, the first dead job type, which are exactly the events you most want to see. Unlabelled counters (e.g. `tf_redis_rebuilds_total`) were unaffected, which is why the rebuild panel did show the FLUSHALLs.
- **Fix:** every service exports its known label combinations at **0** from startup. Node: `zeroInitCounters(service)` (the API owns enqueue counters; the coordinator owns relay/recovery/cron/callback counters). Worker: `zero_init()` for its registered job types × outcomes, its queues and its HTTP status classes.
- **Verified:** new tests in both suites (series exported before any event). **Live:** after deploying, I killed a worker mid-job; the job recovered in 23 s, and `increase(tf_recovered_jobs_total{source="reaper"}[5m]) ≈ 1.09` (was 0 before the fix; the fraction is normal Prometheus extrapolation).

## ISSUE-026 — Grafana series indistinguishable ✅
- **Phase:** 6 (visual review of the provisioned dashboard)
- **Symptom:** in "Handler run time by job type", "API latency by route" and similar panels, every series was drawn in the same near-white, so they couldn't be told apart. The "Leaders" stat title was also truncated to "Lead…".
- **Root cause:** a single query that yields one series per label value only got one colour override. Grafana's "shades" mode was tried next, but its shades of a near-white base are almost identical.
- **Fix:** the monochrome design gets a second channel: **grey level × line style** (4 greys × solid/dashed/dotted = 12 styles), assigned to known series names (job types, routes, queues, states, callback results). Unknown series fall back to shades. Stat widths rebalanced; the dashboard is generated from code (`deploy/grafana/build_dashboard.py`).
- **Verified:** re-captured panel screenshots: the 7 job-type lines are distinguishable by grey and dash pattern.

## ISSUE-027 — services that didn't come back ✅
- **Phase:** 7 (the first chaos run, interrupted when Docker itself went down)
- **Symptoms:**
  1. After Docker restarted, `postgres` and `redis` stayed `Exited (255)` (restart policy `no`), so the whole system was down until restarted by hand.
  2. During the run, workers killed by the harness (`docker kill -s KILL`, exit 137) didn't come back. After a few kills no workers were left.
- **Root cause:** (1) missing `restart: unless-stopped` on postgres and redis. (2) Docker doesn't reliably apply the restart policy to a container stopped with `docker kill` (it can count as a manual stop), and the harness assumed it would.
- **Fix:** `restart: unless-stopped` for postgres and redis. The chaos harness now acts as the process supervisor (as systemd/Kubernetes would) and `docker start`s every container it kills after 2 s.
- **Verified:** full chaos suite 5/5 (see Phase 7). The 100 jobs of the interrupted run all finished, each executed exactly once, after the stack came back.

## ISSUE-028 — damaged Redis AOF blocked startup ✅ (real reliability bug)
- **Phase:** 7
- **Symptom:** after Docker died abruptly, Redis crash-looped: `Bad file format reading the append only file appendonly.aof.1.incr.aof: make a backup of your AOF file, then use ./redis-check-aof --fix`. With Redis down, TaskFlow was down.
- **Root cause:** an unclean shutdown tore the last write in half (259 bytes at the end of an 11 MB file). Redis refuses to load a damaged multi-part AOF on its own.
- **Design point:** in TaskFlow, Redis is *disposable*: Postgres is the source of truth, and queues can be rebuilt from it.
- **Fix:** `deploy/redis/start.sh` (Redis entrypoint):
  1. if `redis-check-aof` reports damage, repair with `redis-check-aof --fix` (drops the damaged tail)
  2. start Redis
  3. once Redis answers `PONG`, delete `tf:epoch`, so the coordinator **rebuilds every queue from Postgres**, covering anything the repair dropped.
- **Bug found in the first version of the fix:** it waited for `redis-cli ping` to *succeed*, but while Redis is still `LOADING`, `redis-cli` prints an error and exits 0. The `DEL` was sent too early and rejected, and the old epoch survived (it still read 14:03 after the repair). Fixed by waiting for a literal `PONG` and looping until `EXISTS tf:epoch` = 0.
- **Verified:** the real damaged file was repaired (`Successfully truncated AOF`). Then a **deliberately corrupted** AOF (a torn `SET` appended while Redis was stopped): repaired → epoch cleared → the coordinator rebuilt (epoch rewritten at 14:45:06, `tf_redis_rebuilds_total` = 1).
- **Related clean-up:** ioredis printed `Unhandled error event` stack traces while Redis was down. Errors are now logged as one structured warning per 5 s (`redis connection error (client will reconnect)`).

## ISSUE-029 — SDK type compatibility for customers ✅ (raised by you)
- **Phase:** 7 (during the ESLint discussion)
- **Concern:** the TypeScript SDK's `.d.ts` files were generated by TypeScript 7. Newer compilers read older type files, but not necessarily the other way round, so a customer on an older TypeScript could, now or after a future change, get type errors in their build. Their JavaScript would still run.
- **Fix (your decision, option A):**
  1. The SDK is built with **TypeScript 5** (5.9.3), the oldest supported line. The server keeps TypeScript 7; it's never installed by customers.
  2. `npm run test:compat` type-checks a sample customer project using **every public export** against several TypeScript versions.
  3. The README states "TypeScript 5.0 or newer".
- **Verified:**
  - ✅ TS 5.0.4, 5.4.5, 5.9.3 and 7.0.2 all pass.
  - The check really detects problems: TS 4.9.5 is rejected with `TS1383: Only named exports may use 'export type'`, which is why 5.0 is the documented minimum.
  - The example shop (TS 5.9) type-checks with the new build.
  - SDK unit tests 14/14.

## ISSUE-030 — benchmark method too weak to trust the throughput numbers ✅ (raised by you)
- **Phase:** 7 (review of `docs/benchmarks.md`)
- **Symptom:** the published numbers looked precise, but a review against how serious benchmarks are done showed:
  - the `noop` runs lasted 0.95–2.5 s and were timed by polling every 0.2 s (up to about ±20% error)
  - one run per data point (the 127 ms p99 outlier couldn't be told apart from noise)
  - "Postgres-bound" was stated without any measurement
  - latency was tested at one light load and timed from the job's database insert (coordinated omission)
  - only 3 recovery trials, mixing the host's clock with Postgres' clock
  - the unindexed progress query loaded Postgres during the run
  - other apps and containers were running
- **Root cause:** the first benchmark was written to get a scaling curve quickly, not to survive scrutiny.
- **Fix:** `bench/run.py` rebuilt:
  - fixed time-window measurement after a warm-up, using Postgres timestamps (auto-retries with more jobs if the queue runs dry)
  - 3 interleaved repeats, reported as median (min–max)
  - `docker stats` CPU per service during every window
  - open-loop latency at 25/50/80/95% of measured capacity, timed from the scheduled send time
  - host/Postgres clock offset measured NTP-style
  - 20 recovery trials
  - each run deletes only its own jobs and vacuums
  - stops safely below `--min-free-gb`; records swap and other containers
  - stops and restarts TaskFlow's dashboard, Grafana, Prometheus and shop around the run
  - `--quick` smoke mode
- **Verified:**
  - `--quick` run completed end to end (report rendered; ruff and mypy clean; stack restored with 2 workers, dashboard and shop up)
  - the new CPU column exposed real outside noise: an unrelated Kubernetes container used **180% CPU** during the 1-worker `noop` window, dropping that result to 169 jobs/s. The report now flags this automatically.
- **Still to do (your decision):** the full ~1.5 h run on a more powerful machine. Until then `docs/benchmarks.md` is labelled preliminary, with every caveat stated.

## ISSUE-031 — some Python files were never linted ✅
- **Phase:** 7 (writing CI)
- **Symptom:** running Ruff over the whole repo, as CI does, found 24 findings in files that earlier lint runs never covered:
  - `deploy/grafana/build_dashboard.py` (long lines)
  - `examples/shop/worker/shop_tasks.py`
  - `scripts/smoke.py`: `B905` `zip()` without `strict=`
  - `scripts/demo_receiver.py`
  - a code sample in `sdk/python/README.md`
- **Root cause:** Ruff was only ever run per package (`worker/`, `sdk/python/`) and on files touched in a phase. Files outside those packages had no configuration.
- **Fix:**
  - a repo-wide `ruff.toml` (same rules as the worker), so `ruff check .` and `ruff format --check .` cover all Python
  - the files formatted
  - `strict=True` on the `zip()`
  - the five copies of hand-written `histogram_quantile(...)` PromQL in the Grafana generator replaced by one `quantile()` helper
- **Verified:** `ruff check .` and `ruff format --check .` clean (51 files). The regenerated Grafana dashboard is **byte-identical** (SHA-1 `b2375b4…` before and after), so the refactor changed nothing.

## ISSUE-032 — the example shop's Docker image could no longer be built ✅ (latent build bug)
- **Phase:** 7 (found while verifying the CI shop job)
- **Symptom:** `docker compose --profile example build shop` failed with `npm error code EINTEGRITY … integrity checksum failed … wanted sha512-FSKD… but got sha512-+/aN…`. It failed with both `npm ci` and `npm install`. The running shop container still worked because it was built earlier.
- **Root cause:**
  - The shop depended on a packed SDK tarball (`file:../../sdk/ts/taskflow-client-0.1.0.tgz`). The tarball isn't committed and is rebuilt on every machine.
  - The lockfile pinned the checksum of the tarball packed on the Mac by **npm 11.6.2**. Docker (and GitHub's runners) pack with **npm 10.9.9**, which produces different bytes, so the checksum can never match.
  - The bug was hidden since the TypeScript-5 SDK change (ISSUE-029) because nothing rebuilt the shop image after it.
- **Two wrong turns before the fix, both caught by testing:**
  1. A local `npm ci` test in a clean copy *passed*, but only because npm reused the old tarball from the Mac's cache.
  2. Reverting to `npm install` didn't help either.
  From then on, every check used an empty npm cache.
- **Fix (standard npm approach for a package that lives in the same repo):**
  - the shop depends on the SDK folder, `file:../../sdk/ts`
  - `examples/shop/.npmrc` sets `install-links=true`, so npm installs a **real copy** with only the SDK's published files (`dist`, `package.json`, `README.md`), as a customer gets from npm, not a symlink
  - the lockfile entry no longer has a checksum of a build artifact (5-line lockfile diff)
  - Dockerfile and CI now build the SDK, then use the strict `npm ci`; `npm pack` is no longer needed
- **Verified:**
  - the shop Docker image builds (npm 10.9.9; `npm ci` added 369 packages; `Image taskflow-shop:dev Built`)
  - CI shop job in a fresh copy with an **empty npm cache**: SDK build → `npm ci` (363 packages) → lint exit 0 → build exit 0
  - the installed SDK is a real directory identical to the built `dist`
- **Live check (with your OK):** the shop container runs the new image (container image ID = `taskflow-shop:dev` ID `sha256:6c746efc…`). `scripts/e2e_shop.sh` passed **5/5**: signup → welcome email, checkout → invoice with a signed callback, retries with backoff, unsigned requests rejected (401), and the shop's cron report.

## ISSUE-033 — all TaskFlow containers were stopped from outside during the README checks ✅ (not a TaskFlow bug)
- **Phase:** 8 (verifying the README's Docker examples)
- **Symptom:**
  - API calls failed with `curl: (7) Failed to connect to localhost port 8080` and `HTTP 000`.
  - Every TaskFlow container showed `Exited (0)` or `Exited (143)`. This happened twice.
  - The **first time** (around 23:25 IST on 2026-11-27) wasn't observed live; it was noticed about 40 minutes later.
  - The **second time**, the stack was started with `docker compose --profile example start` (no rebuild) and reported `{"status":"ready"}`, then went down again within seconds.
- **What the Docker event log shows (second time):**
  - `00:04:27` the TaskFlow containers start; `00:04:37` migrations finish and the services are up.
  - `00:05:01`–`00:05:02` the **unrelated** container `terramind-control-plane` (a local Kubernetes node) is killed (exit 137).
  - `00:05:03` **every** TaskFlow container receives a stop signal and exits **cleanly**: exit `0`, or `143` (= SIGTERM) for the two Next.js apps.
- **What this rules out:** a crash, out-of-memory kill or TaskFlow bug. Those would show non-zero exits, `OOMKilled`, or only some services stopping. Something outside TaskFlow asked Docker to stop *all* running containers, the unrelated one first.
- **Root cause (found 2027-01-01 in Docker Desktop's logs on disk, without starting Docker):** the containers were stopped from the **Docker Desktop window**, both times. Times are IST:
  - First stop, 2026-11-27 23:23:22: the window (`Docker-Desktop/4.78.0 (Mac; arm64; GUI)`) sent `POST /compose/bulk/:action`, and Compose stopped the project's containers.
  - Second stop, 2026-11-28 00:05:01: a UI action was recorded, then `DockerDesktopUI` stopped the Kubernetes container. Two seconds later the window ran `docker compose --project-name taskflow stop`.
  - That is what the Stop button does with several rows selected. The logs can't show who clicked it.
- **Fix:** nothing to fix in TaskFlow. It shut down cleanly, as it should.
- **Impact:** no data loss (Postgres shut down cleanly; volumes untouched). Two README checks couldn't run (PROGRESS.md, Phase 8, open task 1).
- **Current state:** Docker Desktop is closed and won't be reopened without your OK. The two README checks are still to be done (PROGRESS.md, Phase 8, open task 1).

---

> ISSUE-034 to ISSUE-044 were found in a full code review on 2026-12-30 and fixed by 2027-01-01.
>
> - Each was reproduced first, then fixed with tests that fail on the old code (ISSUE-043's reproduction is a load test), then compared old against new with real processes.
> - Everything ran on a throwaway Postgres 14 and an in-memory Redis stand-in, **without Docker**.
> - On 2027-01-01 the branch was pushed and [CI ran on it](https://github.com/Chaitanya-Dev26/taskflow/actions/runs/53134409380): all 6 jobs green, including the full Docker stack, the smoke test and the chaos suite (5/5).
> - Final state: pytest 95/95, vitest 118/118, tsc, ruff and mypy clean.
> - Problems with the test setup itself are listed [at the end](#problems-with-the-test-setup-while-fixing-issue-034-to-issue-044).

## ISSUE-034 — a healthy worker stayed marked `dead` after a freeze ✅ (real reliability bug)
- **Phase:** 8 (code review); the cause dates from Phase 2, the impact from the Phase 4 sweep
- **Symptom:** a worker that froze for longer than its heartbeat TTL (laptop sleep, VM pause) and then resumed kept `status = 'dead'`, although its heartbeats were fresh again.
- **Impact:** the Postgres sweep recovers `running` jobs of `dead` workers every 5 s. So from then until the worker was restarted, any job it ran for longer than that was declared `lost` and run again elsewhere. On its last attempt, a job could end `dead` although it had succeeded.
- **Root cause:** the reaper and the sweep both set `dead`, but nothing on the worker's side ever set it back. The heartbeat updated only `last_heartbeat_at`.
- **Second path to the same bug:** `dead` rows are pruned after 24 h. A worker frozen for longer resumed with no row at all, which the sweep also treats as gone.
- **Fix (worker only):**
  1. A heartbeat turns `dead` back into `active`. A cleanly `stopped` worker stays stopped.
  2. Claiming a job also records the worker as alive, in the same transaction, so a new job is safe even before the next heartbeat.
  3. If the row was pruned, the heartbeat registers the worker again.
- **Verified:**
  - 4 new tests; 3 failed before the fix, and the fourth guards the `stopped` case. pytest 66/66, vitest 93/93, ruff and mypy clean.
  - Real coordinator and worker processes, worker frozen with `SIGSTOP`, then given an 8 s job while a second worker was idle. Before: started **twice** (`lost`, then `succeeded`). After: started **once**. The same with the row pruned during the freeze.
- **Problem while fixing:** the fix first covered only the `dead` status. Checking who else touches worker rows showed the 24 h pruning, which led to the second path above, and to its own test.
- **What remains (by design):** a job that was running *during* the freeze is still recovered and may run twice. That is the documented at-least-once case.

## ISSUE-035 — delayed or old jobs were dead-lettered by the first worker that couldn't run them ✅ (real reliability bug)
- **Phase:** 8 (code review); the cause dates from the ISSUE-019 fix
- **Symptom:** with mixed workers, a job created an hour ago and due now went straight to `dead` (`no worker handled job type … within 600s`) when a worker without the handler picked it up first. A fresh job was handed back correctly.
- **Also affected:** HTTP-target jobs picked up by `WORKER_HTTP_TARGETS=false` workers, late retries, and dead jobs retried or replayed by hand.
- **Root cause:** the grace period (`UNKNOWN_TYPE_GRACE_S`) was measured from `created_at`. A long delay, a long backlog or a late retry had used it up before any worker saw the job.
- **Fix:** a new column, `jobs.unhandled_since`, records when a worker first handed the job back, and the grace period runs from there. Later hand-backs keep the original time. It is cleared when a capable worker's attempt fails and is retried, when a lost attempt is recovered, and on a manual retry or replay.
- **Upgrade note:** new workers need migration `1764720000000_unhandled_since.sql` first. Docker Compose already runs migrations before starting workers.
- **Verified:**
  - 3 new worker tests and 1 new server test; the reaper test and 2 existing grace-period tests were updated. pytest 69/69, vitest 94/94, tsc, ruff and mypy clean.
  - Real API, coordinator and workers, grace period shortened to 4 s. A job delayed by 5 s and first seen by the wrong worker: before `dead`, after `succeeded` once the right worker started. A type nobody handles still ends `dead`.
  - 10 dead jobs replayed with two wrong workers and one right one: before 8 succeeded and 2 died on first pickup; after 10 of 10 succeeded.
  - The migration was run down and up again on a database holding jobs.
- **Problems while fixing:**
  - *Two existing tests encoded the bug:* they made a job an hour old and expected `dead` on first pickup. They now age `unhandled_since` instead.
  - *A replayed job still ended `dead` in the real-process check.* The timestamps showed the fix working (handed back for 5 s instead of dying at once), but the check's 4 s grace period ran out while the two wrong workers kept winning the race. Repeated with 10 jobs and grace periods of 4 s and 15 s: 10 of 10 succeeded both times.
- **What remains (by design):** wrong workers can still win the race for a job several times in a row, so a grace period of only a few seconds can run out although a capable worker exists. This happened once in testing at 4 s; the default is 600 s.

## ISSUE-036 — a result or error Postgres can't store crashed the worker ✅ (real reliability bug)
- **Phase:** 8 (code review); dates from Phase 1
- **Symptom:** a handler returning `NaN`, or a result, error text or log line containing a null character, stopped the worker process. The job stayed `running` until the reaper recovered it, then did the same to the next worker. An HTTP target could trigger it with its response (`{"score": NaN}`).
- **Root cause:** `to_jsonable()` accepted everything Python can serialise, which is more than Postgres accepts. The outcome is written outside the handler's error handling, so a rejected value looked like a database failure.
- **Fix** (new module `worker/taskflow_worker/storable.py`, applied where the worker writes to Postgres):
  1. `NaN` and `Infinity` become `null`, as in JavaScript. Null characters and broken emoji halves become `�`.
  2. A result that can't be serialised at all is stored as `{"repr": "…"}`.
  3. If Postgres still rejects a result, the job stays `succeeded` and stores the reason. Failing it would do the work a second time.
- **Problems while fixing:**
  - *More crash paths than first reported:* writing the tests turned up integers over 4,300 digits, very deep nesting, and exceptions whose own `__str__` fails. All are covered now.
  - *The test run printed nothing at all:* the output contained null characters, so `grep` treated it as a binary file and hid it. pytest itself was fine; fixed with `grep -a`.
- **Verified:** 14 new tests, 13 failed before. Real worker: 4 of 4 cases crashed before, 0 of 4 after.

## ISSUE-037 — a timeout that fired inside `ctx.log()` crashed the worker ✅ (real reliability bug)
- **Phase:** 8 (code review); dates from Phase 2
- **Symptom:** a handler that logs a lot and then times out ended in `another command is already in progress`, and the worker exited instead of recording `timed_out`.
- **Root cause:** `SIGALRM` interrupted the database call that writes the log line. That left the worker's only connection in the middle of a query, so its next query failed.
- **Fix:** `hold_timeout()` in `timeouts.py`. A timeout that fires while a log line is being written waits until the line is saved, then stops the handler. Every other timeout is still immediate.
- **Problems while fixing:**
  - *The failure was random* (4 of 5 runs in the review), which makes a poor test. The test now makes the log write take 1.3 s with a 1 s timeout, so the timeout always lands inside it.
  - *Handlers may log from their own threads.* Holding the timeout there would have delivered it to the wrong thread, so only the main thread can hold it. This has its own test.
- **Verified:** 3 new tests. Real worker, 5 runs each: 5 crashes before, 0 after, with all 5 jobs recorded as timed out.
- **What remains:** while a log line is being written the time limit isn't enforced, so a hanging database also delays the timeout.

## ISSUE-038 — each cancelled or duplicate id cost a worker up to 200 ms ✅
- **Phase:** 8 (code review); introduced by the ISSUE-024 fix
- **Symptom:** 60 cancelled ids ahead of one real job delayed it by 11.6 s with one worker.
- **Root cause:** the loop knew only "useful work" or "not useful". Skipping an id was "not useful", so the worker backed off as if the queue were empty.
- **Fix:** three outcomes instead of two (`RAN`, `HANDED_BACK`, `SKIPPED`). A skipped id is gone for good, so the worker takes the next one at once. Handing a job back still slows the worker down, because that job comes back.
- **Problem while fixing:** this is the same line that fixed ISSUE-024, so a careless change would have brought that bug back. Its test now checks all three outcomes, and the mixed-worker check was repeated on the final code: 10 of 10 jobs reached the right worker.
- **Verified:** 1 new test (3.3 s before, limit 1.5 s). Real worker with 60 cancelled ids: **11.61 s before, 0.05 s after**.

## ISSUE-039 — the reconciler got stuck on a large backlog or a paused queue ✅ (real reliability bug)
- **Phase:** 8 (code review); dates from Phase 4
- **Symptom:** with 1,000 old jobs waiting in one queue, a lost job in another queue was never rescued, and every run added 1,000 duplicate ids to Redis.
- **Root cause:** every run took the 1,000 oldest waiting jobs overall, paused queues included. Those were the same jobs each time.
- **Fix:**
  1. Paused queues are skipped. Their jobs are picked up again after a resume.
  2. The limit of 1,000 applies per queue, so a backlog in one queue can't hide a lost job in another.
  3. A new column, `jobs.requeued_at`, records when a job was last re-added, so the next run continues with the following jobs.
- **Problem while fixing:** sorting by `run_at` alone and skipping recently re-added jobs looks right, but once those jobs become eligible again they go back to the front, and a long backlog never gets past them. Sorting by whichever is later, `run_at` or `requeued_at`, makes every job take its turn.
- **Cost:** about 0.35 s per run with 300,000 waiting jobs (before: about 5 ms). It runs every 5 minutes.
- **Verified:** 3 new tests. In the original scenario, the lost job was re-queued in the first run, and the list stayed at 1,000 ids over 3 runs (before: 1,000 → 2,000 → 3,000).
- **What remains (by design):** a job that waits longer than 10 minutes in a busy queue still gets a duplicate id, at most one every 10 minutes. Duplicates are skipped at claim time, and since ISSUE-038 they cost almost nothing.

## ISSUE-040 — the API answered 500 instead of 4xx for bad requests ✅
- **Phase:** 8 (code review); dates from Phase 1
- **Symptom:** a body over 1 MB, or `\u0000` in a payload, returned `500 internal_error`. The SDKs retry 5xx, so they resent a request that can never work.
- **Root cause:** the error handler knew only one of the errors that Express and its body parser can raise, and none of Postgres' "can't store this text" errors.
- **Fix:** `413 payload_too_large` for big bodies, `400 invalid_text` for null characters and broken emoji, and the correct 4xx for other client mistakes.
- **Problem while fixing:** the tests showed three more requests that returned 500: an unknown charset, a malformed URL (`/v1/jobs/%ff`), and a payload nested 100,000 levels deep. The last one overflowed the stack, so payloads are now limited to 200 levels. That check goes level by level, because a recursive one would overflow too.
- **Verified:** 7 new tests, all returned 500 before. Same result against the real API.

## ISSUE-041 — a disabled schedule accepted an invalid cron expression ✅
- **Phase:** 8 (code review); dates from Phase 3
- **Symptom:** `POST /v1/schedules` with `"cron_expr": "not a cron at all", "enabled": false` returned 201. The error appeared only when someone enabled it.
- **Root cause:** the expression was checked only as a side effect of calculating the next run, which disabled schedules skip.
- **Fix:** the expression and time zone are always checked when a schedule is created, and whenever either is changed.
- **Problem while fixing:** checking on *every* update would have locked users out of schedules already saved with a bad expression: they couldn't even rename them. The check runs only when the timing changes or the schedule is switched on. This has its own test.
- **Verified:** 2 new tests. Real API: 201 before, 400 after.

## ISSUE-042 — the relay's LISTEN connection was retried only once ✅
- **Phase:** 8 (code review); dates from Phase 1
- **Symptom:** after a database interruption longer than about 1 s, the LISTEN connection never came back. New jobs then waited for the 500 ms poll instead of a few ms, until the coordinator restarted.
- **Root cause:** one reconnect attempt after 1 s, with its error ignored.
- **Fix:** retry every second until it works, then immediately pick up what was inserted in the meantime. A failed attempt closes its connection, a connection that ends without an error is noticed too, and connecting gives up after 5 s instead of hanging.
- **Problem while fixing:** the test database can't be switched off, because the other tests use it. The test sends only the relay's connection through a small proxy that it can cut and restore.
- **Verified:** 1 new test, failed before. Real relay with the database refusing connections for 2.5 s: 0 listeners afterwards before the fix, 1 after.

## ISSUE-043 — stopping the API could fail requests in progress ✅
- **Phase:** 8 (code review); dates from Phase 1
- **Symptom:** `SIGTERM` under load returned `500` to some requests and cut others off without an answer.
- **Root cause:** shutdown closed the database pool without waiting for open requests.
- **Fix:** new `createDrain()` in `server/src/api/shutdown.ts`. The API stops accepting connections, finishes every open request, and only then closes the database. It waits at most 8 s, because Docker kills a container after 10 s.
- **Problems while fixing:**
  - *`server.close()` alone isn't enough:* a busy keep-alive connection stays open and keeps sending requests. Answers sent during shutdown now carry `Connection: close`.
  - *5 to 8 connections per stop were still reset.* To find out whether accepted jobs were affected, the answers clients received were compared with the jobs in the database: 28,320 of each over 8 stops. The resets were connections the API had never seen, which the SDKs retry.
- **Verified:** 2 new tests. Real API under load from 32 clients, 4 stops each: **34 × HTTP 500 before, 0 after**.

## ISSUE-044 — callbacks could reach private addresses hidden inside IPv6 ones ✅ (security)
- **Phase:** 8 (code review); dates from Phase 5
- **Symptom:** the coordinator's SSRF guard blocked `127.0.0.1` and `::ffff:127.0.0.1`, but allowed the same address written as `64:ff9b::7f00:1` (NAT64) or `2002:7f00:1::` (6to4).
- **Impact:** only on networks that route these forms, where a callback URL could have reached an internal service.
- **Root cause:** the block list had no entries for the IPv6 ranges that carry an IPv4 address.
- **Fix:** every blocked IPv4 range is now blocked in its NAT64 form too. 6to4, Teredo, local NAT64 and IPv4-compatible addresses are blocked entirely.
- **Problem while fixing:** blocking all of NAT64 would have been simpler, but on IPv6-only networks that is how *public* IPv4 addresses are reached, so callbacks there would have stopped working. Only the private ones are blocked, and a test covers both cases.
- **Verified:** the same 8 new addresses are tested in Node (6 failed before) and in Python, whose guard already blocked them, plus one public NAT64 address in Node.
- **What remains:** the Python guard for HTTP targets blocks *all* NAT64 addresses. That is safe, but HTTP targets may not work on IPv6-only networks.

## ISSUE-045 — React reported an error on the dashboard's Overview and Queues pages ✅
- **Phase:** 8 (found while putting the website in front of the dashboard); dates from Phase 5
- **Symptom:** the browser console showed React error 418, "the server rendered HTML didn't match the client". The pages looked right, because React throws that part away and builds it again.
- **Root cause:** React takes over the server's HTML in parts. The sidebar came first and loaded the numbers for its counters. When the answer arrived before the page itself had started, the page began with data, although the server had sent it without.
- **Fix:** data that the sidebar and a page share goes through `useSharedQuery()` in `dashboard/src/lib/api.ts`. Every part starts without data, as the server sent it, and shows the numbers right after.
- **Problem while fixing:** it appeared right after the dashboard had moved to `/dashboard`, so the move looked like the cause. The dashboard from `main` showed the same error. With an API that answers after 600 ms it was gone, which pointed to the timing.
- **Verified:** 21 visits to all 7 pages: 6 errors before, 0 after.

## ISSUE-046 — a link to the place you are already at did nothing ✅
- **Phase:** 8 (website; found while testing the launch page)
- **Symptom:** clicking "Payments" and later "Imports" in the footer went to the demo only the first time, and the logo on the front page didn't go to the top. Worse, the next page then opened in the middle or at its bottom.
- **Root cause:** Next.js 16.4.6 ignores a link whose address is already in the address bar. It still remembers the `#place`, and looks for it on the next page instead of going to the top.
- **Fix:** every link uses `site/src/components/ui/link.tsx`, which handles jumps within a page itself. Next.js only changes pages.
- **Problem while fixing:** the first version covered only links to exactly the same address. The menu of the docs uses plain links that Next.js doesn't notice, so the same error could come back from there.
- **Verified:** six kinds of clicks that did nothing before now work, as do the back and forward buttons. Of 18 page changes after such clicks, 6 opened at the wrong height before and 0 after.

## ISSUE-047 — the two big buttons at the top of the front page couldn't be clicked ✅
- **Phase:** 8 (website; found while walking from the demo back to "Start free")
- **Symptom:** a mouse click on "Start free" or "Talk to sales" at the top of the front page did nothing, at every screen size. The keyboard and the same buttons elsewhere worked.
- **Root cause:** the soft light behind the demo dashboard reaches up over the buttons. It is almost invisible, but it lies on top and caught the clicks.
- **Fix:** the light ignores the mouse (`pointer-events-none`).
- **Problem while fixing:** the click test had used the other "Start free" buttons and missed this. A new check looks at every link, button and field on all pages in five sizes, and asks what lies on top of it.
- **Verified:** about 1,700 places checked: these 2 buttons were covered before, none is now.

## ISSUE-048 — the API wrote the API key into its logs ✅
- **Phase:** 9 (found while testing the MCP server); in the code since the first version
- **Symptom:** every request line in the API's log contained `"x-api-key"` with the real key. Anyone who could read the logs could use the whole API.
- **Root cause:** the request logger writes all headers, and nothing told it which ones are secret.
- **Fix:** `server/src/lib/logger.ts` hides `X-API-Key`, `Authorization` and `Cookie`.
- **If you ran TaskFlow with a real key:** replace the key, because older logs still contain it.
- **Verified:** a unit test sends a request and looks for the key in everything that was logged. Found 22 times in one test run before, 0 after.

## ISSUE-049 — the end of a long job log was missing ✅
- **Phase:** 9 (found while reviewing the MCP server); in the code since Phase 1
- **Symptom:** the API and the dashboard showed the first 500 log lines of a job. If there were more, the last lines were missing, and those usually say why the job failed.
- **Root cause:** the query read the lines from the start and stopped after 500.
- **Fix:** it reads the newest 500 and shows them in order (`server/src/db/jobs.ts`).
- **Verified:** an integration test with 600 lines expects lines 101 to 600. It got 1 to 500 before.

## ISSUE-050 — a secret in an app's address ended up in errors and logs ✅
- **Phase:** 9 (found while reviewing the MCP server); dates from Phase 5a
- **Symptom:** an address such as `https://shop.example/hook?token=…` was written in full into the job's errors and log. Everyone who could open the dashboard, and every AI agent, could read the token. Each failed try also added up to 20 lines of our own worker's code to the log, which say nothing about the app.
- **Root cause:** the worker printed the address as it was, and treated an app's error answer like a crash of its own.
- **Fix:** `worker/taskflow_worker/http_dispatch.py` prints only protocol, host and path. When a job runs in an app, the log shows the app's answer. Python handlers keep their traceback, because there it points to the customer's code.
- **If your addresses contain a token:** replace it, because older errors and logs still show it.
- **Problem while fixing:** the first test also had a login in the address (`https://user:password@…`). Python's HTTP client can't open such addresses at all, so the test failed for a different reason. The login now has its own test.
- **Verified:** the new tests look for the token in the log and in the error. It was there before and is gone now.

## ISSUE-051 — schedules couldn't reach apps that get their jobs over HTTP ✅
- **Phase:** 9 (found while reviewing the MCP server); dates from Phase 5a
- **Symptom:** `createTaskFlow` sends the app's address with every job. A schedule for the same job had no place for the address, so its jobs reached nobody.
- **Root cause:** address, tries and time limit came with Phase 5a for single jobs, but schedules never got the address.
- **Fix:** a new column `target_url` with a migration, the field in the API, and `targetUrl` / `target_url` in both SDKs. The MCP tool `create_schedule` copies the address and the limits from the app's recent jobs.
- **Problem while fixing:** copying the limits from the last job was wrong too. Every replay gives a job one more try, so a job that must run only once would have got two. The tool now takes the lowest number of the last 20 jobs.
- **What remains:** the schedule form on the dashboard has no field for the address yet.
- **Verified:** integration tests, and once for real: Claude Code created a schedule, and the test shop ran the job at the next full minute with the app's own limits.

## ISSUE-052 — the MCP server only worked well with one agent ✅
- **Phase:** 9 (full review of the new MCP server)

| What was wrong | Now |
|---|---|
| Agents with the newest MCP version (2026-07-28) couldn't connect at all | The official follow-up package speaks the newest and the older versions |
| The key only worked as `X-API-Key`, but some agents can only send `Authorization: Bearer` | Both work |
| An answer could be 428,741 characters long. Claude Code shows at most 50,000 | Every text has a limit. The same test gives at most 25,732 |
| "Run the failed invoices again" could replay failures from months ago, and cancelled jobs by their id | A type needs the hours to look back, and only failed jobs run again |
| A filter that a tool didn't know was ignored, so it could match far more jobs than meant | It is refused, with the reason |
| No tool could answer "what failed, and why?", "is anything stuck?" or "what happened to order 1042?" | `get_overview`, and a search in `list_jobs` |
| Schedules could be created, but not seen or deleted | `list_schedules` and `delete_schedule` |

- **Problems while fixing:** all tests were green, and the real Claude Code still got four things wrong.
  - It couldn't find the "sales report" job, because the search left out the names of the jobs.
  - It reported four failed invoices as one order, because it only saw one example. It now sees up to five keys.
  - It asked for a yes that the user had already given. The instructions now say "asked for it or agreed to it".
  - It thought TaskFlow's clock was a day behind, because times are in UTC. The instructions now say so, and schedules show their own time zone.
- **Left out on purpose:** the official test also expects a check of the `Origin` header. That protects servers without a key from web pages. Here every request needs the key, so the check would only add a way to lock an agent out.
- **Verified:**
  - 21 integration tests with the official client, in the newest and the older version, and the official tests for connecting and listing tools.
  - Claude Code against a small test shop: it explained five failures, replayed nothing while it was only asked about them, then replayed exactly the four invoices it was told to. The shop created all four.
  - Codex sees all seven tools, and Gemini CLI connects. Neither was signed in, so they haven't answered a question yet.
  - With a million jobs, the overview takes 0.2 s and a search 1.6 s.

## Problems with the test setup while fixing ISSUE-034 to ISSUE-044
None of these were TaskFlow bugs, but each could have given a wrong result.

| Problem | How it was noticed | Solution |
|---|---|---|
| The temporary Postgres didn't start, because its old data folder was still there. The tests were **skipped**, which looks a lot like passing. | `25 skipped` in the output | The start script now always creates a fresh database and stops on any error |
| The in-memory Redis doesn't know the `QUIT` command, so 8 test files were reported as failed although every test in them passed | All tests green, files red | The test copies close the connection with `disconnect()`; the repository's tests are unchanged |
| Two Python test groups tried to create the same database at the same moment | 22 setup errors, gone on a second run | Each group has its own database, created beforehand |
| Null characters in test output made `grep` hide everything | An empty result where failures were expected | `grep -a` |
