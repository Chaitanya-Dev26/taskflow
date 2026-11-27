/** Runs once when the shop server starts: make sure our cron schedule exists in TaskFlow. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { taskflow } = await import("@/lib/taskflow");
  const { db } = await import("@/lib/db");
  try {
    await taskflow.schedules.create({
      name: "shop-nightly-sales-report",
      cron: "0 2 * * *",
      timezone: "Asia/Kolkata",
      type: "sales_report",
    });
    db.log("schedule", "registered cron shop-nightly-sales-report (02:00 Asia/Kolkata)");
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status === 409) db.log("schedule", "cron shop-nightly-sales-report already registered");
    else console.error("could not register cron schedule", err);
  }
}
