import { useEffect, useReducer, useState, type RefObject } from "react";
import { useInView, useReducedMotion } from "./hooks";
import type { Work } from "./scenarios";
import { createSim, step, type Sim } from "./sim";

/** Five times a second. Everything that moves glides from one tick to the next. */
const TICK_MS = 200;

/** Runs the simulation while it is on screen. With reduced motion it waits for the visitor. */
export function useSim(ref: RefObject<HTMLElement | null>, work: Work) {
  const [sim, change] = useReducer((s: Sim, next: (s: Sim) => Sim) => next(s), work, (w) => createSim(w));
  const [choice, setChoice] = useState<boolean>();
  const reducedMotion = useReducedMotion();
  const inView = useInView(ref);
  const playing = choice ?? !reducedMotion;
  const running = playing && inView;

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => change((s) => step(s, TICK_MS)), TICK_MS);
    return () => clearInterval(timer);
  }, [running]);

  return {
    sim,
    playing,
    /** Playing, and on screen. */
    running,
    toggle: () => setChoice(!playing),
    /** Something the visitor does. It starts the clock again, so they see what happens. */
    act: (action: (s: Sim) => Sim) => {
      change(action);
      setChoice(true);
    },
    /** A change that needs no clock, such as keeping an open job. */
    change,
  };
}
