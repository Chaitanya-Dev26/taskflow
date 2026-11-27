// A customer's TypeScript project that uses every public export of @taskflow/client.
// scripts/check-compat.sh type-checks this against several TypeScript versions, so a change
// that breaks customers on older (or newer) compilers fails CI before it ships.
import {
  SIGNATURE_HEADER,
  TaskFlowClient,
  TaskFlowError,
  parseDuration,
  verifySignature,
  type EnqueueOptions,
  type Job,
  type JobDetail,
  type JobState,
  type Queue,
  type Schedule,
  type ScheduleInput,
  type TaskFlowClientOptions,
} from "@taskflow/client";

const options: TaskFlowClientOptions = { baseUrl: "http://localhost:8080", apiKey: "k", maxRetries: 2 };
const tf = new TaskFlowClient(options);
const queue: Queue = "high";
const enqueue: EnqueueOptions = { delay: "10m", queue, idempotencyKey: "welcome:1", callbackUrl: "https://app/cb" };
const input: ScheduleInput = { name: "nightly", cron: "0 2 * * *", type: "report", timezone: "Asia/Kolkata" };

export async function customerCode(): Promise<void> {
  const job: Job<{ userId: number }> = await tf.enqueue("send_welcome_email", { userId: 1 }, enqueue);
  const done: JobDetail<never, { sent: boolean }> = await tf.waitFor<{ sent: boolean }>(job.id, { timeoutMs: 1000 });
  const state: JobState = done.state;
  const sent: boolean | undefined = done.result?.sent;
  const page = await tf.listJobs({ state: "dead", limit: 10 });
  const schedule: Schedule = await tf.schedules.create(input);
  const target = await tf.targets.register("make_invoice", "https://app/jobs/invoice");
  const ms: number = parseDuration("30s");
  const valid: boolean = verifySignature("secret", "{}", null);
  console.log(state, sent, page.next_cursor, schedule.next_run_at, target.secret, ms, valid, SIGNATURE_HEADER);
}

customerCode().catch((err: unknown) => {
  if (err instanceof TaskFlowError) console.log(err.status, err.code, err.message);
});
