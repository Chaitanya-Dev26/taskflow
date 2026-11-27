import { connection } from "next/server";
import { PRODUCTS, db } from "@/lib/db";
import { DASHBOARD_URL, taskflow } from "@/lib/taskflow";

/** Everything the UI shows. Welcome-email status is read from TaskFlow via the SDK. */
export async function GET() {
  await connection(); // per-request data: never prerender
  const users = await Promise.all(
    db.users().slice(0, 5).map(async (u) => {
      const job = u.welcomeJobId ? await taskflow.getJob(u.welcomeJobId).catch(() => null) : null;
      return { ...u, welcomeState: job?.state ?? null, welcomeAttempts: job?.attempts ?? 0 };
    }),
  );
  return Response.json({ products: PRODUCTS, orders: db.orders(), users, events: db.events(), dashboardUrl: DASHBOARD_URL });
}
