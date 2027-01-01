import { useSyncExternalStore } from "react";
import type { ScenarioId } from "./scenarios";

// The menu and the live dashboard are far apart on the page, so the chosen use case lives here.
let current: ScenarioId = "emails";
const listeners = new Set<() => void>();

export function setScenario(scenario: ScenarioId) {
  current = scenario;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useScenario = () => useSyncExternalStore(subscribe, () => current, () => "emails" as const);
