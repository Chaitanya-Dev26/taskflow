# TaskFlow

[![CI](https://github.com/Chaitanya-Dev26/taskflow/actions/workflows/ci.yml/badge.svg)](https://github.com/Chaitanya-Dev26/taskflow/actions/workflows/ci.yml)

**A fault-tolerant background job system.** Your app submits jobs over a REST API. TaskFlow
queues, schedules and runs them, retries failures, survives crashes, and shows everything on a
dashboard. Think of a small, inspectable Sidekiq or Celery that works with **any** stack.

- **API and coordinator:** Node.js / TypeScript (Express, Zod)
- **Workers:** Python, or **your own app over HTTP** (any language, including serverless)
- **Storage:** PostgreSQL is the source of truth; Redis does fast queueing
- **UI:** Next.js dashboard, plus Prometheus and a Grafana dashboard
- **SDKs:** TypeScript and Python, both with zero dependencies

The design goal is simple: **no job is ever lost.** Not when a worker is killed mid-job, not when
Redis is wiped, not when the coordinator dies. An automated chaos test suite checks this in CI.

## Contents
- [Highlights](#highlights)
- [Architecture](#architecture)
- [Quickstart](#quickstart)
- [Integrate TaskFlow into your project](#integrate-taskflow-into-your-project)
- [REST API](#rest-api)
- [Configuration](#configuration)
- [Failure handling](#failure-handling)
- [Observability](#observability)
- [Development and CI](#development-and-ci)
- [Project layout](#project-layout)

## Highlights

| | |
|---|---|
| **Crash-safe by design** | Postgres decides every job's state. A *transactional outbox* means a job is never accepted without being queued. Redis is disposable and rebuilt from Postgres if it is wiped. |
| **Chaos tested** | Workers killed with `kill -9`, Redis `FLUSHALL` + restart, the leader coordinator killed, the API restarted mid-submit, and all of these at once. Every scenario asserts *no job lost, no delayed job early, duplicates only after a lost attempt*. |
| **Low latency** | About 6 ms median from a job being saved to a worker starting it ([preliminary laptop benchmarks](docs/benchmarks.md)). |
| **Quick recovery** | A crashed worker's job is detected and requeued in about 10–20 s. |
| **Any stack** | Jobs run in Python workers *or* as signed HTTP calls into your own app (Java, Go, PHP, Rails, .NET, Lambda…). |
| **Complete feature set** | Retries with jittered exponential backoff, dead-letter queue and replay, timeouts, delays, weighted priorities, pause/resume, cron with time zones, idempotency keys, cancel, result callbacks, leader election. |

## Architecture

```mermaid
flowchart LR
    app["Your app<br/>(REST / SDK)"] -->|"POST /v1/jobs"| api["API<br/>Node.js"]
    api -->|"1 transaction:<br/>job + outbox row"| pg[("PostgreSQL<br/>source of truth")]
    pg -->|"LISTEN/NOTIFY"| coord["Coordinator ×2<br/>leader + standby"]
    coord -->|"outbox relay, delays,<br/>cron, reaper"| redis[("Redis<br/>fast queues")]
    redis -->|"Lua dequeue"| worker["Python workers ×N"]
    worker -->|"claim + result"| pg
    worker -.->|"HTTP target mode<br/>(signed POST)"| app
    coord -.->|"result callback<br/>(signed POST)"| app
    dash["Next.js dashboard"] --> api
```

**The one rule:** Postgres decides *what state* a job is in; Redis only decides *the order* and
*who gets notified*. A worker must *claim* a job in Postgres (a conditional `UPDATE`) before
running it. So a crash at any step loses nothing, and a duplicate id in Redis is harmless.

How one job flows:
1. `POST /v1/jobs` inserts the job **and** an outbox row in one Postgres transaction → `202 Accepted`.
2. The coordinator's outbox relay (woken by `LISTEN/NOTIFY`) pushes the id to a Redis list, or to the delayed set if it should run later.
3. A worker atomically moves the id into its own processing list ([`lua/dequeue.lua`](lua/dequeue.lua): weighted 6:3:1 across `high`/`default`/`low`, skipping paused queues).
4. The worker claims the job in Postgres. If the claim fails, the id was a duplicate and is dropped.
5. The handler runs with a timeout. The outcome is written to Postgres, fenced on the attempt number. Failures retry with full-jitter backoff, then go to the dead-letter queue.

Guarantee: **at-least-once** delivery. A worker that is alive but stalled past its heartbeat TTL
can be reaped and its job run again, so make handlers idempotent (use the job id or your own keys).

## Quickstart

Requirements: Docker with Compose v2.

```bash
git clone https://github.com/Chaitanya-Dev26/taskflow.git && cd taskflow
docker compose up -d --build --scale worker=2
```

| Service | URL |
|---|---|
| REST API | http://localhost:8080 (`X-API-Key: dev-secret-key`) |
| Dashboard | http://localhost:3100 |
| Grafana ("TaskFlow overview") | http://localhost:3300 |
| Prometheus | http://localhost:9090 |

Submit a job and check on it:

```bash
curl -s -X POST localhost:8080/v1/jobs \
  -H 'X-API-Key: dev-secret-key' -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: welcome-ada' \
  -d '{"type":"send_email","payload":{"to":"ada@example.com"}}'
# → 202 {"job":{"id":"d04eee77-…","state":"queued",…}}

curl -s localhost:8080/v1/jobs/<id> -H 'X-API-Key: dev-secret-key'
# → {"job":{"state":"succeeded","result":{"delivered_to":"ada@example.com",…},
#           "attempts_detail":[…],"logs":[…],…}}
```

The bundled demo worker handles `send_email`, `generate_report`, `flaky_task`, `slow_task` and
`noop`. To see a complete customer integration, start the example shop as well:

```bash
docker compose --profile example up -d --build --scale worker=2
open http://localhost:3200      # "Monochrome Goods": signup, checkout, nightly report
```

## Integrate TaskFlow into your project

TaskFlow runs **next to** your application as its own service, like a database. Your app talks
to it over the REST API, directly or through an SDK. The jobs themselves run in one of two ways,
and you can mix them.

```mermaid
flowchart LR
    subgraph yours["Your system"]
        app["Your app<br/>(any language)"]
        h["Your Python handlers<br/>(optional)"]
    end
    subgraph tf["TaskFlow"]
        api["API"]
        w["Workers"]
    end
    app -->|"1. submit jobs (REST / SDK)"| api
    w -->|"2a. Python worker mode:<br/>runs your @task functions"| h
    w -->|"2b. HTTP target mode:<br/>signed POST to your endpoint"| app
    api -.->|"3. results: poll, or signed callback"| app
```

| | **Python worker mode** | **HTTP target mode** |
|---|---|---|
| Your job code lives in | Python functions decorated with `@task` | An HTTP endpoint in your existing app |
| Languages | Python | Any |
| Good for | Heavy or long jobs, Python teams | Keeping all logic in your app, serverless, non-Python stacks |
| TaskFlow handles | Retries, timeouts, crash recovery, scheduling, dashboard | The same, plus HMAC-signed delivery with replay protection |

### Step 1: Run TaskFlow

[`docker-compose.yml`](docker-compose.yml) runs the whole stack. Before using it beyond your
laptop, set your own secrets in a `.env` file next to it:

```bash
TASKFLOW_API_KEY=<long random string>          # clients send it as X-API-Key (min 8 chars)
TASKFLOW_SIGNING_SECRET=<long random string>   # signs callbacks and ad-hoc target calls (min 16)
ALLOW_PRIVATE_TARGETS=false                    # compose defaults to true for local development
GRAFANA_ADMIN_PASSWORD=<password>
```

> **Production note.** The compose file is a development setup: Postgres and Redis use default or
> no credentials and publish host ports, and Grafana allows anonymous viewing. In production,
> secure all three, keep Postgres and Redis on a private network, and put the API behind HTTPS.

### Step 2: Submit jobs from your app

**Any language: plain HTTP.**

```bash
curl -X POST https://taskflow.internal/v1/jobs \
  -H "X-API-Key: $TASKFLOW_API_KEY" -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: invoice:order-1042' \
  -d '{"type":"make_invoice","payload":{"orderId":1042},"queue":"high","delay_ms":60000}'
```

Request fields: `type` (required), `payload`, `queue` (`high`/`default`/`low`), `delay_ms` *or*
`run_at` (ISO-8601), `max_attempts` (1–25), `timeout_s` (1–3600), `target_url`, `callback_url`.
A request may be up to 1 MB, and a payload up to 200 levels deep.

Send an **`Idempotency-Key`** header so retries never create duplicates:
- **`202`:** a new job was accepted.
- **`200`:** this request was already accepted under this key; the original job is returned (header `Idempotent-Replayed: true`).
- **`409`:** the key was already used for a *different* request.

**TypeScript / JavaScript: `@taskflow/client`** (Node ≥ 18, zero dependencies, TypeScript 5.0+ including 7).

```ts
import { TaskFlowClient } from "@taskflow/client";

const taskflow = new TaskFlowClient({
  baseUrl: process.env.TASKFLOW_URL!,
  apiKey: process.env.TASKFLOW_API_KEY!,
});

// Fire and forget, e.g. inside your signup route
await taskflow.enqueue("send_welcome_email", { userId: user.id }, {
  delay: "5m",
  idempotencyKey: `welcome:${user.id}`,
});

// Or wait for the result
const job = await taskflow.enqueue("generate_report", { month: "2026-11" }, { queue: "low" });
const done = await taskflow.waitFor(job.id, { timeoutMs: 60_000 });
console.log(done.state, done.result);
```

**Python: `taskflow-client`** (standard library only).

```python
import os
from taskflow_client import TaskFlow

taskflow = TaskFlow("https://taskflow.internal", api_key=os.environ["TASKFLOW_API_KEY"])
job = taskflow.enqueue(
    "send_welcome_email", {"userId": 42}, delay="5m", idempotency_key="welcome:42"
)
done = taskflow.wait_for(job["id"], timeout_s=600)  # includes the 5-minute delay
```

Both SDKs always send an idempotency key (a random one unless you pass yours) and retry network
errors and 5xx responses *with the same key*, so a timeout can't create a duplicate job.

**Installing the SDKs.** They aren't published to npm or PyPI yet; install them from this repository:

```bash
# TypeScript: build and pack, then install the tarball in your project
git clone https://github.com/Chaitanya-Dev26/taskflow.git
(cd taskflow/sdk/ts && npm ci && npm run build && npm pack)
cd your-app && npm install ../taskflow/sdk/ts/taskflow-client-0.1.0.tgz

# Python
pip install "git+https://github.com/Chaitanya-Dev26/taskflow.git#subdirectory=sdk/python"
```

### Step 3a: Run jobs in Python (worker mode)

Write plain functions. TaskFlow handles retries, timeouts, crash recovery and logging.

```python
# my_tasks.py   (`users` and `mailer` stand for your own code)
from taskflow_worker import JobContext, PermanentError, task


@task("send_welcome_email", max_attempts=5, timeout=30)
def send_welcome_email(ctx: JobContext, payload: dict) -> dict:
    user = users.get(payload["userId"])
    if user is None:
        raise PermanentError("unknown user")  # retrying can't help: dead-letter now
    ctx.log(f"sending welcome mail to {user.email}")  # shown in the dashboard
    mailer.send(user.email, template="welcome")  # any other exception: retry with backoff
    return {"sent_to": user.email}  # stored as the job's result
```

`ctx` carries `job_id`, `type`, `queue`, `attempt` and `max_attempts`. Use `ctx.job_id` to make
side effects idempotent.

Results are stored as JSON in Postgres, which has no `NaN` or `Infinity`: they become `null`. Null
characters become `�`.

Package your handlers on top of TaskFlow's worker image and run as many replicas as you need:

```dockerfile
# Dockerfile (build the base first: `docker compose build worker` → taskflow-worker:dev)
FROM taskflow-worker:dev
COPY my_tasks.py ./my_tasks.py
CMD ["taskflow-worker", "--tasks", "my_tasks"]
```

```bash
docker build -t my-worker .
docker run -d --network taskflow_default \
  -e DATABASE_URL=postgresql://taskflow:taskflow@postgres:5432/taskflow \
  -e REDIS_URL=redis://redis:6379 \
  -e WORKER_HTTP_TARGETS=false \
  my-worker
```

`WORKER_HTTP_TARGETS=false` keeps this worker to your Python handlers and leaves HTTP-target
jobs to TaskFlow's own workers.

Worker options:
- `--tasks module` (repeatable) names the modules that define your handlers.
- `--queues "high:6,default:3,low:1"` sets which queues the worker serves and their weights.
- `--no-http-targets` is the command-line form of `WORKER_HTTP_TARGETS=false`.

A worker that receives a job type it can't run hands it back for a capable worker. The job is
dead-lettered only if no capable worker picks it up within `UNKNOWN_TYPE_GRACE_S` (10 minutes by
default) of the first hand-back.

### Step 3b: Run jobs inside your own app (HTTP target mode)

Point a job type at an endpoint in your app. Registering returns a **per-target signing secret**,
shown only when the target is created or its secret is rotated:

```bash
curl -X PUT https://taskflow.internal/v1/targets/make_invoice \
  -H "X-API-Key: $TASKFLOW_API_KEY" -H 'Content-Type: application/json' \
  -d '{"url":"https://shop.example.com/api/jobs/invoice","timeout_s":30}'
# → 201 {"target":{"job_type":"make_invoice","url":"…","secret":"…",…}}
```

Or from TypeScript: `await taskflow.targets.register("make_invoice", url)`. Every `make_invoice`
job is now delivered to your endpoint as a signed `POST`:

```http
POST /api/jobs/invoice
Content-Type: application/json
X-TaskFlow-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.body">

{"job_id":"…","type":"make_invoice","queue":"default","attempt":1,"max_attempts":3,"payload":{"orderId":1042}}
```

Verify the signature against the **raw** body, do the work, and reply:

```ts
// Next.js route handler: app/api/jobs/invoice/route.ts
import { verifySignature } from "@taskflow/client";

export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifySignature(process.env.TASKFLOW_TARGET_SECRET!, raw, req.headers.get("x-taskflow-signature"))) {
    return new Response("bad signature", { status: 401 });
  }
  const { job_id, payload } = JSON.parse(raw);
  const invoice = await createInvoiceOnce(job_id, payload.orderId);   // your code, idempotent on job_id
  return Response.json({ invoiceId: invoice.id });                     // becomes the job's result
}
```

| Your response | What TaskFlow does |
|---|---|
| `2xx` | Success; the JSON body (or text) is stored as the job's result |
| `429`, `5xx`, timeout, connection error | Retry with backoff, then dead-letter |
| Any other `4xx` | Permanent failure: dead-letter immediately, no retry |

The Python SDK has the same helper: `verify_signature(secret, raw_body, header)`. Signatures
older than 5 minutes are rejected, which limits replayed requests. Instead of registering a
target you can pass `target_url` on a single job; that call is signed with
`TASKFLOW_SIGNING_SECRET`. Targets on private networks are blocked unless
`ALLOW_PRIVATE_TARGETS=true` (SSRF protection).

### Step 4: Get results

- **Poll:** `GET /v1/jobs/:id`, or `waitFor()` / `wait_for()` in the SDKs. The response includes the state, result, every attempt and the job's logs.
- **Callback:** pass `callback_url` when submitting. When the job finishes, TaskFlow POSTs `{"event":"job.succeeded","job":{…}}` (or `job.dead`, `job.cancelled`), signed with `TASKFLOW_SIGNING_SECRET`. Delivery is tried up to 10 times.

### Cron schedules

```ts
await taskflow.schedules.create({
  name: "nightly-sales-report",
  cron: "0 2 * * *",
  timezone: "Asia/Kolkata",
  type: "sales_report",
});
```

Each fire gets a unique key (`sched:<id>:<fire time>`), so a schedule can't create two jobs for
the same fire time. Creating a schedule whose name already exists returns `409`. Preview upcoming
run times with `GET /v1/schedules/preview?cron=0%202%20*%20*%20*&tz=Asia/Kolkata`.

### A complete working example

[`examples/shop`](examples/shop) is a separate Next.js app that integrates TaskFlow as
described above:
- **signup** → `send_welcome_email` runs on the shop's own Python worker ([`shop_tasks.py`](examples/shop/worker/shop_tasks.py))
- **checkout** → `make_invoice` is delivered by HTTP target mode to the shop's own route, with a signed result callback
- **startup** → registers a nightly cron job

[`scripts/e2e_shop.sh`](scripts/e2e_shop.sh) tests it end to end.

## REST API

All routes below are under `/v1` and require `X-API-Key`. Errors are JSON:
`{"error":{"code":"…","message":"…"}}`.

| Method and path | Purpose |
|---|---|
| `POST /jobs` | Submit a job (`Idempotency-Key` header supported) |
| `GET /jobs?state=&type=&queue=&limit=&cursor=` | List jobs (cursor pagination) |
| `GET /jobs/:id` | Job with attempts and logs |
| `POST /jobs/:id/retry` | Retry a `dead` or `cancelled` job (`extra_attempts`) |
| `POST /jobs/:id/cancel` | Cancel a job that hasn't started |
| `GET /dead-letter` · `POST /dead-letter/replay` | Inspect or bulk-replay dead jobs (filter by `type`, `queue`) |
| `GET /queues` · `POST /queues/:name/pause` · `POST /queues/:name/resume` | Queue depth and pausing |
| `GET /workers` | Workers and heartbeats |
| `GET /schedules` · `POST /schedules` | List and create cron schedules |
| `GET` · `PATCH` · `DELETE /schedules/:id` | Manage one schedule |
| `POST /schedules/:id/trigger` · `GET /schedules/preview` | Run now · preview next runs |
| `GET /targets` · `PUT /targets/:job_type` · `DELETE /targets/:job_type` | HTTP targets |
| `POST /targets/:job_type/rotate-secret` | Issue a new signing secret |
| `GET /stats?window_min=60` | Throughput and latency percentiles |

Outside `/v1`, no key needed: `GET /healthz`, `GET /readyz`, `GET /metrics` (Prometheus).

## Configuration

Set through environment variables.

| Variable | Default | Used by | Purpose |
|---|---|---|---|
| `TASKFLOW_API_KEY` | `dev-secret-key` | API | Key clients send as `X-API-Key` |
| `TASKFLOW_SIGNING_SECRET` | `dev-signing-secret-change-me` | coordinator, workers | Signs callbacks and ad-hoc target calls |
| `ALLOW_PRIVATE_TARGETS` | `false` (`true` in compose) | coordinator, workers | Allow targets and callbacks on private IPs |
| `DATABASE_URL`, `REDIS_URL` | local compose ports | all | Connections |
| `REAPER_INTERVAL_MS` | `5000` | coordinator | How often dead workers are looked for |
| `ALIVE_TTL_S`, `HEARTBEAT_INTERVAL_S` | `15`, `5` | workers | Heartbeat expiry and frequency (faster detection vs. reaping slow workers) |
| `RETRY_BASE_MS`, `RETRY_CAP_MS` | `1000`, `300000` | workers | Backoff curve |
| `WORKER_QUEUES` | `high:6,default:3,low:1` | workers | Queues served and their weights |
| `WORKER_HTTP_TARGETS` | `true` | workers | Whether this worker delivers HTTP-target jobs |
| `UNKNOWN_TYPE_GRACE_S` | `600` | workers | How long a job waits for a capable worker after it is first handed back |
| `CALLBACK_MAX_ATTEMPTS` | `10` | coordinator | Callback delivery attempts |

The default for jobs without their own `max_attempts` (and no `@task` setting) is 3.

## Failure handling

| Failure | What happens | Checked by |
|---|---|---|
| `kill -9` a worker mid-job | Its heartbeat expires; the reaper marks the attempt `lost` and requeues the job | chaos suite |
| Worker dies between taking an id and claiming it | The reaper restores the id from the dead worker's processing list | integration tests |
| Redis `FLUSHALL` under load | The coordinator notices the missing `tf:epoch` key and rebuilds every queue from Postgres | chaos suite |
| A worker dies *after* Redis was wiped | A Postgres-side sweep finds `running` jobs on workers with stale heartbeats | integration + e2e |
| Leader coordinator dies | The standby takes over the Postgres advisory lock | chaos suite |
| API restarted while clients submit | Retries reuse the idempotency key: no lost and no duplicate jobs | chaos suite |
| A worker freezes (laptop sleep, VM pause) and resumes | The job it was running is recovered; the worker is accepted as alive again | worker tests |
| API stopped while requests are in progress | It finishes them before it exits (up to 8 s) | unit tests |
| Database unreachable for a while | The coordinator keeps reconnecting, then picks up what it missed | integration tests |
| A handler returns or logs something Postgres can't store | The value is cleaned up; the worker keeps running | worker tests |
| Duplicate ids in Redis | Claims are conditional `UPDATE`s, so duplicates are skipped | worker tests |
| A job type no running worker can handle | Handed back; dead-lettered with a clear error after the grace period | worker tests |
| Redis append-only file damaged by an unclean shutdown | Redis repairs it on start and the queues are rebuilt from Postgres | verified by hand ([ISSUE-028](ISSUES.md)), no automated test |

## Observability

- **Dashboard** (http://localhost:3100): overview charts, a jobs table with an attempt timeline, logs, payload and result, plus queues, workers, schedules, targets and the dead-letter queue with bulk replay.
- **Grafana** (http://localhost:3300): the provisioned "TaskFlow overview" dashboard (throughput, failure rate, queue-wait percentiles, backlog, outbox lag, recoveries).
- **Metrics:** `/metrics` on the API, the coordinators (`:9464`) and every worker (`:9100`), discovered by Prometheus.
- **Tracing:** an incoming `X-Request-Id` is stored on the job and appears in the API and worker log lines for it (structured JSON logs).

## Development and CI

Needs Node 22, Python 3.11+ and Docker.

```bash
docker compose up -d postgres redis

# API + coordinator
(cd server && npm ci && npm run typecheck && npm test)

# Worker (its tests use the server's migration tool, so run `npm ci` in server/ first)
python3 -m venv worker/.venv && source worker/.venv/bin/activate
pip install -e './worker[dev]' -e './sdk/python'
(cd worker && python -m pytest)

# TypeScript SDK, including compatibility with TypeScript 5.0 → 7
(cd sdk/ts && npm ci && npm test && npm run test:compat)

# Against the full stack (same virtualenv)
docker compose up -d --build --scale worker=2
python scripts/smoke.py --jobs 300
CHAOS_JOBS=300 python -m pytest chaos
python bench/run.py --quick --out-dir /tmp/tf-bench    # benchmark smoke test
```

[CI](.github/workflows/ci.yml) runs on pushes to `main` and on pull requests: server, Python
(Ruff, strict mypy, tests), TypeScript SDK, dashboard, example shop, and an end-to-end job that
boots the Docker stack and runs the smoke test and chaos suite.

## Project layout

```
server/        API + coordinator (TypeScript): src/api, src/coordinator, src/db, migrations/
worker/        Python worker runtime: taskflow_worker/
lua/           Redis scripts shared by Node and Python
dashboard/     Next.js dashboard
sdk/ts/        @taskflow/client
sdk/python/    taskflow-client
examples/shop/ Example customer app (Next.js + its own worker)
chaos/         Chaos test suite
bench/         Benchmarks
deploy/        Redis start script, Prometheus and Grafana provisioning
docs/          Design, decision records, benchmarks
```

## Further reading
- [Design](docs/design.md): data model, job lifecycle, guarantees, failure handling, security, known limitations
- [Architecture decision records](docs/adr/): why Postgres is the source of truth, why an outbox, lists vs. Streams, weighted priority, leader election, and more
- [Benchmarks](docs/benchmarks.md) (preliminary)
- Build history and every bug found along the way: [PROGRESS.md](PROGRESS.md) · [ISSUES.md](ISSUES.md)
