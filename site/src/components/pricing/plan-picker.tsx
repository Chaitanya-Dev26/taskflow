"use client";

import { cn } from "@/lib/utils";
import { Check } from "lucide-react";
import { useState } from "react";
import { ButtonLink } from "../ui/button";
import { Crosses, Frame } from "../ui/layout";
import { DETAILS, planFor, PLANS, STOPS, type Plan } from "./plans";
import "./slider.css";

/** Move the slider, and the plan that fits lights up. */
export function PlanPicker() {
  const [stop, setStop] = useState(3);
  const jobs = STOPS[stop];
  const fitting = planFor(jobs);

  return (
    <section aria-label="Plans" className="border-t">
      <Frame>
        <Crosses />
        <div className="grid items-center gap-x-14 gap-y-7 px-5 py-9 sm:px-10 md:grid-cols-[18rem_1fr]">
          <label htmlFor="jobs">
            <span className="text-[13px] text-subtle">Jobs a month</span>
            <span className="mt-1.5 block font-display text-[2.5rem] leading-none tracking-[-0.045em] tabular-nums">{jobs.toLocaleString("en")}</span>
          </label>
          <input
            id="jobs"
            type="range"
            min={0}
            max={STOPS.length - 1}
            value={stop}
            onChange={(e) => setStop(Number(e.target.value))}
            aria-valuetext={`${jobs.toLocaleString("en")} jobs a month, fits ${fitting}`}
            className="slider"
            style={{ "--filled": `${(stop / (STOPS.length - 1)) * 100}%` } as React.CSSProperties}
          />
        </div>
        <ul className="grid gap-px border-t bg-border sm:grid-cols-2 xl:grid-cols-4">
          {PLANS.map((plan) => (
            <PlanCard key={plan} plan={plan} lit={plan === fitting} />
          ))}
        </ul>
      </Frame>
    </section>
  );
}

function PlanCard({ plan, lit }: { plan: Plan; lit: boolean }) {
  const { price, per, text, points, button } = DETAILS[plan];
  return (
    <li className={cn("flex flex-col px-5 py-8 transition-colors duration-300 sm:px-10 sm:py-10", lit ? "bg-foreground text-background" : "bg-background")}>
      <h2 className="text-[15px] font-medium">{plan}</h2>
      <p className="mt-8 flex items-baseline gap-2">
        <span className="font-display text-[2.75rem] leading-none tracking-[-0.05em]">{price}</span>
        {per && <span className={cn("text-sm", lit ? "text-[#555]" : "text-subtle")}>{per}</span>}
      </p>
      <p className={cn("mt-4 text-[15px]", lit ? "text-[#444]" : "text-muted-foreground")}>{text}</p>
      <ul className={cn("mt-8 mb-10 grid gap-3 text-sm", lit ? "text-[#333]" : "text-muted-foreground")}>
        {points.map((point) => (
          <li key={point} className="flex gap-3">
            <Check className={cn("mt-0.5 size-4 shrink-0", lit ? "text-background" : "text-foreground")} aria-hidden /> {point}
          </li>
        ))}
      </ul>
      <ButtonLink
        href={button.href}
        className={cn("mt-auto w-full", lit && "border-background bg-background text-foreground hover:border-background hover:bg-[#2a2a2a]")}
      >
        {button.label}
      </ButtonLink>
    </li>
  );
}
