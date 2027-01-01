import { z } from "zod";
import { HttpError } from "../api/errors.js";
import { JOB_STATES, JOB_TYPE } from "../api/schemas.js";
import type { JobsRepo } from "../db/jobs.js";
import { getOverview } from "../db/overview.js";
import { QUEUES } from "../redis/keys.js";
import type { AddTool, McpDeps } from "./server.js";
import { failureView, jobDetails, jobSummary } from "./views.js";

/** The most types or groups of failures in an overview. */
const MAX_GROUPS = 20;
const MAX_REPLAY = 1000;

const HOURS = z.number().int().min(1).max(365 * 24);
const TEXT = z.string().min(1).max(200);
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);

export function addJobTools(add: AddTool, { jobs, db }: McpDeps): void {
  add("get_overview", {
    title: "See how everything is doing",
    description:
      "Shows which jobs worked, which failed and why, how many wait in each queue, and whether workers are running. " +
      'Start here for questions like "What failed today?", "How many emails went out?" or "Why is nothing running?"',
    effect: "reads",
    input: z.strictObject({ hours: HOURS.default(24).describe("How far back to look") }),
    run: async ({ hours }) => {
      const { succeeded, failures, queues, unhandled, workers } = await getOverview(db, hoursAgo(hours), MAX_GROUPS + 1);
      const lastSuccess = new Map(succeeded.map(({ type, last_at }) => [type, last_at]));
      return {
        now_utc: new Date(),
        succeeded: succeeded.slice(0, MAX_GROUPS),
        failures: failures.slice(0, MAX_GROUPS).map((group) => failureView(group, lastSuccess.get(group.type))),
        more_failures: failures.length > MAX_GROUPS,
        no_worker_can_run: unhandled,
        workers,
        queues: queues.map(({ name, paused, counts: { dead: _allTime, ...counts }, oldest_waiting_s }) => ({
          name,
          paused,
          ...counts,
          longest_wait_s: oldest_waiting_s === null ? undefined : Math.round(oldest_waiting_s),
        })),
      };
    },
  });

  add("list_jobs", {
    title: "Find jobs",
    description: "Finds jobs, newest first. All filters can be combined. get_job shows the details of one.",
    effect: "reads",
    input: z.strictObject({
      state: z
        .enum(JOB_STATES)
        .optional()
        .describe('"dead" failed for good, "retrying" failed and is tried again, "scheduled" waits for its time'),
      type: JOB_TYPE.optional().describe("The job's exact name, such as create_invoice"),
      search: TEXT.optional().describe("Words from the job's name, key or data, such as an order number or an email address"),
      error: TEXT.optional().describe("Text in the last error"),
      hours: HOURS.optional().describe("Leaves out jobs that finished longer ago than this"),
      queue: z.enum(QUEUES).optional(),
      limit: z.number().int().min(1).max(50).default(20),
      cursor: z.string().max(80).optional().describe("next_cursor of the page before"),
    }),
    run: async ({ limit, cursor, hours, ...filter }) => {
      const finishedAfter = hours === undefined ? undefined : hoursAgo(hours);
      const page = await jobs.list({ ...filter, finishedAfter }, limit, cursor);
      return { jobs: page.items.map((job) => jobSummary(job)), next_cursor: page.nextCursor ?? undefined };
    },
  });

  add("get_job", {
    title: "Read one job",
    description: "Shows a job's data, its last tries with their errors, the end of its log, and its result.",
    effect: "reads",
    input: z.strictObject({ id: z.uuid() }),
    run: async ({ id }) => {
      const job = await jobs.get(id);
      if (!job) throw new HttpError(404, "not_found", `There is no job ${id}`);
      return jobDetails(job);
    },
  });

  add("replay_jobs", {
    title: "Run failed jobs again",
    description:
      "Runs dead jobs again, one more try each. Give their ids, or a type and how many hours to look back. " +
      "This really runs them, so a card can be charged or a message sent twice: only do it when the user wants it. " +
      "They run in the background, so look at them with list_jobs a moment later.",
    effect: "can't be undone",
    input: z.strictObject({
      ids: z.array(z.uuid()).min(1).max(100).optional().describe("Exactly these jobs"),
      type: JOB_TYPE.optional().describe("All dead jobs with this name"),
      hours: HOURS.optional().describe("Needed with type: only jobs that failed in the last hours"),
      error: TEXT.optional().describe("With type: only jobs with this text in their last error"),
    }),
    run: async ({ ids, type, hours, error }) => {
      if (ids && !type && !hours && !error) return replayByIds(jobs, [...new Set(ids)]);
      if (!ids && type && hours) {
        const filter = { type, error, finishedAfter: hoursAgo(hours) };
        const replayed = await jobs.replayDead(filter, MAX_REPLAY, 1);
        return { replayed: replayed.length, left: await jobs.count({ ...filter, state: "dead" }) };
      }
      throw new HttpError(400, "validation_error", "Give either ids, or type together with hours");
    },
  });
}

/** Jobs that aren't dead are left alone and reported with their state. */
async function replayByIds(jobs: JobsRepo, ids: string[]) {
  const replayed = new Set(await jobs.replayDead({ ids }, ids.length, 1));
  const skipped = ids.filter((id) => !replayed.has(id));
  if (skipped.length === 0) return { replayed: replayed.size };
  const states = new Map((await jobs.list({ ids: skipped }, skipped.length)).items.map((job) => [job.id, job.state]));
  return { replayed: replayed.size, skipped: skipped.map((id) => ({ id, state: states.get(id) ?? "not found" })) };
}
