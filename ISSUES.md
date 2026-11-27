# TaskFlow — Issues Log

Every error or problem hit during the build is recorded here.
Status: 🔴 open · ✅ resolved

| ID | Phase | Title | Status |
|---|---|---|---|
| ISSUE-001 | 1 | `npm audit`: moderate ReDoS advisory in node-pg-migrate's `glob`/`minimatch` | ✅ resolved (accepted risk, re-check in Phase 7) |
| ISSUE-002 | 1 | Scaffolding script failed to write `server/src/api/routes/jobs.ts` | ✅ resolved |
| ISSUE-003 | 1 | Worker lint/type findings (import order, line length, redundant cast) | ✅ resolved |
| ISSUE-004 | 2 | Lint `SIM105` on a test that deliberately mimics a sloppy handler | ✅ resolved |
| ISSUE-005 | 2 | `workers` table keeps rows for stopped/dead workers forever | 🔴 open (fix planned in Phase 4) |
| ISSUE-006 | 3 | Docker engine shut down mid-phase (`Docker Desktop is unable to start`) | ✅ resolved |
| ISSUE-007 | 3 | First failover test passed without actually testing the standby | ✅ resolved |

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

## ISSUE-005 — `workers` table grows without bound 🔴
- **Phase:** found in Phase 2 (end-to-end shutdown test)
- **Symptom:** after restarts, `GET /v1/workers` lists many `stopped`/`dead` rows. Every process start creates a new worker id (`hostname-pid-random`).
- **Root cause:** nothing ever removes old worker rows.
- **Planned fix (Phase 4):** the coordinator prunes `stopped`/`dead` workers whose last heartbeat is older than a retention window (default 24 h). Job history keeps the `worker_id` string, so no data is lost.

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
