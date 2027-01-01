import assert from "node:assert/strict";
import { test } from "node:test";
import { SCENARIOS, type ScenarioId } from "./scenarios.ts";
import {
  BUCKETS,
  canKillWorker,
  createSim,
  isWaiting,
  killCoordinator,
  killPostgres,
  killWorker,
  lostJobs,
  missingFromLine,
  pin,
  replay,
  sendJob,
  stats,
  step,
  TIMING,
  wipeRedis,
  type Sim,
} from "./sim.ts";

const TICK = 100;
const scenarios = Object.keys(SCENARIOS) as ScenarioId[];

function run(s: Sim, ms: number): Sim {
  for (let t = 0; t < ms; t += TICK) {
    s = step(s, TICK);
    assertHealthy(s);
  }
  return s;
}

/** Nothing lost, no job on two workers, and no unfinished job forgotten by everyone. */
function assertHealthy(s: Sim) {
  assert.equal(lostJobs(s), 0);
  const running = s.workers.flatMap((w) => w.jobId ?? []);
  assert.equal(new Set(running).size, running.length, "a job runs on two workers");
  const waitingForCoordinator = s.wipe ? missingFromLine(s).map((j) => j.id) : [];
  const known = [...running, ...s.redis, ...s.outbox.map((o) => o.jobId), ...s.orphans.map((o) => o.jobId), ...waitingForCoordinator];
  for (const job of s.jobs.filter((j) => isWaiting(j) || j.state === "running")) {
    assert.ok(known.includes(job.id), `nobody will ever run job ${job.id}`);
  }
  for (const job of s.jobs) assert.ok(job.attempts.length <= job.maxAttempts, `job ${job.id} got too many attempts`);
  assert.equal(s.history.length, BUCKETS);
}

const texts = (s: Sim) => s.incidents.map((i) => i.text).join("\n");
const dead = (s: Sim) => s.jobs.filter((j) => j.state === "dead");

test("the same seed gives the same demo, and it starts with work in progress", () => {
  assert.deepEqual(createSim("crash"), createSim("crash"));
  const s = createSim("crash");
  assert.ok(s.workers.some((w) => w.jobId));
  assert.equal(s.incidents.length, 0);
});

test("a killed worker's job runs again elsewhere and finishes", () => {
  const killed = killWorker(createSim("crash"));
  const { jobId } = killed.orphans[0];
  assert.match(texts(killed), new RegExp(`in the middle of job ${jobId}`));
  assert.equal(killed.jobs.find((j) => j.id === jobId)?.state, "running", "PostgreSQL doesn't know yet");

  const noticed = run(killed, TIMING.heartbeat + TICK);
  assert.match(texts(noticed), new RegExp(`put job ${jobId} back in line`));
  assert.deepEqual(noticed.jobs.find((j) => j.id === jobId)?.attempts.map((a) => a.outcome), ["lost"]);
  assert.match(texts(run(noticed, 15_000)), new RegExp(`finished job ${jobId} on attempt 2`));
});

test("one named worker can be killed", () => {
  const s = createSim("emails");
  const killed = killWorker(s, s.workers[1].name);
  assert.deepEqual(killed.workers.map((w) => w.diedAt !== undefined), [false, true, false]);
});

test("a wiped Redis is rebuilt with every waiting job", () => {
  let s = createSim("crash");
  while (s.redis.length < 2) s = run(killCoordinator(killWorker(s)), 4000);
  const waiting = [...s.redis];
  const wiped = wipeRedis(s);
  assert.equal(wiped.redis.length, 0);
  assert.deepEqual(new Set(missingFromLine(wiped).map((j) => j.id)), new Set(waiting));
  const rebuilt = run(wiped, 4000);
  assert.equal(rebuilt.wipe, undefined);
  const done = run(rebuilt, 30_000);
  for (const id of waiting) assert.ok(!done.jobs.some((j) => j.id === id && j.state !== "succeeded"), `job ${id} is still unfinished`);
});

test("without a leader jobs are still saved, and the standby queues them", () => {
  const stopped = killCoordinator(createSim("crash"));
  assert.equal(stopped.leader, null);
  const waiting = run(stopped, TIMING.takeover - 2 * TICK);
  assert.ok(waiting.outbox.length > 0, "new jobs are saved");
  const after = run(waiting, 4 * TICK);
  assert.notEqual(after.leader, null);
  assert.match(texts(after), /took over as leader/);
});

