import { useInView, useReducedMotion } from "@/lib/hooks";
import { useEffect, useState, type RefObject } from "react";

const TICK = 50;

/** When each step begins, in milliseconds after "Run". The five minutes pass in two seconds. */
export const AT = { saved: 250, waits: 900, runs: 3000, sent: 4100 };

/** Plays once when it comes on screen, and again with every press of "Run". */
export function useDelivery(ref: RefObject<HTMLElement | null>) {
  const inView = useInView(ref, "-25% 0px");
  const reducedMotion = useReducedMotion();
  const [{ ms, pressed }, setPlay] = useState({ ms: 0, pressed: false });
  const moving = inView && ms <= AT.sent && (pressed || !reducedMotion);

  useEffect(() => {
    if (!moving) return;
    const timer = setInterval(() => setPlay((play) => ({ ...play, ms: play.ms + TICK })), TICK);
    return () => clearInterval(timer);
  }, [moving]);

  return {
    /** With reduced motion the email is already there, until the visitor presses "Run". */
    ms: reducedMotion && !pressed ? AT.sent : ms,
    run: () => setPlay({ ms: 0, pressed: true }),
  };
}
