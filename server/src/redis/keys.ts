export const QUEUES = ["high", "default", "low"] as const;
export type QueueName = (typeof QUEUES)[number];

export const keys = {
  queue: (q: QueueName | string) => `tf:q:${q}`,
  delayed: "tf:delayed",
  processing: (workerId: string) => `tf:processing:${workerId}`,
  alive: (workerId: string) => `tf:alive:${workerId}`,
  paused: "tf:paused",
  epoch: "tf:epoch",
} as const;