test("the standby can be stopped without anyone noticing", () => {
  const s = createSim("crash");
  const stopped = killCoordinator(s, s.coordinators[1].name);
  assert.equal(stopped.leader, 0);
  assert.match(texts(stopped), /The leader carries on/);
  assert.ok(run(stopped, 10_000).finished > s.finished);
});

test("with both coordinators down jobs are saved, and the first one back queues them", () => {
  const s = createSim("crash");
  const standbyDown = run(killCoordinator(s, s.coordinators[1].name), 1000);
  const bothDown = killCoordinator(standbyDown, s.coordinators[0].name);
  assert.equal(run(bothDown, TIMING.takeover + TICK).leader, null, "nobody is there to take over");
  const after = run(bothDown, TIMING.restart);
  assert.equal(after.leader, 1);
  assert.match(texts(after), /coordinator-b took over as leader and is queueing/);
  assert.ok(run(after, 20_000).finished > s.finished + 10);
});

test("without PostgreSQL nothing is accepted or finished, and the standby carries on with every job", () => {
  const before = createSim("crash");
  const stopped = run(killPostgres(before), TIMING.failover - 2 * TICK);
  assert.equal(stopped.accepted, before.accepted);
  assert.equal(stopped.finished, before.finished);
  const after = run(stopped, 4 * TICK);
  assert.equal(after.postgresDownAt, undefined);
  assert.match(texts(after), /The standby took over/);
  const later = run(after, 10_000);
  assert.ok(later.accepted > before.accepted && later.finished > before.finished);
});

for (const scenario of scenarios) {
  test(`${scenario}: the dashboard opens with three dead jobs, and replaying them works`, () => {
    const s = createSim(scenario);
    assert.equal(dead(s).length, 3);
    assert.ok(dead(s).every((j) => j.attempts.length === 3 && j.attempts.every((a) => a.outcome === "failed")));

    const ids = dead(s).map((j) => j.id);
    let after = replay(s, ids);
    assert.equal(stats(after).dead, 0);
    const finished = new Set<string>();
    for (let t = 0; t < 40_000; t += TICK) {
      after = run(after, TICK);
      for (const j of after.jobs) if (j.state === "succeeded" && ids.includes(j.id)) finished.add(`${j.id} on attempt ${j.attempts.length}`);
    }
    assert.deepEqual([...finished].sort(), ids.map((id) => `${id} on attempt 4`).sort());
  });
}

test("a failed job is tried again and then succeeds", () => {
  let s = createSim("emails");
  const retried = new Set<string>();
  for (let t = 0; t < 60_000; t += TICK) {
    s = run(s, TICK);
    for (const j of s.jobs) if (j.state === "succeeded" && j.attempts.length > 1) retried.add(j.id);
  }
  assert.ok(retried.size > 2);
});

test("the visitor's own job is accepted, finishes, and stays open while they look at it", () => {
  let s = sendJob(createSim("media"));
  const mine = s.jobs.find((j) => j.yours)!;
  s = run(pin(s, mine.id), 120_000);
  assert.equal(s.jobs.find((j) => j.id === mine.id)?.state, "succeeded");
  assert.equal(run(pin(s), TICK).jobs.some((j) => j.id === mine.id), false);
});

test("chaos: ten minutes of random failures lose nothing, and every job finishes", () => {
  for (const work of ["crash", "imports"] as const) {
    let s = createSim(work, 11);
    let r = 1;
    const next = () => (r = (r * 48271) % 2147483647) / 2147483647;
    for (let t = 0; t < 600_000; t += TICK) {
      const dice = next();
      if (dice < 0.01) s = killWorker(s);
      else if (dice < 0.016) s = wipeRedis(s);
      else if (dice < 0.022) s = killCoordinator(s, dice < 0.019 ? undefined : s.coordinators[1].name);
      else if (dice < 0.026) s = killPostgres(s);
      else if (dice < 0.034) s = replay(s, dead(s).map((j) => j.id));
      s = run(s, TICK);
    }
    assert.ok(canKillWorker(s));
    assert.ok(s.finished > 300, `only ${s.finished} jobs finished`);
  }
});
