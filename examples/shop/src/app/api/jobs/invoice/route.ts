import { verifySignature } from "@taskflow/client";
import { db } from "@/lib/db";
import { SIGNING_SECRET } from "@/lib/taskflow";

/**
 * TaskFlow → shop (HTTP target). TaskFlow POSTs the make_invoice job here.
 * 2xx = success (the JSON body becomes the job's result) · 429/5xx = TaskFlow retries
 * with backoff · other 4xx = permanent failure.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifySignature(SIGNING_SECRET, raw, req.headers.get("x-taskflow-signature"))) {
    return new Response("bad signature", { status: 401 }); // not from TaskFlow: reject
  }
  const { job_id, attempt, payload } = JSON.parse(raw) as { job_id: string; attempt: number; payload: { orderId: string } };
  const order = db.order(payload.orderId);
  if (!order) return Response.json({ error: `unknown order ${payload.orderId}` }, { status: 404 }); // permanent

  db.updateOrder(order.id, { status: "invoicing", invoiceAttempts: attempt });
  const product = db.product(order.productId);
  if (product?.flaky && attempt <= 2) {
    db.log("target", `invoice ${order.id}: attempt ${attempt} → 503 (warehouse busy)`, job_id);
    return Response.json({ error: "warehouse API busy" }, { status: 503 }); // retryable
  }

  const invoice = db.createInvoice(order.id, job_id); // idempotent per order
  db.log("target", `invoice ${order.id}: attempt ${attempt} → 200 (${invoice.id})`, job_id);
  return Response.json({ invoiceId: invoice.id, amount: invoice.amount });
}
