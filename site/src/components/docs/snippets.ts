import type { Snippet } from "./code-block";

const shell = (code: string): Snippet[] => [{ label: "Terminal", language: "shell", code }];

export const INSTALL = [
  { label: "Node.js", language: "shell", code: "npm install @taskflow/client" },
  { label: "Python", language: "shell", code: "pip install taskflow-client" },
] satisfies Snippet[];

export const SEND = [
  {
    label: "Node.js",
    language: "ts",
    code: `import { TaskFlowClient } from "@taskflow/client";

const taskflow = new TaskFlowClient({
  baseUrl: process.env.TASKFLOW_URL!,
  apiKey: process.env.TASKFLOW_API_KEY!,
});

await taskflow.enqueue("send_welcome_email", { userId: 42 });`,
  },
  {
    label: "Python",
    language: "python",
    code: `import os
from taskflow_client import TaskFlow

taskflow = TaskFlow(
    os.environ["TASKFLOW_URL"],
    api_key=os.environ["TASKFLOW_API_KEY"],
)

taskflow.enqueue("send_welcome_email", {"userId": 42})`,
  },
  {
    label: "HTTP",
    language: "shell",
    code: `curl -X POST "$TASKFLOW_URL/v1/jobs" \\
  -H "X-API-Key: $TASKFLOW_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "type": "send_welcome_email", "payload": { "userId": 42 } }'`,
  },
] satisfies Snippet[];

export const WORKER = [
  {
    label: "my_tasks.py",
    language: "python",
    code: `from taskflow_worker import PermanentError, task


@task("send_welcome_email", max_attempts=5, timeout=30)
def send_welcome_email(ctx, payload):
    user = users.get(payload["userId"])
    if user is None:
        raise PermanentError("unknown user")  # another try can't help

    ctx.log(f"sending to {user.email}")
    mailer.send(user.email, template="welcome")
    return {"sent_to": user.email}`,
  },
] satisfies Snippet[];

export const START_WORKER = shell("taskflow-worker --tasks my_tasks");

export const ENDPOINT = [
  {
    label: "app/api/jobs/invoice/route.ts",
    language: "ts",
    code: `import { verifySignature } from "@taskflow/client";

export async function POST(req: Request) {
  const body = await req.text();
  const signature = req.headers.get("x-taskflow-signature");

  if (!verifySignature(process.env.TASKFLOW_TARGET_SECRET!, body, signature)) {
    return new Response("bad signature", { status: 401 });
  }

  const { job_id, payload } = JSON.parse(body);
  const invoice = await createInvoiceOnce(job_id, payload.orderId);

  return Response.json({ invoiceId: invoice.id });
}`,
  },
] satisfies Snippet[];

export const QUEUE = [
  {
    label: "Node.js",
    language: "ts",
    code: `await taskflow.enqueue(
  "charge_card",
  { orderId: 1042 },
  { queue: "high" },
);`,
  },
  { label: "Python", language: "python", code: `taskflow.enqueue("charge_card", {"orderId": 1042}, queue="high")` },
] satisfies Snippet[];

export const PAUSE = shell(`curl -X POST "$TASKFLOW_URL/v1/queues/low/pause" \\
  -H "X-API-Key: $TASKFLOW_API_KEY"`);

export const ONCE = [
  {
    label: "Node.js",
    language: "ts",
    code: `await taskflow.enqueue(
  "charge_card",
  { orderId: 1042 },
  { maxAttempts: 8, idempotencyKey: "charge:1042" },
);`,
  },
  {
    label: "Python",
    language: "python",
    code: `taskflow.enqueue(
    "charge_card",
    {"orderId": 1042},
    max_attempts=8,
    idempotency_key="charge:1042",
)`,
  },
] satisfies Snippet[];

export const SCHEDULE = [
  {
    label: "Node.js",
    language: "ts",
    code: `await taskflow.schedules.create({
  name: "daily-report",
  cron: "0 9 * * *",
  timezone: "Asia/Kolkata",
  type: "sales_report",
});`,
  },
  {
    label: "Python",
    language: "python",
    code: `taskflow.create_schedule(
    "daily-report",
    cron="0 9 * * *",
    timezone="Asia/Kolkata",
    type="sales_report",
)`,
  },
] satisfies Snippet[];

export const REPLAY = shell(`curl -X POST "$TASKFLOW_URL/v1/dead-letter/replay" \\
  -H "X-API-Key: $TASKFLOW_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "type": "send_invoice" }'`);

export const LIMIT = [
  {
    label: "Node.js",
    language: "ts",
    code: `await taskflow.limits.set("import_orders", {
  per: "customerId",
  running: 4,
});`,
  },
] satisfies Snippet[];

export const SCALE = shell("taskflow-worker --tasks my_tasks --min 2 --max 40");

export const WORKFLOW = [
  {
    label: "refund.ts",
    language: "ts",
    code: `import { workflow } from "@taskflow/client";

workflow("refund", async (step, order) => {
  await step.run("check_order", checkOrder);
  await step.run("check_fraud", checkFraud);
  await step.approval("approve_refund", "#refunds");
  await step.run("refund_card", refundCard);

  await Promise.all([
    step.run("send_receipt", sendReceipt),
    step.run("update_stock", updateStock),
  ]);
});`,
  },
] satisfies Snippet[];

export const ALERT = [
  {
    label: "Node.js",
    language: "ts",
    code: `await taskflow.alerts.create({
  when: "failed",
  type: "import_orders",
  tell: "#data",
});`,
  },
] satisfies Snippet[];

export const MCP = [
  { label: "Claude Code", language: "shell", code: "claude mcp add --transport http taskflow $TASKFLOW_URL/mcp" },
] satisfies Snippet[];
