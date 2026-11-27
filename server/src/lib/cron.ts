import { CronExpressionParser } from "cron-parser";

export class CronError extends Error {}

export function assertTimezone(tz: string): void {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    throw new CronError(`Unknown timezone "${tz}"`);
  }
}

/** Next `count` fire times strictly after `after`, in the given IANA timezone. */
export function nextRuns(expr: string, tz: string, after: Date, count = 1): Date[] {
  assertTimezone(tz);
  let it;
  try {
    it = CronExpressionParser.parse(expr, { currentDate: after, tz });
  } catch (err) {
    throw new CronError(`Invalid cron expression "${expr}": ${(err as Error).message}`);
  }
  const out: Date[] = [];
  for (let i = 0; i < count; i++) out.push(it.next().toDate());
  return out;
}

export function nextRun(expr: string, tz: string, after: Date): Date {
  return nextRuns(expr, tz, after, 1)[0]!;
}
