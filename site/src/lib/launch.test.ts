import assert from "node:assert/strict";
import { test } from "node:test";
import { LAUNCH, timeLeft } from "./launch.ts";

const before = (seconds: number) => timeLeft(LAUNCH.getTime() / 1000 - seconds);

test("counts down in days, hours, minutes and seconds", () => {
  assert.deepEqual(before(120 * 86_400 + 3 * 3600 + 4 * 60 + 5), { days: 120, hours: 3, minutes: 4, seconds: 5 });
  assert.deepEqual(before(86_400), { days: 1, hours: 0, minutes: 0, seconds: 0 });
  assert.deepEqual(before(86_399), { days: 0, hours: 23, minutes: 59, seconds: 59 });
  assert.deepEqual(before(1), { days: 0, hours: 0, minutes: 0, seconds: 1 });
});

test("ends with the launch", () => {
  assert.equal(before(0), undefined);
  assert.equal(before(-1), undefined);
});
