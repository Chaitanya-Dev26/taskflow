# TaskFlow reference

The REST API, the configuration variables and the monitoring endpoints. To connect an app step by
step, start with the [integration guide](integration.md).

## REST API

All routes below are under `/v1` and require the API key, as `X-API-Key: <key>` or as
`Authorization: Bearer <key>`. Errors are JSON: `{"error":{"code":"…","message":"…"}}`.

| Method and path | Purpose |
|---|---|
| `POST /jobs` | Submit a job (`Idempotency-Key` header supported) |
| `GET /jobs?state=&type=&queue=&limit=&cursor=` | List jobs (cursor pagination) |
| `GET /jobs/:id` | Job with attempts and the newest 500 log lines |
| `POST /jobs/:id/retry` | Retry a `dead` or `cancelled` job (`extra_attempts`) |
| `POST /jobs/:id/cancel` | Cancel a job that hasn't started |
| `GET /dead-letter` · `POST /dead-letter/replay` | Inspect or bulk-replay dead jobs (filter by `type`, `queue`) |
| `GET /queues` · `POST /queues/:name/pause` · `POST /queues/:name/resume` | Queue depth and pausing |
| `GET /workers` | Workers and heartbeats |
| `GET /schedules` · `POST /schedules` | List and create cron schedules (`target_url` for jobs that run in your app) |
| `GET` · `PATCH` · `DELETE /schedules/:id` | Manage one schedule |
| `POST /schedules/:id/trigger` · `GET /schedules/preview` | Run now · preview next runs |
| `GET /targets` · `PUT /targets/:job_type` · `DELETE /targets/:job_type` | HTTP targets |
| `POST /targets/:job_type/rotate-secret` | Issue a new signing secret |
| `GET /stats?window_min=60` | Throughput and latency percentiles |

`POST /mcp` serves AI agents over MCP and needs the same key. See [Connect an AI agent](integration.md#connect-an-ai-agent).

Outside `/v1`, no key needed: `GET /healthz`, `GET /readyz`, `GET /metrics` (Prometheus).

## Configuration

Set through environment variables.

| Variable | Default | Used by | Purpose |
|---|---|---|---|
| `TASKFLOW_API_KEY` | `dev-secret-key` | API | The key that apps and AI agents send |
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
| `MCP_READ_ONLY` | `false` | API | AI agents connected to `/mcp` can look at jobs but change nothing |
| `DASHBOARD_READ_ONLY` | `false` | dashboard | Show everything but block every change made from the dashboard |

The default for jobs without their own `max_attempts` (and no `@task` setting) is 3.

## Observability

- **Dashboard** (http://localhost:3100/dashboard): overview charts, a jobs table with an attempt timeline, logs, payload and result, plus queues, workers, schedules, targets and the dead-letter queue with bulk replay.
- **Grafana** (http://localhost:3300): the provisioned "TaskFlow overview" dashboard (throughput, failure rate, queue-wait percentiles, backlog, outbox lag, recoveries).
- **Metrics:** `/metrics` on the API, the coordinators (`:9464`) and every worker (`:9100`), discovered by Prometheus.
- **Tracing:** an incoming `X-Request-Id` is stored on the job and appears in the API and worker log lines for it (structured JSON logs).
