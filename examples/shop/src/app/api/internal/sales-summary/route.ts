import { connection } from "next/server";
import { db } from "@/lib/db";

/** Read by the shop's own worker for the nightly sales_report cron job. */
export async function GET() {
  await connection();
  const orders = db.orders();
  const invoiced = orders.filter((o) => o.status === "invoiced");
  return Response.json({
    orders: orders.length,
    invoiced: invoiced.length,
    revenue: invoiced.reduce((sum, o) => sum + o.amount, 0),
  });
}
