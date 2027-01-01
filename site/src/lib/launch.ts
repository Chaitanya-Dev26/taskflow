/**
 * The day TaskFlow launches. Change it here, and the launch page follows.
 * At 10:00 UTC it is the same day almost everywhere on earth, so everyone sees the right date.
 */
export const LAUNCH = new Date("2027-03-01T10:00:00Z");

/** Such as "1 March". */
export const LAUNCH_DAY = LAUNCH.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export type TimeLeft = { days: number; hours: number; minutes: number; seconds: number };

/** What the countdown shows at this moment, given in seconds since 1970. Undefined from the launch on. */
export function timeLeft(now: number): TimeLeft | undefined {
  const left = LAUNCH.getTime() / 1000 - now;
  if (left <= 0) return undefined;
  return {
    days: Math.floor(left / DAY),
    hours: Math.floor((left % DAY) / HOUR),
    minutes: Math.floor((left % HOUR) / MINUTE),
    seconds: left % MINUTE,
  };
}
