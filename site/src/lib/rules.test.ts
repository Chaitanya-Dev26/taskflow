import assert from "node:assert/strict";
import { test } from "node:test";
import { longestWait, pickQueue, type Queue } from "./rules.ts";

test("waits double after every failure, up to five minutes", () => {
  assert.deepEqual([1, 2, 3, 4, 9, 10, 25].map(longestWait), [1000, 2000, 4000, 8000, 256_000, 300_000, 300_000]);
});

test("queues are picked 6 : 3 : 1, and empty ones don't use up their share", () => {
  const share = (waiting: Queue[]) => {
    const picks = Array.from({ length: 1000 }, (_, i) => pickQueue(waiting, i / 1000));
    return waiting.map((queue) => picks.filter((p) => p === queue).length);
  };
  assert.deepEqual(share(["high", "default", "low"]), [600, 300, 100]);
  assert.deepEqual(share(["default", "low"]), [750, 250]);
  assert.deepEqual(share(["low"]), [1000]);
});
