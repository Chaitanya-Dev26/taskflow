# TaskFlow design

This document describes how TaskFlow works, what it guarantees, which failures it handles, and
where its limits are. The reasoning behind the main choices is in the
[architecture decision records](adr/).

## 1. Goals and non-goals

**Goals**
- Never lose an accepted job: not on a worker crash, a Redis wipe, a coordinator crash or an API restart.
- Let applications in any language submit jobs (REST) and run them in Python workers or in their own app over HTTP.
- Make every job's history inspectable: each attempt, its outcome, its logs and its result.
- Prove the reliability claims with automated chaos tests rather than argue them.

**Non-goals**
- Exactly-once execution (delivery is at-least-once; see §6).
- Workflows or job dependencies (DAGs), multi-tenant accounts, a Redis cluster, Kubernetes manifests.
- Maximum raw throughput: every job is durably recorded in Postgres (see §9).

## 2. Components

```mermaid
flowchart TB
    app["Your app<br/>(REST / SDK)"] -->|"POST /v1/jobs"| api["API<br/>Node.js"]
    api -->|"1 transaction:<br/>job + outbox row"| pg[("PostgreSQL<br/>source of truth")]
    api <--> dash["Dashboard<br/>Next.js"]
    pg -->|"LISTEN/NOTIFY"| coord["Coordinator ×2<br/>leader + standby"]
    coord -->|"outbox relay, delays,<br/>cron, reaper"| redis[("Redis<br/>fast queues")]
    redis -->|"Lua dequeue"| worker["Workers ×N<br/>Python"]
    worker -->|"claim + result"| pg
    worker -.->|"HTTP target mode<br/>(signed POST)"| app
    coord -.->|"result callback<br/>(signed POST)"| app
```

| Component | Language | Role |
|---|---|---|
| **API** | Node.js / TypeScript | REST endpoints under `/v1`; validates input (Zod); writes jobs + outbox rows; serves `/metrics`, `/healthz`, `/readyz`. Stateless: run as many as needed. |
| **Coordinator** (×2) | Node.js / TypeScript | Background loops (relay, promoter, reaper, sweeps, scheduler, callbacks, Redis rebuild). One leader at a time; the other is a hot standby. |
| **Worker** (×N) | Python | Takes job ids from Redis, claims jobs in Postgres, runs `@task` handlers or delivers HTTP-target jobs, records outcomes. One job at a time per process; scale by adding processes. |
| **PostgreSQL** | | Source of truth for jobs, attempts, logs, schedules, targets, workers and the outbox. |
| **Redis** | | Ready lists, the delayed set, per-worker processing lists, heartbeats. Disposable: rebuilt from Postgres. |
| **Dashboard** | Next.js | Operator UI; talks to the API through server-side route handlers, so the API key never reaches the browser. |
| **Website** | Next.js, nginx | The front page. nginx serves it as plain files and passes `/dashboard` on to the dashboard. |

## 3. Data model

**Postgres tables**

