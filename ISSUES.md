# TaskFlow — Issues Log

Every error or problem hit during the build is recorded here.
Status: 🔴 open · ✅ resolved

| ID | Phase | Title | Status |
|---|---|---|---|
| ISSUE-001 | 1 | `npm audit`: moderate ReDoS advisory in node-pg-migrate's `glob`/`minimatch` | ✅ resolved (accepted risk, re-check in Phase 7) |
| ISSUE-002 | 1 | Scaffolding script failed to write `server/src/api/routes/jobs.ts` | ✅ resolved |
| ISSUE-003 | 1 | Worker lint/type findings (import order, line length, redundant cast) | ✅ resolved |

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
