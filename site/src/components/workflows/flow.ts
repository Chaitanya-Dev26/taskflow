/** The refund in the workflow demo: what every step is doing, at any moment after the visitor's decision. */

export const STEPS = ["check_order", "check_fraud", "approve_refund", "refund_card", "send_receipt", "update_stock"] as const;
export type StepId = (typeof STEPS)[number];
export type Status = "todo" | "running" | "waiting" | "failed" | "done" | "skipped";
export type Decision = "approved" | "declined";

/** In milliseconds after the approval. The bank fails once, so the visitor sees a step run again. */
const AT = { refund: 600, failed: 2200, again: 3900, refunded: 5400, receipt: 6900, stock: 7500 };
export const END = AT.stock;

export function statusOf(step: StepId, decision: Decision | null, ms: number): Status {
  if (step === "check_order" || step === "check_fraud") return "done";
  if (step === "approve_refund") return decision ? "done" : "waiting";
  if (!decision) return "todo";
  if (decision === "declined") return "skipped";
  if (step === "refund_card") {
    if (ms < AT.refund) return "todo";
    if (ms >= AT.failed && ms < AT.again) return "failed";
    return ms < AT.refunded ? "running" : "done";
  }
  if (ms < AT.refunded) return "todo";
  return ms < (step === "send_receipt" ? AT.receipt : AT.stock) ? "running" : "done";
}

/** What is going on, in words. */
export function storyOf(decision: Decision | null, ms: number): { title: string; text: string } {
  if (!decision) return { title: "Waiting for you", text: "Two steps are done. The rest starts when you approve." };
  if (decision === "declined") return { title: "Refund stopped", text: "You said no, so nothing after that ran." };
  if (ms < AT.failed) return { title: "Refunding the card", text: "You approved it, so the workflow goes on." };
  if (ms < AT.again) return { title: "The bank didn’t answer", text: "TaskFlow waits a moment. Everything before this step stays done." };
  if (ms < AT.refunded) return { title: "Trying again", text: "Only this step runs a second time." };
  if (ms < END) return { title: "Two steps at once", text: "The receipt and the stock don’t wait for each other." };
  return { title: "Refund sent", text: "Six steps, and only one of them ran twice." };
}
