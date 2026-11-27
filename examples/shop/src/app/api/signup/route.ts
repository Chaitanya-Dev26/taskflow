import { db } from "@/lib/db";
import { taskflow } from "@/lib/taskflow";

/** Shop → TaskFlow (Python worker mode): the welcome email runs on the shop's own worker. */
export async function POST(req: Request) {
  const { email } = (await req.json().catch(() => ({}))) as { email?: string };
  if (!email || !email.includes("@")) return Response.json({ error: "Enter a valid email" }, { status: 400 });

  const user = db.upsertUser(email.trim().toLowerCase());
  // Respond immediately; TaskFlow sends the email in the background. The idempotency key
  // means signing up twice (double-click, retry) still sends exactly one welcome email.
  const job = await taskflow.enqueue("send_welcome_email", { email: user.email }, { idempotencyKey: `welcome:${user.email}` });
  user.welcomeJobId = job.id;
  db.log("enqueue", `send_welcome_email for ${user.email}`, job.id);
  return Response.json({ user, jobId: job.id });
}
