"use client";

import type { ScenarioId } from "@/lib/scenarios";
import { setScenario } from "@/lib/use-scenario";
import type { ComponentProps } from "react";
import { Link } from "../ui/link";

/** A link from a menu. Solutions also fill the live dashboard with that kind of work. */
export function MenuAnchor({ scenario, onChoose, ...props }: ComponentProps<typeof Link> & { scenario?: ScenarioId; onChoose?: () => void }) {
  return (
    <Link
      onClick={() => {
        if (scenario) setScenario(scenario);
        onChoose?.();
      }}
      {...props}
    />
  );
}
