# Integrating TaskFlow into your project

TaskFlow runs **next to** your application as its own service, like a database. Your app talks
to it over the REST API, directly or through an SDK. The jobs themselves run in one of two ways,
and you can mix them.

For every route and configuration variable, see the [reference](reference.md).

```mermaid
flowchart TB
    app["Your app<br/>(any language)"] -->|"1. submit jobs<br/>(REST / SDK)"| api["TaskFlow API"]
    api --> w["TaskFlow workers"]
    w -->|"2a. Python worker mode:<br/>runs your @task functions"| h["Your Python handlers<br/>(optional)"]
    w -->|"2b. HTTP target mode:<br/>signed POST"| app
    api -.->|"3. results: poll,<br/>or signed callback"| app
```

| | **Python worker mode** | **HTTP target mode** |
|---|---|---|
| Your job code lives in | Python functions decorated with `@task` | An HTTP endpoint in your existing app |
| Languages | Python | Any |
| Good for | Heavy or long jobs, Python teams | Keeping all logic in your app, serverless, non-Python stacks |
| TaskFlow handles | Retries, timeouts, crash recovery, scheduling, dashboard | The same, plus HMAC-signed delivery with replay protection |

## Step 1: Run TaskFlow

[`docker-compose.yml`](../docker-compose.yml) runs the whole stack. Before using it beyond your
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

## Step 2: Submit jobs from your app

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

## Step 3a: Run jobs in Python (worker mode)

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

## Step 3b: Run jobs inside your own app (HTTP target mode)

### The short way, in TypeScript or JavaScript

Write your jobs as functions and connect them once. TaskFlow calls your app for every job:

```ts
// lib/taskflow.ts
import { createTaskFlow, PermanentError } from "@taskflow/client";

export const taskflow = createTaskFlow({
  jobs: {
    create_invoice: async ({ orderId }: { orderId: string }) => {
      const order = await findOrder(orderId);
      if (!order) throw new PermanentError("unknown order"); // don't try again
      return createInvoice(order); // any other error: tried again
    },
  },
});

// Next.js: app/api/taskflow/route.ts
export const POST = taskflow.handler;

// Express: before express.json()
app.post("/api/taskflow", taskflow.nodeHandler);

// Anywhere on the server. The same job with the same key is only accepted once.
await taskflow.run("create_invoice", { orderId }, { key: paymentId });
```

It reads `TASKFLOW_URL`, `TASKFLOW_API_KEY`, `TASKFLOW_SIGNING_SECRET` and `APP_URL`, your app's address as TaskFlow
reaches it. Each can also be passed to `createTaskFlow`. A job's second parameter holds its `id`, `attempt` and
`maxAttempts`. In rare cases a job runs twice, so check first whether its work was already done.

### The long way, for any language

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

## Step 4: Get results

- **Poll:** `GET /v1/jobs/:id`, or `waitFor()` / `wait_for()` in the SDKs. The response includes the state, result, every attempt and the job's logs.
- **Callback:** pass `callback_url` when submitting. When the job finishes, TaskFlow POSTs `{"event":"job.succeeded","job":{…}}` (or `job.dead`, `job.cancelled`), signed with `TASKFLOW_SIGNING_SECRET`. Delivery is tried up to 10 times.

## Cron schedules

```ts
await taskflow.schedules.create({
  name: "nightly-sales-report",
  cron: "0 2 * * *",
  timezone: "Asia/Kolkata",
  type: "sales_report",
});
```

For a job that you run with `createTaskFlow`, add the address of its route as `targetUrl`, for example
`https://your-app.com/api/taskflow`. `maxAttempts` and `timeoutSeconds` are optional, as for a single
job. In Python the three are called `target_url`, `max_attempts` and `timeout_s`.

Each fire gets a unique key (`sched:<id>:<fire time>`), so a schedule can't create two jobs for
the same fire time. Creating a schedule whose name already exists returns `409`. Preview upcoming
run times with `GET /v1/schedules/preview?cron=0%202%20*%20*%20*&tz=Asia/Kolkata`.

## Connect an AI agent

Claude Code, Codex, Gemini and other agents that speak MCP can work with your jobs: "What failed today, and why?",
"Did order 1042 get its invoice?", "Run the failed invoices again." They connect to `/mcp` with your API key.

**Claude Code**

```bash
claude mcp add --transport http taskflow "$TASKFLOW_URL/mcp" --header "Authorization: Bearer $TASKFLOW_API_KEY"
```

**Codex**

```bash
codex mcp add taskflow --url "$TASKFLOW_URL/mcp" --bearer-token-env-var TASKFLOW_API_KEY
```

**Gemini CLI**

```bash
gemini mcp add --transport http --header 'Authorization: Bearer $TASKFLOW_API_KEY' taskflow "$TASKFLOW_URL/mcp"
```

**Cursor:** `.cursor/mcp.json` in your project

```json
{
  "mcpServers": {
    "taskflow": {
      "url": "http://localhost:8080/mcp",
      "headers": { "Authorization": "Bearer ${env:TASKFLOW_API_KEY}" }
    }
  }
}
```

**Your whole team:** `.mcp.json` in your project, for Claude Code and VS Code. Everyone uses the key from their own
environment, so you can commit the file.

```json
{
  "mcpServers": {
    "taskflow": {
      "type": "http",
      "url": "${TASKFLOW_URL}/mcp",
      "headers": { "Authorization": "Bearer ${TASKFLOW_API_KEY}" }
    }
  }
}
```

**Any other agent:** choose "HTTP" or "Streamable HTTP", the address `<your TaskFlow>/mcp`, and the header
`Authorization: Bearer <API key>` or `X-API-Key: <API key>`. Agents that run in the cloud, such as claude.ai and
ChatGPT, can only reach a TaskFlow with a public HTTPS address.

| Tool | What it does | Changes something |
|---|---|---|
| `get_overview` | Shows what worked, what failed and why, and how the queues and workers are doing | No |
| `list_jobs` | Finds jobs by state, type, time, error, or words such as an order number or an email address | No |
| `get_job` | Shows a job's data, its last tries, the end of its log, and its result | No |
| `replay_jobs` | Runs failed jobs again, by id or all of one type from the last hours | Yes |
| `list_schedules` | Shows the schedules and when they run next | No |
| `create_schedule` | Runs a job at the times you ask for, the same way your app runs it | Yes |
| `delete_schedule` | Stops a schedule for good | Yes |

- **Replays are real.** A job can charge a card or send a message a second time. The tool is marked as one that can't
  be undone, so your agent can ask you first. Don't switch that question off.
- **Looking only:** set `MCP_READ_ONLY=true` for the API, and the three tools that change something disappear.
- **Every change is logged.** The API's log shows what an agent replayed, created or deleted, without the jobs' data.
- **Your agent sees your data.** `get_job` includes payloads, results and logs, and the agent sends them to its AI
  provider. Put ids into payloads rather than names, addresses or card data.
- **The key opens everything.** There is one key for the whole API, so only give it to agents you trust.

## A complete working example

[`examples/shop`](../examples/shop) is a separate Next.js app that integrates TaskFlow as
described above:
- **signup** → `send_welcome_email` runs on the shop's own Python worker ([`shop_tasks.py`](../examples/shop/worker/shop_tasks.py))
- **checkout** → `make_invoice` is delivered by HTTP target mode to the shop's own route, with a signed result callback
- **startup** → registers a nightly cron job

[`scripts/e2e_shop.sh`](../scripts/e2e_shop.sh) tests it end to end.
