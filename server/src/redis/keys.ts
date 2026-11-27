export const QUEUES = ["high", "default", "low"] as const;
export type QueueName = (typeof QUEUES)[number];

export const keys = {
  queue: (q: QueueName | string) => `tf:q:${q}`,
  delayed: "tf:delayed",
  processing: (workerId: string) => `tf:processing:${workerId}`,
  alive: (workerId: string) => `tf:alive:${workerId}`,
  /** Set of worker ids that have registered and not shut down cleanly. */
  workers: "tf:workers",
  paused: "tf:paused",
  epoch: "tf:epoch",
} as const;

/** Members of the delayed sorted set carry their queue so the promoter knows where to put them. */
export function delayedMember(queue: string, jobId: string): string {
  return `${queue}|${jobId}`;
}
