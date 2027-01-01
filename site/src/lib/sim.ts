/**
 * A small model of TaskFlow, used by the live dashboard and the "break it" demo.
 *
 * It follows the real rules (docs/design.md): PostgreSQL holds every job's state, Redis holds only
 * the waiting line, and the leading coordinator moves jobs between them and cleans up after
 * crashes. Every exported function returns a new state, so the demos can be tested.
 */

import { longestWait, pickQueue, QUEUES, type Queue } from "./rules.ts";
import { jobsFor, type Payload, type Work } from "./scenarios.ts";

/**
 * In milliseconds, chosen so people can follow. In reality a job is queued within milliseconds,
 * and a dead worker is noticed after 10 to 20 seconds.
 */
export const TIMING = {
  submit: 600,
  relay: 450,
  heartbeat: 2000,
  redisCheck: 1000,
  takeover: 1800,
  /** PostgreSQL's standby holds a copy of everything, and replaces it after this long. */
  failover: 2400,
  restart: 4000,
  /** What one bar of the throughput chart covers. */
  bucket: 10_000,
} as const;

/** The app sends slightly more than three workers can handle, up to this many unfinished jobs,
 *  so a few are always waiting in line. */
const MAX_UNFINISHED = 6;
const MAX_DEAD = 5;
const KEEP_FINISHED = 24;
const EXTRA_ATTEMPTS = 3;
export const BUCKETS = 60;
/** Rows of the jobs table in the "break it" demo: every unfinished job, and the last finished ones. */
export const ROWS = MAX_UNFINISHED + 2;

export type JobState = "queued" | "running" | "retrying" | "succeeded" | "dead";

export type Attempt = {
  worker: string;
  startedAt: number;
  endedAt?: number;
  outcome?: "succeeded" | "failed" | "lost";
};

export type Job = {
  id: string;
  type: string;
  queue: Queue;
  payload: Payload;
  error: string;
  state: JobState;
  attempts: Attempt[];
  maxAttempts: number;
  /** How many more attempts will fail. Decided when the job is created; Infinity means it ends up dead. */
  failures: number;
  createdAt: number;
  finishedAt?: number;
  /** Its row in that table. A new job takes over the row of the job that finished longest ago. */
  row: number;
  /** Sent by the visitor. */
  yours?: boolean;
};

export type Worker = { name: string; jobId?: string; elapsed: number; duration: number; finished: number; diedAt?: number };
type Coordinator = { name: string; diedAt?: number };
export type Incident = { id: number; at: number; kind: "hit" | "found" | "ok"; text: string };
export type Bucket = { succeeded: number; failed: number };

export type Sim = {
  work: Work;
  now: number;
  seed: number;
  nextSubmit: number;
  accepted: number;
  finished: number;
  jobs: Job[];
  /** An open job stays in `jobs`, however old it gets. */
  pinned?: string;
  /** Jobs saved in PostgreSQL that the coordinator puts in line once `at` has passed. */
  outbox: { jobId: string; at: number }[];
  redis: string[];
  wipe?: { at: number };
  postgresDownAt?: number;
  workers: Worker[];
  workerCount: number;
  /** Jobs that were on a worker when it died: still marked as running in PostgreSQL. */
  orphans: { jobId: string; worker: string; diedAt: number }[];
  coordinators: [Coordinator, Coordinator];
  leader: 0 | 1 | null;
  leaderLostAt?: number;
  incidents: Incident[];
  incidentCount: number;
  history: Bucket[];
};

export const isWaiting = (job: Job) => job.state === "queued" || job.state === "retrying";
const isUnfinished = (job: Job) => isWaiting(job) || job.state === "running";

/** Jobs that were accepted but are neither finished nor still known. TaskFlow's promise is zero. */
export const lostJobs = (s: Sim) => s.accepted - s.finished - s.jobs.filter((j) => j.state !== "succeeded").length;

export const canKillWorker = (s: Sim) => s.workers.some((w) => w.diedAt === undefined);
const canWipeRedis = (s: Sim) => s.wipe === undefined;

export function stats(s: Sim) {
  const succeeded = s.history.reduce((sum, b) => sum + b.succeeded, 0);
  const failed = s.history.reduce((sum, b) => sum + b.failed, 0);
  const alive = s.workers.filter((w) => w.diedAt === undefined);
  return {
    completed: succeeded,
    failureRate: failed / Math.max(1, succeeded + failed),
    waiting: s.jobs.filter(isWaiting).length,
    workers: alive.length,
    busy: alive.filter((w) => w.jobId).length,
    dead: s.jobs.filter((j) => j.state === "dead").length,
  };
}

