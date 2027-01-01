import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = matchMedia(REDUCED_MOTION);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => matchMedia(REDUCED_MOTION).matches,
    () => false,
  );
}

/** Whether an element is on screen, so demos only run while someone can see them. */
export function useInView(ref: RefObject<HTMLElement | null>, rootMargin = "0px"): boolean {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { rootMargin });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref, rootMargin]);
  return inView;
}

/**
 * Counts through the steps of a small drawing while it is on screen, then starts over.
 * With reduced motion the drawing stands still at `still`, by default its last step.
 */
export function useLoop(ref: RefObject<HTMLElement | null>, steps: number, ms: number, still = steps - 1) {
  const inView = useInView(ref);
  const reducedMotion = useReducedMotion();
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!inView || reducedMotion) return;
    const timer = setInterval(() => setStep((s) => (s + 1) % steps), ms);
    return () => clearInterval(timer);
  }, [inView, reducedMotion, steps, ms]);
  return reducedMotion ? still : step;
}

/** The time in seconds since 1970, for clocks. Undefined until the page has started in the browser. */
export function useSeconds(): number | undefined {
  return useSyncExternalStore(
    onEverySecond,
    () => Math.floor(Date.now() / 1000),
    () => undefined,
  );
}

/** Waits for the next second each time, so that none is skipped. */
function onEverySecond(onChange: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  function wait() {
    timer = setTimeout(() => {
      onChange();
      wait();
    }, 1000 - (Date.now() % 1000));
  }
  wait();
  return () => clearTimeout(timer);
}

export function useScrolled(distance = 24): boolean {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener("scroll", onChange, { passive: true });
      return () => window.removeEventListener("scroll", onChange);
    },
    () => window.scrollY > distance,
    () => false,
  );
}