| Table | Purpose |
|---|---|
| `jobs` | One row per job: type, queue, payload, state, attempts, limits, `run_at`, `idempotency_key` (unique) + request fingerprint, `target_url`, `callback_url`, result, last error, `request_id`, `unhandled_since` (first hand-back), `requeued_at` (last reconciler re-add), timestamps |
| `job_attempts` | One row per attempt: worker, start/finish, outcome (`succeeded`/`failed`/`timed_out`/`lost`), error, duration |
| `job_logs` | Lines written by handlers through `ctx.log()` |
| `outbox` | Ids waiting to be pushed to Redis (`ready` or `delayed`, with `run_at`) |
| `workers` | Registered workers, heartbeat time, status, current job, counters |
| `queues` | Pause state per queue (Redis' `tf:paused` is a cache of this) |
| `schedules` | Cron schedules: expression, time zone, job template, `next_run_at` |
| `targets` | HTTP targets: job type → URL, per-target signing secret, timeout |
| `callbacks` | Result callbacks to deliver; filled by a trigger when a job reaches a final state |

**Redis keys**

| Key | Type | Purpose |
|---|---|---|
| `tf:q:high`, `tf:q:default`, `tf:q:low` | list | Ready job ids per priority |
| `tf:delayed` | sorted set | `<queue>\|<job id>` scored by `run_at` in ms (delays and retries) |
| `tf:processing:{worker}` | list | Ids a worker has taken but not finished |
| `tf:alive:{worker}` | string, TTL 15 s | Heartbeat; refreshed every 5 s |
| `tf:workers` | set | Workers that registered and haven't shut down cleanly |
| `tf:paused` | set | Paused queues (cache of the `queues` table) |
| `tf:epoch` | string | Marker; if missing, Redis was wiped and is rebuilt from Postgres |

## 4. Job lifecycle

```mermaid
stateDiagram-v2
    [*] --> queued: submit (run now)
    [*] --> scheduled: submit (delay / run_at / cron)
    scheduled --> running: due + claimed
    queued --> running: claimed
    retrying --> running: due + claimed
    running --> succeeded: handler returned / 2xx
    running --> retrying: failed, timed out or lost, attempts left
    running --> dead: out of attempts, PermanentError or non-retryable 4xx
    queued --> cancelled: cancel
    scheduled --> cancelled: cancel
    retrying --> cancelled: cancel
    dead --> queued: retry / replay
    cancelled --> queued: retry
    succeeded --> [*]
```

1. **Submit.** `POST /v1/jobs` inserts the job (`queued`, or `scheduled` if it runs later) and an
   `outbox` row in **one transaction**, then returns `202`. With an `Idempotency-Key`, a repeat of
   the same request returns the original job (`200`); the same key with a different body is `409`.
2. **Relay.** The leader's outbox relay is woken by `LISTEN/NOTIFY` (with a 500 ms poll as a
   fallback). It locks a batch of outbox rows (`FOR UPDATE SKIP LOCKED`), pushes the ids to Redis
   (ready list, or `tf:delayed`), deletes the rows and commits.
3. **Promote.** Every 200 ms, `promote.lua` atomically moves due members of `tf:delayed` to their
   ready lists.
4. **Dequeue.** A worker runs `dequeue.lua`: among non-empty, non-paused queues it picks one with
   probability proportional to its weight (6:3:1 by default) and `LMOVE`s an id into its own
   processing list, all atomically. When nothing is available, the worker polls again after an
   idle delay that starts at 5 ms and doubles up to 200 ms.
5. **Claim.** `UPDATE jobs SET state='running', attempts=attempts+1, worker_id=… WHERE id=… AND
   state IN ('queued','retrying','scheduled') AND run_at <= now()`. No row updated means the id
   was a duplicate, or the job was cancelled or finished; the worker drops it. If the job is
   claimable but not yet due (Redis promoted it early, e.g. clock skew), it is put back in the
   delayed set through the outbox.
6. **Run.** The worker runs the `@task` handler with a timeout, or POSTs the job to its HTTP
   target. A worker that can't run the job (no handler, or not allowed to deliver HTTP targets)
   **hands it back** without using an attempt.
7. **Record.** Every outcome update is **fenced on the attempt number**
   (`WHERE id=… AND attempts=…`):
   - success → `succeeded`, result stored
   - failure with attempts left → `retrying`, `run_at = now + random(0, min(cap, base·2^n))` (full jitter), new outbox row
   - out of attempts, `PermanentError` or a non-retryable 4xx → `dead` (the dead-letter queue)
8. **Callback.** When a job reaches `succeeded`, `dead` or `cancelled`, a trigger queues a callback
   if the job has a `callback_url`; the coordinator delivers it (signed) with retries.

## 5. Coordinator loops

Only the **leader** (the coordinator holding a Postgres session-level advisory lock) runs these.
The standby retries the lock every 2 s and takes over automatically when the leader's
connection drops.