/** mulberry32: a tiny seeded random generator, so the same seed always gives the same demo. */
function random(s: Sim): number {
  s.seed = (s.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const copy = (s: Sim): Sim => structuredClone(s);
const findJob = (s: Sim, id?: string) => s.jobs.find((j) => j.id === id);
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function report(s: Sim, kind: Incident["kind"], text: string) {
  s.incidents = [{ id: ++s.incidentCount, at: s.now, kind, text }, ...s.incidents].slice(0, 5);
}

export function createSim(work: Work, seed = 85): Sim {
  const s: Sim = {
    work,
    now: 0,
    seed,
    nextSubmit: 0,
    accepted: 0,
    finished: 0,
    jobs: [],
    outbox: [],
    redis: [],
    workers: [1, 2, 3].map((n) => ({ name: `worker-${n}`, elapsed: 0, duration: 0, finished: 0 })),
    workerCount: 3,
    orphans: [],
    coordinators: [{ name: "coordinator-a" }, { name: "coordinator-b" }],
    leader: 0,
    incidents: [],
    incidentCount: 0,
    history: [],
  };
  s.history = Array.from({ length: BUCKETS }, (_, i) => ({
    succeeded: Math.round(11 + 2.5 * Math.sin(i / 5) + random(s) * 3),
    failed: random(s) < 0.45 ? 1 + Math.floor(random(s) * 2.2) : 0,
  }));
  // Start in the middle of the action instead of with an empty screen.
  for (let t = 0; t < 95_000; t += 100) advance(s, 100);
  return s;
}

export function step(previous: Sim, dt: number): Sim {
  const s = copy(previous);
  advance(s, dt);
  return s;
}

function advance(s: Sim, dt: number) {
  const bucket = Math.floor(s.now / TIMING.bucket);
  s.now += dt;
  if (Math.floor(s.now / TIMING.bucket) > bucket) s.history = [...s.history.slice(1), { succeeded: 0, failed: 0 }];
  restartProcesses(s);
  promoteStandby(s);
  if (s.postgresDownAt === undefined) {
    submitJobs(s);
    electLeader(s);
    if (s.leader !== null) {
      rebuildRedis(s);
      recoverOrphans(s);
      relayOutbox(s);
    }
  }
  runWorkers(s, dt);
  forgetOldJobs(s);
}

/** Until the standby takes over nothing can be saved: apps try again, and workers hold on to their results. */
function promoteStandby(s: Sim) {
  if (s.postgresDownAt === undefined || s.now - s.postgresDownAt < TIMING.failover) return;
  s.postgresDownAt = undefined;
  report(s, "ok", "The standby took over with a copy of every job. New jobs are accepted again.");
}

/** The app sends a job. It is saved together with a note to queue it, whatever else is broken. */
function submitJobs(s: Sim) {
  if (s.now < s.nextSubmit) return;
  s.nextSubmit = s.now + TIMING.submit * (0.7 + random(s) * 0.6);
  if (s.jobs.filter(isUnfinished).length >= MAX_UNFINISHED) return;

  // In the crash demo, jobs only fail when the visitor breaks something.
  const luck = s.work === "crash" ? 1 : random(s);
  const doomed = luck < 0.04 && s.jobs.filter((j) => j.failures === Infinity).length < MAX_DEAD;
  createJob(s, doomed ? Infinity : luck < 0.14 ? 1 : 0);
}

function createJob(s: Sim, failures: number): Job {
  let id: string;
  do id = Math.floor(0x1000 + random(s) * 0xefff).toString(16);
  while (findJob(s, id));

  const kinds = jobsFor(s.work);
  const { type, queue, error, payload } = kinds[Math.floor(random(s) * kinds.length)];
  const job: Job = {
    id,
    type,
    queue,
    error,
    payload: payload(100 + Math.floor(random(s) * 900)),
    state: "queued",
    attempts: [],
    maxAttempts: failures === Infinity ? 3 : 5,
    failures,
    createdAt: s.now,
    row: freeRow(s),
  };
  s.jobs.push(job);
  s.outbox.push({ jobId: id, at: s.now + TIMING.relay });
  s.accepted++;
  return job;
}

function freeRow(s: Sim): number {
  const freeSince = Array.from({ length: ROWS }, (_, row) => {
    const job = s.jobs.findLast((j) => j.row === row);
    return job ? (job.finishedAt ?? Infinity) : 0;
  });
  return freeSince.indexOf(Math.min(...freeSince));
}

/** Whatever supervises the containers starts killed processes again. A worker returns under a new name. */
function restartProcesses(s: Sim) {
  const due = (p: Worker | Coordinator) => p.diedAt !== undefined && s.now - p.diedAt >= TIMING.restart;
  for (const w of s.workers.filter(due)) Object.assign(w, { name: `worker-${++s.workerCount}`, finished: 0, diedAt: undefined });
  for (const c of s.coordinators.filter(due)) c.diedAt = undefined;
}

function electLeader(s: Sim) {
  if (s.leader !== null || s.now - (s.leaderLostAt ?? 0) < TIMING.takeover) return;
  const next = s.coordinators.findIndex((c) => c.diedAt === undefined);
  if (next === -1) return;
  s.leader = next as 0 | 1;
  const waiting = s.outbox.length;
  report(
    s,
    "ok",
    `${s.coordinators[next].name} took over as leader` +
      (waiting ? ` and is queueing the ${plural(waiting, "job")} saved in the meantime.` : ". No job had to wait."),
  );
}

/** Jobs that should be in line but aren't, because Redis was wiped. */
export function missingFromLine(s: Sim): Job[] {
  const known = new Set([...s.redis, ...s.outbox.map((o) => o.jobId)]);
  return s.jobs.filter((j) => isWaiting(j) && !known.has(j.id));
}

/** Redis came back empty: every waiting job is put in line again from PostgreSQL. */
function rebuildRedis(s: Sim) {
  if (!s.wipe || s.now - s.wipe.at < TIMING.redisCheck) return;
  const missing = missingFromLine(s);
  s.redis.unshift(...missing.map((j) => j.id));
  s.wipe = undefined;
  report(
    s,
    "ok",
    missing.length
      ? `The coordinator noticed and put ${plural(missing.length, "job")} back in line from PostgreSQL.`
      : "The coordinator noticed and checked PostgreSQL. No job was missing.",
  );
}

/** A worker's heartbeat stopped: its attempt is lost, and the job goes back in line. */
function recoverOrphans(s: Sim) {
  const expired = s.orphans.filter((o) => s.now - o.diedAt >= TIMING.heartbeat);
  s.orphans = s.orphans.filter((o) => !expired.includes(o));
  for (const o of expired) {
    const job = findJob(s, o.jobId)!;
    endAttempt(s, job, "lost");
    report(
      s,
      "found",
      job.state === "dead"
        ? `No heartbeat from ${o.worker}. Job ${job.id} was out of attempts, so it is in the dead letter.`
        : `No heartbeat from ${o.worker}. The coordinator put job ${job.id} back in line.`,
    );
  }
}

function relayOutbox(s: Sim) {
  const ready = s.outbox.filter((o) => s.now >= o.at);
  s.outbox = s.outbox.filter((o) => !ready.includes(o));
  s.redis.push(...ready.map((o) => o.jobId));
}

/** Records how an attempt ended, and decides what happens to the job. */
function endAttempt(s: Sim, job: Job, outcome: NonNullable<Attempt["outcome"]>) {
  Object.assign(job.attempts.at(-1)!, { endedAt: s.now, outcome } satisfies Partial<Attempt>);

  if (outcome === "succeeded") {
    Object.assign(job, { state: "succeeded", finishedAt: s.now } satisfies Partial<Job>);
    s.finished++;
    s.history.at(-1)!.succeeded++;
    return;
  }

  s.history.at(-1)!.failed++;
  if (job.attempts.length >= job.maxAttempts) {
    Object.assign(job, { state: "dead", finishedAt: s.now } satisfies Partial<Job>);
    return;
  }
  job.state = "retrying";
  // A failed job waits before its next try. A job lost in a crash goes back in line at once.
  const wait = outcome === "failed" ? random(s) * longestWait(job.attempts.length) : 0;
  s.outbox.push({ jobId: job.id, at: s.now + TIMING.relay + wait });
}

function runWorkers(s: Sim, dt: number) {
  for (const w of s.workers) {
    if (w.diedAt !== undefined) continue;

    const job = findJob(s, w.jobId);
    if (job) {
      w.elapsed += dt;
      if (w.elapsed < w.duration || s.postgresDownAt !== undefined) continue;
      const fails = job.failures > 0;
      if (fails) job.failures--;
      endAttempt(s, job, fails ? "failed" : "succeeded");
      if (!fails) w.finished++;
      if (!fails && job.attempts.some((a) => a.outcome === "lost")) {
        report(s, "ok", `${w.name} finished job ${job.id} on attempt ${job.attempts.length}. Nothing was lost.`);
      }
      w.jobId = undefined;
    }

    if (s.postgresDownAt === undefined) claimNext(s, w);
  }
}

/** PostgreSQL only hands out jobs that are still waiting. */
function claimNext(s: Sim, w: Worker) {
  while (!w.jobId && s.redis.length) {
    const waiting = QUEUES.filter((queue) => s.redis.some((id) => findJob(s, id)?.queue === queue));
    const queue = waiting.length ? pickQueue(waiting, random(s)) : undefined;
    const index = Math.max(0, s.redis.findIndex((id) => findJob(s, id)?.queue === queue));
    const [id] = s.redis.splice(index, 1);
    const job = findJob(s, id);
    if (!job || !isWaiting(job)) continue;
    job.state = "running";
    job.attempts.push({ worker: w.name, startedAt: s.now });
    Object.assign(w, { jobId: id, elapsed: 0, duration: 1700 + random(s) * 1000 } satisfies Partial<Worker>);
  }
}

function forgetOldJobs(s: Sim) {
  const old = s.jobs
    .filter((j) => j.state === "succeeded" && j.id !== s.pinned)
    .sort((a, b) => b.finishedAt! - a.finishedAt!)
    .slice(KEEP_FINISHED);
  if (old.length) s.jobs = s.jobs.filter((j) => !old.includes(j));
}

/** Keeps a job around while the visitor is looking at it. */
export const pin = (s: Sim, id?: string): Sim => ({ ...s, pinned: id });

export function sendJob(previous: Sim): Sim {
  const s = copy(previous);
  const job = createJob(s, 0);
  job.yours = true;
  report(s, "ok", `Your job ${job.id} (${job.type}) was accepted and saved.`);
  return s;
}

/** Gives dead jobs a few more attempts. Whatever broke them has been fixed by now. */
export function replay(previous: Sim, ids: string[]): Sim {
  const s = copy(previous);
  const jobs = s.jobs.filter((j) => j.state === "dead" && ids.includes(j.id));
  if (!jobs.length) return previous;
  for (const job of jobs) {
    Object.assign(job, { state: "queued", failures: 0, maxAttempts: job.attempts.length + EXTRA_ATTEMPTS, finishedAt: undefined } satisfies Partial<Job>);
    s.outbox.push({ jobId: job.id, at: s.now + TIMING.relay });
  }
  report(s, "ok", jobs.length === 1 ? `Job ${jobs[0].id} is back in line.` : `${jobs.length} jobs are back in line.`);
  return s;
}

/** Kills a worker: the one named, or else one in the middle of a job. */
export function killWorker(previous: Sim, name?: string): Sim {
  const s = copy(previous);
  const alive = s.workers.filter((w) => w.diedAt === undefined && (!name || w.name === name));
  if (!alive.length) return previous;
  const remaining = (w: Worker) => (w.jobId ? 1 - w.elapsed / w.duration : -1);
  const w = alive.reduce((a, b) => (remaining(b) > remaining(a) ? b : a));
  if (w.jobId) {
    s.orphans.push({ jobId: w.jobId, worker: w.name, diedAt: s.now });
    report(s, "hit", `You killed ${w.name} in the middle of job ${w.jobId}. PostgreSQL still has the job.`);
  } else {
    report(s, "hit", `You killed ${w.name}. It was between jobs, so nothing was interrupted.`);
  }
  Object.assign(w, { diedAt: s.now, jobId: undefined, elapsed: 0 } satisfies Partial<Worker>);
  return s;
}

/** Empties Redis. Running jobs aren't affected; waiting ones lose their place in line. */
export function wipeRedis(previous: Sim): Sim {
  if (!canWipeRedis(previous)) return previous;
  const s = copy(previous);
  const missing = s.redis.length;
  s.redis = [];
  s.wipe = { at: s.now };
  report(
    s,
    "hit",
    missing
      ? `You wiped Redis. ${plural(missing, "waiting job")} vanished from the line, but not from PostgreSQL.`
      : "You wiped Redis. No job was waiting in line at that moment.",
  );
  return s;
}

/** Stops PostgreSQL, the one place that knows every job. */
export function killPostgres(previous: Sim): Sim {
  if (previous.postgresDownAt !== undefined) return previous;
  const s = copy(previous);
  s.postgresDownAt = s.now;
  report(s, "hit", "You switched off PostgreSQL. Nothing can be saved until its standby takes over.");
  return s;
}

/**
 * Stops a coordinator: the one named, or else the leader. Until the standby takes over, nobody
 * queues or recovers jobs. With both down, the first one that is back does.
 */
export function killCoordinator(previous: Sim, name?: string): Sim {
  const index = previous.coordinators.findIndex((c, i) => c.diedAt === undefined && (name ? c.name === name : i === previous.leader));
  if (index === -1) return previous;
  const s = copy(previous);
  const coordinator = s.coordinators[index];
  coordinator.diedAt = s.now;
  if (index === s.leader) {
    s.leader = null;
    s.leaderLostAt = s.now;
    report(s, "hit", `You stopped ${coordinator.name}, the leader. New jobs are still being saved in PostgreSQL.`);
  } else {
    const carriesOn = s.leader === null ? "New jobs are saved, and wait until one of the two is back." : "The leader carries on without it.";
    report(s, "hit", `You stopped ${coordinator.name}, the standby. ${carriesOn}`);
  }
  return s;
}
