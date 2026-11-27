# TaskFlow — Issues Log

Every error or problem hit during the build is recorded here.
Status: 🔴 open · ✅ resolved

| ID | Phase | Title | Status |
|---|---|---|---|
| ISSUE-001 | 1 | `npm audit`: moderate ReDoS advisory in node-pg-migrate's `glob`/`minimatch` | ✅ resolved (accepted risk, re-check in Phase 7) |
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
| ISSUE-019 | 5d | **Bug:** a worker without the handler dead-lettered jobs other workers could run | ✅ resolved |
| ISSUE-020 | 5c | **UI bug (found by you):** "New job" and Live buttons flickered on hover | ✅ resolved |

---

## ISSUE-001 — npm audit: moderate advisory in migration tooling ✅
- **Phase:** 1
- **Symptom:** `npm audit` → `3 moderate severity vulnerabilities` — `minimatch 7.0.0 - 11.0.0 … denial of service via globparts amplification (GHSA-g3hv-75wg-m249)`, pulled in by `node-pg-migrate >=7.7.0-rc.0` via `glob`.
- **Root cause:** a transitive dependency of the migration CLI. The suggested `npm audit fix --force` would *downgrade* node-pg-migrate to 7.6.1 (a breaking change).
- **Decision / fix:** accepted risk. The vulnerable code only runs at migration time on file paths we control (`-m migrations`); it never sees user input, and the API and coordinator never call it. No downgrade.
- **Follow-up:** re-run `npm audit` in Phase 7 (CI) and upgrade when node-pg-migrate ships a patched `glob`.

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

## ISSUE-020 — header buttons flickered on hover ✅ (found by you)
- **Phase:** 5c review
- **Symptom:** on the Jobs page, the "New job" button and the Live pill flickered, especially while hovering over "New job".
- **Reproduced with measurements:** headless Chrome driven over the DevTools Protocol sampled the header every 100 ms for 10 s. The Live pill text alternated `Live · 2s` ↔ `Live · syncing`, its width jumped **86.7 px ↔ 113.2 px**, and the New job button's x-position jumped **1219.5 ↔ 1193 px** (4 moves in 10 s).
- **Root cause:** a layout shift. The header actions are right-aligned, so every 2 s refetch widened the Live pill by 26.5 px and pushed the buttons left, then back. A button under a resting cursor slid out from under it and back, toggling its hover state on and off.
- **Fix:** `LiveIndicator` has fixed text and size. Refresh activity is shown only by the dot (a tiny spinning ring inside a fixed 8×8 px box), with a tooltip "Refreshing…".
- **Verified:** same probe after the fix: **0 moves** on Jobs over 15 s, **0 moves under load** (500-job smoke test running), and 0 moves on Schedules and Dead letter. One x-position and one pill width (88.7 px) throughout.