| Loop | Interval | What it does |
|---|---|---|
| Outbox relay | NOTIFY + 500 ms poll | Pushes outbox ids to Redis (batches of up to 500) |
| Promoter | 200 ms | `tf:delayed` → ready lists (Lua) |
| Reaper | 5 s | For workers whose `tf:alive` key expired: recovers every id in their processing list (see §7) |
| Postgres sweep | 5 s | Jobs `running` on workers that Postgres considers gone (no row, dead/stopped, or no heartbeat for 60 s) |
| Epoch check | 1 s | If `tf:epoch` is missing: re-enqueue every `queued`/`retrying`/`scheduled` job, resync pauses, set the epoch |
| Stale-queue reconciler | 5 min | Re-enqueues jobs due for more than 10 min that haven't started and have no outbox row (partial Redis data loss). Up to 1,000 per queue and run, each job at most once per 10 min; paused queues are skipped |
| Scheduler | 1 s | Fires due cron schedules (`FOR UPDATE SKIP LOCKED` + unique `sched:<id>:<fire time>` key) |
| Callbacks | 1 s | Delivers result callbacks, up to 10 attempts |
| Worker pruning | periodic | Deletes worker rows that stopped or died more than 24 h ago |

Correctness does **not** depend on having a single leader: every loop is safe to run concurrently
(`SKIP LOCKED`, atomic Lua, unique keys). The lock only avoids duplicate work and makes the
leader observable (`tf_coordinator_is_leader`).

## 6. Guarantees

| Property | Guarantee |
|---|---|
| Durability | A job acknowledged with `202` is in Postgres together with its outbox row; it will be queued even if Redis or the coordinator is down at that moment. |
| Delivery | **At-least-once.** Besides normal retries after a failure, a handler can run twice only when an attempt was *lost*: the worker died, or stalled past its heartbeat TTL and was reaped while still running. Make side effects idempotent (`ctx.job_id`, idempotency keys downstream). |
| Late results | A reaped worker that finishes anyway still records its success **while the job is waiting to be retried** (same attempt number, state `retrying`). Once another worker has claimed it, the stale result is discarded. |
| Delays | A job never starts before its `run_at`, by Postgres' clock: the claim checks `run_at <= now()`. |
| Submission | With an `Idempotency-Key`, retried submissions create exactly one job. The SDKs always send one. |
| Cron | At most one job per schedule and fire time. After downtime a schedule fires once for the most overdue time, then continues (no burst catch-up). |
| Ordering | **Not guaranteed.** Priority is weighted and random, retries re-enter through the delayed set, and several workers run in parallel. |
| Fairness | With all queues busy, `low` still gets about 10% of dequeues (6:3:1), so no queue starves. |

## 7. Failure handling

| Failure | Detection | Recovery |
|---|---|---|
| Worker killed mid-job | `tf:alive` expires (≤ 15 s after the last heartbeat); reaper checks every 5 s, so typically 10–20 s | Attempt marked `lost`; job → `retrying` (or `dead` if out of attempts) via the outbox |
| Worker died after taking an id but before claiming | Same | Id restored to its queue via the outbox |
| Redis wiped (`FLUSHALL`, empty replica, data loss) | `tf:epoch` missing (checked every 1 s) | Every waiting job re-enqueued from Postgres; pauses resynced; workers re-register on their next heartbeat |
| Worker dies **after** a Redis wipe | Postgres sweep (no heartbeat for 60 s) | Same as a lost attempt |
| Worker freezes past its heartbeat TTL, then resumes | Same as a killed worker | The job it was running is recovered. The worker returns to `active` with its next heartbeat or claim, and registers again if its row was pruned |
| Last writes lost from Redis, epoch intact | Reconciler (jobs due > 10 min, not started) | Re-enqueued; duplicates are skipped at claim |
| Redis append-only file damaged | Redis start script (`redis-check-aof`) | Repaired, `tf:epoch` deleted → full rebuild from Postgres |
| Leader coordinator dies | Its advisory lock is released with its connection | Standby takes the lock within ~2 s |
| API stopped or restarted during submissions | Requests in progress are finished (up to 8 s); later ones see an error or timeout | Client retries with the same idempotency key: no loss, no duplicate |
| Duplicate ids in Redis | Conditional claim | Duplicate skipped, and the next id is taken at once |
| Database unreachable for a while | The relay's LISTEN connection drops | Reconnects every second until it works, then drains the outbox |
| Result, error or log line Postgres can't store | Cleaned before every write | `NaN`/`Infinity` → `null`, null characters → `�`; the worker keeps running |
| Job type no running worker can handle | Every worker hands it back | Retried with a hand-back delay growing from 1 s to 5 s; `dead` with a clear error `UNKNOWN_TYPE_GRACE_S` (600 s) after the first hand-back |
| Handler hangs | `SIGALRM` timeout (held back while a log line is being written) | Attempt `timed_out`, retried like a failure |
| HTTP target slow or failing | Timeout / status code | 429, 5xx and network errors retry; other 4xx are permanent |

