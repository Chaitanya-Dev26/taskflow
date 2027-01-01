# TaskFlow

**A background job queue that doesn't lose your jobs, for apps in any language.**

[![CI](https://github.com/Chaitanya-Dev26/taskflow/actions/workflows/ci.yml/badge.svg)](https://github.com/Chaitanya-Dev26/taskflow/actions/workflows/ci.yml)
![Node.js 22](https://img.shields.io/badge/Node.js-22-222?logo=nodedotjs&logoColor=white)
![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-222?logo=python&logoColor=white)
![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-222?logo=postgresql&logoColor=white)
![Redis 7](https://img.shields.io/badge/Redis-7-222?logo=redis&logoColor=white)

Your app hands TaskFlow a job, such as "send this email" or "build this report", and gets an answer
right away. TaskFlow runs the job in the background, retries it if it fails, recovers it if a server
crashes, and shows you what happened on a live dashboard.

[Quickstart](#quickstart) · [How it works](#how-it-works) · [Integration guide](docs/integration.md) · [API reference](docs/reference.md) · [Design](docs/design.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dashboard-overview-dark.png">
  <img alt="TaskFlow dashboard: completed jobs, failure rate, run times, queues and dead letters" src="docs/images/dashboard-overview-light.png">
</picture>
<p align="center"><sub>The TaskFlow dashboard, shown with demo data.</sub></p>

## Why TaskFlow?

Some work doesn't belong inside a web request: sending a welcome email, creating an invoice, syncing
stock, building the nightly report. If you do it inline, the user waits. If the server restarts
halfway through, the work is gone and nobody notices.

TaskFlow takes that work over. It is a separate service that runs next to your app, like a database:

- **Your app stays fast.** Submitting a job is one HTTP call.
- **Accepted jobs aren't lost.** Every job is saved in PostgreSQL before your app gets a "yes".
- **Failures are handled.** Jobs are retried with growing delays. Those that keep failing are set aside for you to inspect and replay.
- **You can see everything.** Each job has its full history: every attempt, error, log line and result.

**What it is similar to:** Sidekiq, Celery or BullMQ, but not tied to one language. It is not an
event stream like Kafka, where many consumers read and replay a shared log. In TaskFlow, each job is
a task to be done, and is finished once a worker has completed it.

## Features

| | |
|---|---|
| **Works with any stack** | Submit jobs over REST or with the TypeScript and Python SDKs. Run them in Python workers, or have TaskFlow call an endpoint in your own app. |
| **Crash recovery** | Jobs survive killed workers, a wiped Redis, a dead coordinator and API restarts. |
| **Retries and dead letters** | Exponential backoff with jitter, a timeout per job, and a dead-letter queue with bulk replay. |
| **Scheduling** | Delayed jobs, jobs at a fixed time, and cron schedules with time zones. |
| **Priorities** | `high`, `default` and `low` queues, weighted so that none of them starves. Any queue can be paused. |
| **No duplicate submissions** | Idempotency keys make it safe to send the same request twice. |
| **Signed HTTP delivery** | Calls into your app carry an HMAC signature with replay protection. Private network addresses can be blocked. |
| **AI agents** | An MCP server, so Claude and other agents can find out why a job failed and run it again. |
| **Monitoring** | A live dashboard, Prometheus metrics, a ready-made Grafana dashboard and structured JSON logs. |

## Quickstart

You need Docker with Compose v2.

```bash
git clone https://github.com/Chaitanya-Dev26/taskflow.git && cd taskflow
docker compose up -d --build --scale worker=2
```

Submit a job. The bundled demo worker handles `send_email`, `generate_report`, `flaky_task`,
`slow_task` and `noop`:

```bash
curl -s -X POST localhost:8080/v1/jobs \
  -H 'X-API-Key: dev-secret-key' -H 'Content-Type: application/json' \
  -d '{"type":"send_email","payload":{"to":"ada@example.com"}}'
# → 202 {"job":{"id":"d04eee77-…","state":"queued",…}}
```

Then watch it on the dashboard at **http://localhost:3100/dashboard**, or ask the API:

```bash
curl -s localhost:8080/v1/jobs/<id> -H 'X-API-Key: dev-secret-key'
# → {"job":{"state":"succeeded","result":{"delivered_to":"ada@example.com",…},…}}
```

| Service | URL |
|---|---|
| Website | http://localhost:3100 |
| Dashboard | http://localhost:3100/dashboard |
| REST API | http://localhost:8080 (key: `dev-secret-key`) |
| Grafana | http://localhost:3300 |
| Prometheus | http://localhost:9090 |

`docker compose down` stops everything and keeps your data.

**Want to see a complete app?** [`examples/shop`](examples/shop) is a small online shop that uses
TaskFlow for its welcome emails, invoices and nightly report:

```bash
docker compose --profile example up -d --build --scale worker=2    # shop: http://localhost:3200
```

## Using it in your app

**1. Submit a job**, here with the TypeScript SDK. Python and plain HTTP work the same way.

```ts
import { TaskFlowClient } from "@taskflow/client";

const taskflow = new TaskFlowClient({
  baseUrl: process.env.TASKFLOW_URL!,
  apiKey: process.env.TASKFLOW_API_KEY!,
});

await taskflow.enqueue("send_welcome_email", { userId: user.id }, {
  delay: "5m",
  idempotencyKey: `welcome:${user.id}`,
});
```

**2. Write the code that runs it.** In a Python worker, that is a normal function:

```python
from taskflow_worker import JobContext, PermanentError, task


@task("send_welcome_email", max_attempts=5, timeout=30)
def send_welcome_email(ctx: JobContext, payload: dict) -> dict:
    user = users.get(payload["userId"])
    if user is None:
        raise PermanentError("unknown user")  # don't retry
    ctx.log(f"sending welcome mail to {user.email}")  # shown on the dashboard
    mailer.send(user.email, template="welcome")  # any other error: retried
    return {"sent_to": user.email}  # saved as the job's result
```

**Not using Python?** Register a URL for the job type instead. TaskFlow sends each job to your app as
a signed `POST`, and your response becomes the result. This works with any language or framework.

The [integration guide](docs/integration.md) covers both ways step by step, including installing the
SDKs, checking signatures, result callbacks and cron schedules.

## How it works

```mermaid
flowchart TB
    app["Your app"] -->|"1. submit a job"| api["API"]
    api --> pg[("PostgreSQL<br/>every job's state")]
    api <--> dash["Dashboard"]
    pg --> coord["Coordinator<br/>+ standby"]
    coord -->|"2. queue it"| redis[("Redis<br/>waiting lines")]
    redis -->|"3. next job"| worker["Workers"]
    worker -->|"3. claim, 4. save result"| pg
    worker -.->|"4. or call your app"| app
```

**The one rule: PostgreSQL decides, Redis only speeds things up.** Every job's state lives in
PostgreSQL. Redis holds just the waiting lines, and can be rebuilt from PostgreSQL at any time.

1. **Submit.** The API saves the job and a "to be queued" note (an *outbox* row) in one database transaction, then answers `202 Accepted`.
2. **Queue.** The coordinator sees the note and puts the job's id in Redis, now or when the job is due.
3. **Claim.** A worker takes the id and claims the job in PostgreSQL. Only one worker can succeed, so a duplicate id does no harm.
4. **Run.** The worker runs your code with a timeout, and saves the result or plans a retry.
5. **Recover.** Workers send a heartbeat. If one goes silent, the coordinator gives its job to another worker.

Two coordinators run at once: one works, and the other takes over if it dies.

The API and coordinator are written in TypeScript (Express, Zod), the workers in Python, and the
dashboard in Next.js. The [design document](docs/design.md) has the full picture, and the
[decision records](docs/adr/README.md) explain why it is built this way.

## Reliability

Reliability is tested, not assumed. On every CI run, a [chaos test suite](chaos/test_chaos.py) breaks
the running system on purpose and then checks that no job was lost, that no delayed job ran early, and
that a job ran twice only if an attempt was lost.

| What goes wrong | What TaskFlow does | Tested by |
|---|---|---|
| A worker is killed in the middle of a job | Notices the missing heartbeat and runs the job again, typically within 10–20 s | chaos suite |
| Redis is wiped and restarted | Rebuilds every queue from PostgreSQL | chaos suite |
| The leading coordinator dies | The standby takes over | chaos suite |
| The API restarts while apps submit jobs | Clients retry with the same idempotency key: nothing lost, nothing doubled | chaos suite |
| All of the above at once | Every job still finishes | chaos suite |
| A worker freezes, then wakes up | Recovers its job and accepts the worker again | worker tests |
| The database is unreachable for a while | Reconnects, then picks up what it missed | integration tests |

Delivery is **at-least-once**: in rare cases, such as a worker that stalls and comes back, a job can run
twice. Write your job code so that a second run is harmless, for example by using the job's id as a key.
All failure cases are listed in the [design document](docs/design.md#7-failure-handling).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dashboard-job-dark.png">
  <img alt="A job's page on the dashboard: two failed attempts, then a successful one, with logs, payload and result" src="docs/images/dashboard-job-light.png">
</picture>
<p align="center"><sub>A job that failed twice and then succeeded (demo data).</sub></p>

## Performance

First measurements, with the whole stack sharing one 8 GB laptop:

- **Start delay:** about 6 ms (median) from a job being saved to a worker starting it.
- **Throughput with 8 workers:** about 450 jobs/s for jobs that wait 10 ms, and about 2,100 jobs/s for empty ones.
- **Crash recovery:** about 12 s (median of 3 trials) to detect a killed worker and queue its job again.

These numbers are preliminary. [Benchmarks](docs/benchmarks.md) explains how they were measured and
where the method falls short.

## Documentation

| Document | What's inside |
|---|---|
| [Integration guide](docs/integration.md) | Connect your app step by step: submitting, Python workers, HTTP targets, results, cron |
| [Reference](docs/reference.md) | REST API, configuration variables, monitoring endpoints |
| [Design](docs/design.md) | Data model, job lifecycle, guarantees, failure handling, security, known limitations |
| [Decision records](docs/adr/README.md) | Why PostgreSQL is the source of truth, why an outbox, why not Redis Streams, and more |
| [Benchmarks](docs/benchmarks.md) | Measurements and method |
| [Example shop](examples/shop) | A complete Next.js app that uses TaskFlow |
| [PROGRESS.md](PROGRESS.md) · [ISSUES.md](ISSUES.md) | How it was built, and every problem found on the way with its cause and fix |

## Development

You need Node 22, Python 3.11+ and Docker.

```bash
docker compose up -d postgres redis

# API and coordinator
(cd server && npm ci && npm run typecheck && npm test)

# Worker (its tests use the server's migration tool, so run `npm ci` in server/ first)
python3 -m venv worker/.venv && source worker/.venv/bin/activate
pip install -e './worker[dev]' -e './sdk/python'
(cd worker && python -m pytest)

# TypeScript SDK, including compatibility with TypeScript 5.0 to 7
(cd sdk/ts && npm ci && npm test && npm run test:compat)

# Against the full stack (same virtualenv)
docker compose up -d --build --scale worker=2
python scripts/smoke.py --jobs 300
CHAOS_JOBS=300 python -m pytest chaos
python bench/run.py --quick --out-dir /tmp/tf-bench    # benchmark smoke test
```

[CI](.github/workflows/ci.yml) runs on pushes to `main` and on pull requests. It checks the server, the
worker, both SDKs, the dashboard, the website and the example shop, then starts the full Docker stack for
the smoke test and the chaos suite.

```
server/        API and coordinator (TypeScript), database migrations
worker/        Python worker
lua/           Redis scripts shared by the coordinator and the workers
dashboard/     Next.js dashboard
site/          Website, the front page of TaskFlow
sdk/           TypeScript and Python SDKs
examples/shop/ Example app
chaos/         Chaos test suite
bench/         Benchmarks
deploy/        Redis, Prometheus and Grafana setup
docs/          Guides, design and decision records
```

## Project status

TaskFlow is feature-complete for its first version and tested end to end, but it has not been run in
production yet. Before you use it for real, know that:

- **The Docker Compose file is a development setup.** It uses default passwords and opens the database ports. See the [production note](docs/integration.md#step-1-run-taskflow).
- **The dashboard has no login.** Keep it on a private network, or set `DASHBOARD_READ_ONLY=true` to block changes.
- **There is one shared API key**, without separate keys or limits per client.
- **The SDKs aren't on npm or PyPI yet.** [Install them from this repository](docs/integration.md#step-2-submit-jobs-from-your-app).
- **Each worker process runs one job at a time.** Add workers to run more in parallel.

The full list is under [known limitations](docs/design.md#10-known-limitations).

## License

No license has been chosen yet, so the usual copyright rules apply.
