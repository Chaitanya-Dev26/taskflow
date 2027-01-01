import type { JobDetail, JobRow } from "../db/jobs.js";
import type { FailureGroup } from "../db/overview.js";
import type { ScheduleRow } from "../db/schedules.js";

/*
 * What an AI agent gets to see. Agents pay for every word they read, and Claude Code doesn't show an answer of
 * more than 50,000 characters. So every text has a limit, and empty fields are left out.
 */

/** Cuts a long text in the middle, because the last line of an error often says what is wrong. */
export function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const half = Math.floor(max / 2);
  return `${text.slice(0, half)} … (cut) … ${text.slice(-half)}`;
}

/** Short data stays as it is. Long data becomes a shortened text. */
function shortenJson(value: unknown, max: number): unknown {
  const text = JSON.stringify(value) ?? "null";
  return text.length > max ? shorten(text, max) : value;
}

export const failureView = (group: FailureGroup, lastSuccess: Date | undefined) => ({
  ...group,
  newest_error: group.newest_error ? shorten(group.newest_error, 300) : undefined,
  newest_keys: group.newest_keys ?? undefined,
  last_success_at: lastSuccess,
});

/** A job in a list. */
export const jobSummary = (job: JobRow, maxError = 200) => ({
  id: job.id,
  type: job.type,
  // The SDK makes up a key when the app gives none. Such a key says nothing about the job.
  key: job.idempotency_key?.startsWith("sdk:") ? undefined : (job.idempotency_key ?? undefined),
  state: job.state,
  tries: job.attempts,
  last_error: job.last_error ? shorten(job.last_error, maxError) : undefined,
  created_at: job.created_at,
  finished_at: job.finished_at ?? undefined,
  next_run_at: job.state === "scheduled" || job.state === "retrying" ? job.run_at : undefined,
});

/** Everything about one job, except addresses and keys, which an agent doesn't need. */
export const jobDetails = (job: JobDetail) => ({
  ...jobSummary(job, 1000),
  queue: job.queue,
  max_tries: job.max_attempts ?? undefined,
  payload: shortenJson(job.payload, 4000),
  result: job.result === null ? undefined : shortenJson(job.result, 4000),
  last_tries: job.attempts_detail.slice(-10).map((a) => ({
    try: a.attempt_no,
    outcome: a.outcome ?? "running",
    error: a.error ? shorten(a.error, 300) : undefined,
    started_at: a.started_at,
    duration_ms: a.duration_ms ?? undefined,
  })),
  log: job.logs
    .slice(-30)
    .map((line) => `${line.ts.toISOString()} try ${line.attempt_no} ${line.level}: ${shorten(line.message, 500)}`),
});

/** A time as people in this time zone read it, such as "2027-01-04 09:00:00 GMT+05:30". */
export const localTime = (time: Date, timeZone: string) =>
  time.toLocaleString("sv-SE", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "longOffset",
  });

export const scheduleView = (schedule: ScheduleRow) => ({
  name: schedule.name,
  job_type: schedule.job_type,
  cron: schedule.cron_expr,
  timezone: schedule.timezone,
  payload: shortenJson(schedule.payload, 200),
  enabled: schedule.enabled,
  next_run_at: schedule.next_run_at ? localTime(schedule.next_run_at, schedule.timezone) : undefined,
  last_run_at: schedule.last_run_at ? localTime(schedule.last_run_at, schedule.timezone) : undefined,
  last_job_id: schedule.last_job_id ?? undefined,
});
