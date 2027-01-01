/** The schedules offered in the cron demo: their cron expressions and when they run next. */

export const REPEATS = {
  hourly: "Every hour",
  daily: "Every day",
  weekdays: "Every weekday",
  mondays: "Every Monday",
  monthly: "First of the month",
} as const;
export type Repeat = keyof typeof REPEATS;

export type Schedule = { repeat: Repeat; hour: number; timeZone: string };

export function cron({ repeat, hour }: Pick<Schedule, "repeat" | "hour">): string {
  const day = { hourly: "", daily: "* * *", weekdays: "* * 1-5", mondays: "* * 1", monthly: "1 * *" }[repeat];
  return repeat === "hourly" ? "0 * * * *" : `0 ${hour} ${day}`;
}

const HOUR = 3_600_000;

/** What the clock on the wall shows in a time zone, written as if it were UTC. */
function wallClock(instant: number, timeZone: string): Date {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return new Date(Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second")));
}

/** The moment a wall clock in this time zone shows the given time. Daylight saving is taken into account. */
function instantOf(wall: number, timeZone: string): number {
  let guess = wall;
  for (let i = 0; i < 2; i++) guess += wall - wallClock(guess, timeZone).getTime();
  return guess;
}

const RUNS_ON: Record<Exclude<Repeat, "hourly">, (day: Date) => boolean> = {
  daily: () => true,
  weekdays: (day) => day.getUTCDay() >= 1 && day.getUTCDay() <= 5,
  mondays: (day) => day.getUTCDay() === 1,
  monthly: (day) => day.getUTCDate() === 1,
};

/** The next `count` moments this schedule fires after `after`. */
export function nextRuns({ repeat, hour, timeZone }: Schedule, after: number, count: number): number[] {
  const runs: number[] = [];
  const now = wallClock(after, timeZone);

  if (repeat === "hourly") {
    const sinceFullHour = (now.getUTCMinutes() * 60 + now.getUTCSeconds()) * 1000 + (after % 1000);
    for (let i = 1; i <= count; i++) runs.push(after - sinceFullHour + i * HOUR);
    return runs;
  }

  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  for (let i = 0; runs.length < count; i++) {
    const day = today + i * 24 * HOUR;
    if (!RUNS_ON[repeat](new Date(day))) continue;
    const run = instantOf(day + hour * HOUR, timeZone);
    if (run > after) runs.push(run);
  }
  return runs;
}
