# TaskFlow

A fault-tolerant background job system: a small, inspectable Sidekiq/Celery. Apps submit jobs over a REST API (Node.js/TypeScript), Python workers run them, Postgres is the source of truth, and Redis does fast queueing. The design goal is that **no job is ever lost**: not when a worker crashes, not when Redis is wiped, not when the coordinator dies.

> 🚧 Under active development. See [PROGRESS.md](PROGRESS.md) for phase status and [ISSUES.md](ISSUES.md) for the issues log.

## Quickstart
```bash
docker compose up -d --build --scale worker=2
open http://localhost:3100            # dashboard
open http://localhost:3300            # Grafana: "TaskFlow overview" (metrics)

# Optional: the example customer app that integrates TaskFlow
docker compose --profile example up -d --build --scale worker=2
open http://localhost:3200            # Monochrome Goods shop

curl -s -X POST localhost:8080/v1/jobs \
  -H 'X-API-Key: dev-secret-key' -H 'Content-Type: application/json' \
  -d '{"type":"send_email","payload":{"to":"ada@example.com"}}'

curl -s localhost:8080/v1/jobs/<id> -H 'X-API-Key: dev-secret-key'

python3 scripts/smoke.py --jobs 300   # end-to-end check
./scripts/e2e_scheduling.sh           # delays, pause, cron, leader failover
./scripts/e2e_hardening.sh            # idempotency, cancel, Redis FLUSHALL, worker death
```

## What it survives (each one tested end to end)
| Failure | What happens |
|---|---|
| `kill -9` a worker mid-job | Its heartbeat expires; the reaper requeues the job (attempt marked `lost`) |
| Worker crashes between taking a job id and claiming it | The reaper restores the id from the dead worker's processing list |
| `FLUSHALL` on Redis during load | The coordinator sees `tf:epoch` missing and rebuilds every queue from Postgres |
| Worker dies *after* Redis was wiped | The Postgres-side sweep finds `running` jobs on workers with stale heartbeats |
| Leader coordinator dies | A standby takes the Postgres advisory lock within ~2 s |
| Duplicate ids in Redis | Claims are a conditional `UPDATE`, so duplicates are skipped |
| Client retries a submit | The `Idempotency-Key` header returns the original job |

## How a job flows
1. `POST /v1/jobs` writes the job **and** an outbox row in one Postgres transaction.
2. The coordinator's outbox relay (woken by `LISTEN/NOTIFY`) pushes the id to Redis.
3. A worker atomically moves the id to its processing list (`lua/dequeue.lua`), then **claims** the job with a conditional `UPDATE` in Postgres, so duplicate ids are harmless.
4. The handler runs; the outcome is recorded in Postgres, fenced on the attempt number.

## Running tests
```bash
docker compose up -d postgres redis
cd server && npm ci && npx vitest run
cd worker && python3 -m venv .venv && .venv/bin/pip install -e '.[dev]' && .venv/bin/python -m pytest
```
