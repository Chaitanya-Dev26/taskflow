/**
 * Rules the demos share with the real product. Each one names the file it mirrors, so a change
 * there can be copied here.
 */

export const QUEUES = ["high", "default", "low"] as const;
export type Queue = (typeof QUEUES)[number];

/** How often a queue is picked compared with the others (worker/taskflow_worker/config.py). */
export const WEIGHTS: Record<Queue, number> = { high: 6, default: 3, low: 1 };

/**
 * The queue a free worker takes its next job from (lua/dequeue.lua).
 * `waiting` lists the queues that have jobs, `r` is a random number from 0 up to 1.
 */
export function pickQueue(waiting: Queue[], r: number): Queue {
  let target = r * waiting.reduce((sum, queue) => sum + WEIGHTS[queue], 0);
  return waiting.find((queue) => (target -= WEIGHTS[queue]) < 0) ?? waiting[waiting.length - 1];
}

/**
 * The longest wait, in milliseconds, after an attempt fails (worker/taskflow_worker/backoff.py).
 * The real wait is a random time between zero and this.
 */
export const longestWait = (failedAttempt: number) => Math.min(300_000, 1000 * 2 ** (failedAttempt - 1));
