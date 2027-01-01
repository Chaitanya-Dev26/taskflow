import { z } from "zod";
import { HttpError } from "../api/errors.js";
import { CreateScheduleBody, JOB_TYPE } from "../api/schemas.js";
import type { JobRow } from "../db/jobs.js";
import { nextRuns } from "../lib/cron.js";
import type { AddTool, McpDeps } from "./server.js";
import { localTime, scheduleView } from "./views.js";

const MAX_SCHEDULES = 50;
/** The most tries a schedule can have. */
const MAX_TRIES = 25;

const { name: NAME, cron_expr: CRON, timezone: TIMEZONE, payload: PAYLOAD } = CreateScheduleBody.shape;

export function addScheduleTools(add: AddTool, { jobs, schedules }: McpDeps): void {
  add("list_schedules", {
    title: "See the schedules",
    description: "Shows the jobs that run again and again, and when they run next.",
    effect: "reads",
    input: z.strictObject({}),
    run: async () => {
      const all = await schedules.list();
      return { schedules: all.slice(0, MAX_SCHEDULES).map(scheduleView), total: all.length };
    },
  });

  add("create_schedule", {
    title: "Create a schedule",
    description:
      "Runs a job again and again at the times of a cron expression. The app must have run this job before. " +
      "Ask the user for the time zone if it isn't clear.",
    effect: "adds",
    input: z.strictObject({
      name: NAME.describe("A new name, such as weekly-sales-report"),
      job_type: JOB_TYPE.describe("The job's exact name, as list_jobs shows it"),
      cron: CRON.describe('Such as "0 9 * * 1" for every Monday at 09:00'),
      timezone: TIMEZONE.describe("Such as Asia/Kolkata"),
      payload: PAYLOAD.describe("The data each job gets"),
    }),
    run: async ({ name, job_type, cron, timezone, payload }) => {
      const [last, ...older] = (await jobs.list({ type: job_type }, 20)).items;
      if (!last) {
        const message = `No job called ${job_type} has run yet, so TaskFlow doesn't know where to run it. `;
        throw new HttpError(404, "not_found", `${message}Search for its name with list_jobs, or run it once from the app first`);
      }
      await schedules.create({ name, job_type, cron_expr: cron, timezone, payload, enabled: true, ...settingsOf(last, older) });
      return { created: name, next_runs: nextRuns(cron, timezone, new Date(), 3).map((time) => localTime(time, timezone)) };
    },
  });

  add("delete_schedule", {
    title: "Delete a schedule",
    description: "Stops a schedule for good. Jobs that it already started keep running.",
    effect: "can't be undone",
    input: z.strictObject({ name: NAME.describe("As list_schedules shows it") }),
    run: async ({ name }) => {
      const schedule = (await schedules.list()).find((s) => s.name === name);
      if (!schedule) throw new HttpError(404, "not_found", `There is no schedule called "${name}"`);
      await schedules.delete(schedule.id);
      return { deleted: scheduleView(schedule) };
    },
  });
}

/**
 * How the app runs this job, so that a schedule runs it the same way. An app that receives its jobs over HTTP
 * sends its address and limits with every job. Every replay gives a job one more try, so the lowest number of
 * the recent jobs is the one the app asked for.
 */
function settingsOf(last: JobRow, older: JobRow[]) {
  const { queue, target_url, timeout_s } = last;
  if (!target_url) return { queue };
  const tries = [last, ...older].flatMap((job) => job.max_attempts ?? []);
  return { queue, target_url, timeout_s, max_attempts: tries.length > 0 ? Math.min(MAX_TRIES, ...tries) : null };
}
