"use client";

import type { ScenarioId } from "@/lib/scenarios";
import { setScenario } from "@/lib/use-scenario";
import Link from "next/link";
import type { ComponentProps } from "react";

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
