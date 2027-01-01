import assert from "node:assert/strict";
import { test } from "node:test";
import { cron, nextRuns, type Schedule } from "./schedule.ts";

const runs = (schedule: Schedule, after: string, count = 3) =>
  nextRuns(schedule, Date.parse(after), count).map((t) => new Date(t).toISOString());

test("cron expressions", () => {
  assert.equal(cron({ repeat: "hourly", hour: 9 }), "0 * * * *");
  assert.equal(cron({ repeat: "daily", hour: 0 }), "0 0 * * *");
  assert.equal(cron({ repeat: "weekdays", hour: 9 }), "0 9 * * 1-5");
  assert.equal(cron({ repeat: "mondays", hour: 9 }), "0 9 * * 1");
  assert.equal(cron({ repeat: "monthly", hour: 18 }), "0 18 1 * *");
});

test("a time zone half an hour off still fires on its own full hour", () => {
  assert.deepEqual(runs({ repeat: "hourly", hour: 0, timeZone: "Asia/Kolkata" }, "2027-01-01T10:05:00Z", 2), [
    "2027-01-01T10:30:00.000Z",
    "2027-01-01T11:30:00.000Z",
  ]);
});

test("weekdays skip the weekend, and today counts only if the time hasn't passed", () => {
  const schedule: Schedule = { repeat: "weekdays", hour: 9, timeZone: "UTC" };
  assert.deepEqual(runs(schedule, "2027-01-01T08:00:00Z"), ["2027-01-01T09:00:00.000Z", "2027-01-04T09:00:00.000Z", "2027-01-05T09:00:00.000Z"]);
  assert.equal(runs(schedule, "2027-01-01T09:00:00Z")[0], "2027-01-04T09:00:00.000Z");
});

test("nine o'clock stays nine o'clock when the clocks change", () => {
  assert.deepEqual(runs({ repeat: "daily", hour: 9, timeZone: "Europe/Berlin" }, "2027-03-26T12:00:00Z"), [
    "2027-03-27T08:00:00.000Z",
    "2027-03-28T07:00:00.000Z",
    "2027-03-29T07:00:00.000Z",
  ]);
});
