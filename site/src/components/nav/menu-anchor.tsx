"use client";

import type { ScenarioId } from "@/lib/scenarios";
import { setScenario } from "@/lib/use-scenario";
import type { AnchorHTMLAttributes } from "react";

/** A link from a menu. Use cases also fill the live dashboard with that kind of work. */
export function MenuAnchor({
  scenario,
  onChoose,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { scenario?: ScenarioId; onChoose?: () => void }) {
  return (
    <a
      onClick={() => {
        if (scenario) setScenario(scenario);
        onChoose?.();
      }}
      {...props}
    />
  );
}