Each row is exercised by the chaos suite, the integration and worker tests, or the end-to-end
scripts, except the damaged-AOF repair, which was verified by hand ([ISSUE-028](../ISSUES.md)).

## 8. Security

- **API authentication:** a single API key (`X-API-Key` or `Authorization: Bearer`), compared in constant time.
- **AI agents:** `/mcp` needs the same key. Tools that change something are marked as such, each change is logged
  without the job's data, and `MCP_READ_ONLY=true` removes these tools.
- **Signed delivery:** HTTP-target dispatches and result callbacks carry
  `X-TaskFlow-Signature: t=<unix>,v1=<hex HMAC-SHA256(secret, "t.body")>`. Registered targets have
  their own secret (shown once, rotatable); ad-hoc `target_url`s and callbacks use
  `TASKFLOW_SIGNING_SECRET`. Receivers reject signatures older than 300 s. The same test vector is
  checked in Node and Python.
- **SSRF protection:** targets and callbacks that resolve to loopback, private, link-local
  (including the cloud metadata address 169.254.169.254), CGNAT, multicast or reserved addresses,
  also when such an IPv4 address is embedded in an IPv6 one (NAT64, 6to4, Teredo), are refused unless `ALLOW_PRIVATE_TARGETS=true`. Redirects are not followed. The guard exists
  in both the coordinator (callbacks) and the worker (targets).
- **Dashboard:** the browser talks only to the dashboard's own route handlers; the API key stays
  on the server.

## 9. Performance

On an 8 GB laptop with everything in one Docker VM ([preliminary benchmarks](benchmarks.md)):
- About 6 ms median from a job being saved to a worker starting it.
- Jobs doing 10 ms of I/O scale close to linearly with workers (2.0× / 4.0× / 6.3× at 2 / 4 / 8).
- Empty jobs reach about 2,100 jobs/s with 8 workers. Each job costs two durable Postgres
  transactions (claim and outcome), and each worker process runs one job at a time.

The benchmark method was rebuilt after review ([ISSUE-030](../ISSUES.md)); a full run on a more
powerful machine is still pending.

## 10. Known limitations

| Limitation | Impact | Possible improvement |
|---|---|---|
| One job at a time per worker process | More processes needed for I/O-bound work | Per-process concurrency (threads or async) |
| Two Postgres writes per job | Caps empty-job throughput; Postgres is the likely bottleneck | Batch claims and completions |
| No routing by job type | In a mixed fleet, a job can bounce between workers that can't run it (hand-back delay 1–5 s each time) | Per-type queues or capability-aware dequeue |
| Single Postgres and single Redis in the compose setup | Postgres is a single point of failure (Redis is recoverable) | Managed Postgres with failover |
| DNS rebinding window in the SSRF check | A hostname could resolve to a public IP at check time and a private one at connect time | Connect to the already-resolved IP |
| `SIGALRM` timeouts | Interrupt Python code, but a call blocked inside C code returns first | Run handlers in a subprocess for hard limits |
| A single shared API key | No per-client keys, scopes or rate limits | Key table with scopes |
| SDKs and images not published | Installed from the repository | Publish to npm, PyPI and a container registry |
