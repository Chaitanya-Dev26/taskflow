# @taskflow/client

Zero-dependency TypeScript client for TaskFlow (Node ≥ 18, uses the built-in `fetch`).

**Compatibility:** works in projects on **TypeScript 5.0 or newer**, including TypeScript 7, and in plain JavaScript. The SDK is built with TypeScript 5 (the oldest supported line) because newer compilers read older type files, not the other way round. `npm run test:compat` type-checks a sample customer project against TypeScript 5.0, 5.4, 5.9 and 7.0 (and is expected to reject 4.9, which lacks `export type *`).

```ts
import { TaskFlowClient } from "@taskflow/client";

const tf = new TaskFlowClient({ baseUrl: process.env.TASKFLOW_URL!, apiKey: process.env.TASKFLOW_API_KEY! });

// Fire-and-forget background work
await tf.enqueue("send_welcome_email", { userId }, { delay: "5m", idempotencyKey: `welcome:${userId}` });

// Or wait for a result
const job = await tf.enqueue("generate_report", { month: "2026-11" });
const done = await tf.waitFor(job.id);

// Cron
await tf.schedules.create({ name: "nightly-sales", cron: "0 2 * * *", timezone: "Asia/Kolkata", type: "sales_report" });
```

**Safe retries:** `enqueue()` always sends an `Idempotency-Key` (a random one unless you pass yours) and retries network errors or 5xx responses with the *same* key, so a timeout can never create a duplicate job.

## Jobs as functions in your app

```ts
import { createTaskFlow } from "@taskflow/client";

const taskflow = createTaskFlow({ jobs: { create_invoice: async ({ orderId }: { orderId: string }) => createInvoice(orderId) } });

export const POST = taskflow.handler; // Next.js. Express: taskflow.nodeHandler, before express.json()
await taskflow.run("create_invoice", { orderId }, { key: paymentId });
```

It reads `TASKFLOW_URL`, `TASKFLOW_API_KEY`, `TASKFLOW_SIGNING_SECRET` and `APP_URL`. Throw `PermanentError` when another
try can't help. More in the [integration guide](../../docs/integration.md#step-3b-run-jobs-inside-your-own-app-http-target-mode).

## Receiving jobs without `createTaskFlow`
```ts
import { verifySignature } from "@taskflow/client";

// Next.js: app/api/jobs/invoice/route.ts
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifySignature(process.env.TASKFLOW_TARGET_SECRET!, raw, req.headers.get("x-taskflow-signature"))) {
    return new Response("bad signature", { status: 401 });
  }
  const { job_id, payload } = JSON.parse(raw);
  const invoice = await createInvoice(payload.orderId);   // idempotent on job_id!
  return Response.json({ invoiceId: invoice.id });          // 2xx = success, JSON = job result
}
```
Return **429/5xx** to have TaskFlow retry with backoff, or any other **4xx** to fail the job permanently.
