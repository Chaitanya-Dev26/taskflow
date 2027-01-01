import assert from "node:assert/strict";
import { test } from "node:test";
import { planFor, PLANS, STOPS } from "./plans.ts";

test("the slider reaches every plan, from the smallest to the biggest", () => {
  const reached = STOPS.map(planFor);
  assert.deepEqual([...new Set(reached)], [...PLANS]);
});

test("a plan still fits at exactly its own number of jobs", () => {
  assert.equal(planFor(50_000), "Free");
  assert.equal(planFor(50_001), "Pro");
  assert.equal(planFor(1_000_000), "Pro");
  assert.equal(planFor(10_000_001), "Enterprise");
});
