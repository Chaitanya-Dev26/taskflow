import { db } from "@/lib/db";
import { SHOP_PUBLIC_URL, taskflow } from "@/lib/taskflow";

/**
 * Shop → TaskFlow (HTTP target mode + callback): TaskFlow will call this shop back at
 * /api/jobs/invoice to do the work, and at /api/taskflow/callback when it's finished.
 */
export async function POST(req: Request) {
  const { productId } = (await req.json().catch(() => ({}))) as { productId?: string };
  if (!productId || !db.product(productId)) return Response.json({ error: "Unknown product" }, { status: 400 });

  const order = db.createOrder(productId);
  const job = await taskflow.enqueue(
    "make_invoice",
    { orderId: order.id },
    {
      // Must be unique forever: display numbers restart with the in-memory demo (ISSUE-023).
      idempotencyKey: `invoice:${order.uid}`,
      maxAttempts: 5,
      targetUrl: `${SHOP_PUBLIC_URL}/api/jobs/invoice`,
      callbackUrl: `${SHOP_PUBLIC_URL}/api/taskflow/callback`,
    },
  );
  db.updateOrder(order.id, { jobId: job.id });
  db.log("enqueue", `make_invoice for ${order.id}`, job.id);
  return Response.json({ order, jobId: job.id });
}
