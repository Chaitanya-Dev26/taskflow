"use client";

import { cron, nextRuns, REPEATS, type Repeat, type Schedule } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { controlLabel, FeatureCard, selectLook } from "./card";

const ZONES = ["America/New_York", "America/Los_Angeles", "America/Sao_Paulo", "Europe/London", "Europe/Berlin", "Asia/Kolkata", "Asia/Tokyo", "Australia/Sydney", "UTC"];
const DAY = 86_400_000;
const WEEKS = 5;
const SHOWN = 3;

/** The minute the page was opened. The server can't know it, so there it is empty. */
let opened: number | undefined;
const useOpenedAt = () => useSyncExternalStore(() => () => {}, () => (opened ??= Date.now()), () => undefined);

const zoneName = (zone: string) => zone.split("/").at(-1)!.replace("_", " ");
const dayIn = (timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, dateStyle: "short" });

export function SchedulesCard({ className }: { className?: string }) {
  const [schedule, setSchedule] = useState<Schedule>({ repeat: "weekdays", hour: 9, timeZone: "Europe/London" });
  const now = useOpenedAt();
  const change = (part: Partial<Schedule>) => setSchedule({ ...schedule, ...part });

  return (
    <FeatureCard
      id="schedules"
      title="Jobs on a clock"
      text="Daily reports, monthly invoices, hourly clean-ups. Set the time once. Every time zone works, summer time included."
      className={className}
    >
      <div className="grid grid-cols-2 gap-2.5">
        <Choice label="Repeat" value={schedule.repeat} onChange={(repeat) => change({ repeat: repeat as Repeat })} className="col-span-2">
          {Object.entries(REPEATS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Choice>
        <Choice label="At" value={schedule.hour} disabled={schedule.repeat === "hourly"} onChange={(hour) => change({ hour: Number(hour) })}>
          {Array.from({ length: 24 }, (_, hour) => (
            <option key={hour} value={hour}>
              {String(hour).padStart(2, "0")}:00
            </option>
          ))}
        </Choice>
        <Choice label="Time zone" value={schedule.timeZone} onChange={(timeZone) => change({ timeZone })}>
          {ZONES.map((zone) => (
            <option key={zone} value={zone}>
              {zoneName(zone)}
            </option>
          ))}
        </Choice>
      </div>
      <div className="mt-6 grid flex-1 grid-cols-[auto_1fr] items-center gap-6 border-t pt-6 sm:gap-8">
        <Calendar schedule={schedule} now={now} />
        <NextRuns schedule={schedule} now={now} />
      </div>
    </FeatureCard>
  );
}

function Choice({
  label,
  value,
  onChange,
  disabled,
  className,
  children,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={className}>
      <span className={cn(controlLabel, "mb-1.5 block")}>{label}</span>
      <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={cn(selectLook, "disabled:opacity-40")}>
        {children}
      </select>
    </label>
  );
}

type Shown = { schedule: Schedule; now: number | undefined };

/** The next five weeks, from Monday. Days on which the job runs are lit. */
function Calendar({ schedule, now }: Shown) {
  const { repeat, timeZone } = schedule;
  const day = dayIn(timeZone);
  const today = now && Date.parse(day.format(now));
  const monday = today && today - ((new Date(today).getUTCDay() + 6) % 7) * DAY;
  // An hourly job runs every day, which is the same picture as a daily one.
  const runs = new Set(now ? nextRuns(repeat === "hourly" ? { ...schedule, repeat: "daily" } : schedule, now, WEEKS * 7).map((run) => Date.parse(day.format(run))) : []);
  if (repeat === "hourly" && today) runs.add(today);

  return (
    <div aria-hidden className="grid grid-cols-7 gap-1 text-center text-[10px] text-subtle sm:gap-1.5">
      {"MTWTFSS".split("").map((letter, i) => (
        <span key={i}>{letter}</span>
      ))}
      {Array.from({ length: WEEKS * 7 }, (_, i) => {
        const date = monday && monday + i * DAY;
        return (
          <span
            key={i}
            className={cn(
              "size-[18px] rounded-[5px] border transition-colors duration-300 sm:size-6 sm:rounded-md",
              date && runs.has(date) ? "border-foreground bg-foreground" : "bg-background",
              date && date === today && "ring-2 ring-border-strong ring-offset-2 ring-offset-[#090909]",
            )}
          />
        );
      })}
    </div>
  );
}

function NextRuns({ schedule, now }: Shown) {
  const format = new Intl.DateTimeFormat("en-GB", { timeZone: schedule.timeZone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <div className="min-w-0">
      <span className={controlLabel}>As cron</span>
      <code className="mt-1 block font-mono text-[15px] whitespace-nowrap">{cron(schedule)}</code>
      <span className={cn(controlLabel, "mt-4 block")}>Next runs</span>
      <ul className="mt-1 h-[4.5rem] text-[13px] leading-6 whitespace-nowrap tabular-nums">
        {now && nextRuns(schedule, now, SHOWN).map((run) => <li key={run}>{format.format(run)}</li>)}
      </ul>
    </div>
  );
}
