import { verifySignature } from "@taskflow/client";
import { db } from "@/lib/db";
import { SIGNING_SECRET } from "@/lib/taskflow";

/** TaskFlow → shop (signed result callback) when a job reaches a final state. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifySignature(SIGNING_SECRET, raw, req.headers.get("x-taskflow-signature"))) {
    return new Response("bad signature", { status: 401 });
  }
  const { event, job } = JSON.parse(raw) as {
    event: string;
    job: { id: string; result: { invoiceId?: string } | null; last_error: string | null };
  };
  const order = db.orderByJob(job.id);
  if (order) {
    if (event === "job.succeeded") db.updateOrder(order.id, { status: "invoiced", invoiceId: job.result?.invoiceId });
    else db.updateOrder(order.id, { status: "failed", error: job.last_error ?? event });
  }
  db.log("callback", `${event} for ${order?.id ?? job.id}`, job.id);
  return new Response(null, { status: 204 });
}
