"use client";

import { useSeconds } from "@/lib/hooks";
import { LAUNCH_DAY, timeLeft, type TimeLeft } from "@/lib/launch";
import { ButtonLink } from "../ui/button";
import { Crosses, Frame } from "../ui/layout";
import { Opening } from "../ui/opening";
import { Digits } from "./digits";

const UNITS = ["days", "hours", "minutes", "seconds"] as const;

export function Launch() {
  const now = useSeconds();
  const left = now === undefined ? undefined : timeLeft(now);
  const launched = now !== undefined && !left;
  return (
    <>
      <Opening
        title={["Launching", launched ? "soon." : `${LAUNCH_DAY}.`]}
        text="Accounts open with the launch. Until then, you can try the dashboard with sample data."
        buttons={
          <>
            <ButtonLink href="/demo" variant="primary">
              Try the demo
            </ButtonLink>
            <ButtonLink href="/docs">Read the docs</ButtonLink>
          </>
        }
      />
      {!launched && <Countdown left={left} />}
    </>
  );
}

const Countdown = ({ left }: { left?: TimeLeft }) => (
  <section aria-label="Countdown" className="border-t">
    <Frame>
      <Crosses />
      <div role="timer" aria-label="Time until the launch" className="grid grid-cols-[repeat(4,auto)]">
        {UNITS.map((unit) => (
          <div key={unit} className="border-l px-2.5 py-8 first:border-l-0 first:pl-5 last:pr-5 sm:px-4 sm:py-11 sm:first:pl-10 sm:last:pr-10 lg:px-6 lg:py-14 xl:px-10">
            <Digits value={left?.[unit]} className="h-[min(9.8vw,7rem)] max-w-full" />
            <p className="label mt-5 text-subtle sm:mt-8">
              <span className="sr-only">{left?.[unit]} </span>
              {unit}
            </p>
          </div>
        ))}
      </div>
    </Frame>
  </section>
);
