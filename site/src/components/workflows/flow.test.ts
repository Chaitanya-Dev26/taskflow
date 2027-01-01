import assert from "node:assert/strict";
import { test } from "node:test";
import { END, statusOf, STEPS, storyOf, type Decision } from "./flow.ts";

const all = (decision: Decision | null, ms: number) => STEPS.map((step) => statusOf(step, decision, ms));

test("nothing after the approval starts before the visitor decides", () => {
  assert.deepEqual(all(null, 0), ["done", "done", "waiting", "todo", "todo", "todo"]);
});

test("an approved refund fails once, tries only that step again, and finishes", () => {
  const seen: string[] = [];
  for (let ms = 0; ms <= END; ms += 100) {
    const now = all("approved", ms);
    assert.deepEqual(now.slice(0, 3), ["done", "done", "done"], "finished steps stay finished");
    if (seen.at(-1) !== now[3]) seen.push(now[3]);
    if (now[3] !== "done") assert.deepEqual(now.slice(4), ["todo", "todo"]);
  }
  assert.deepEqual(seen, ["todo", "running", "failed", "running", "done"]);
  assert.ok(all("approved", END).every((status) => status === "done"));
  assert.equal(storyOf("approved", END).title, "Refund sent");
});

test("a declined refund runs nothing more", () => {
  assert.deepEqual(all("declined", END), ["done", "done", "done", "skipped", "skipped", "skipped"]);
});
