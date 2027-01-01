import { cn } from "@/lib/utils";

/** Switches one part of the system off. It comes back by itself, and the switch goes back with it. */
export function PowerSwitch({ part, on, onPress, className }: { part: string; on: boolean; onPress: () => void; className?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-disabled={!on}
      aria-label={part}
      title={on ? `Switch off ${part}` : undefined}
      onClick={on ? onPress : undefined}
      // The switch is small, the area around it that can be pressed isn't.
      className={cn("group -m-2 block shrink-0 rounded-xl p-2 -outline-offset-4 aria-disabled:cursor-default", className)}
    >
      <Toggle on={on} />
    </button>
  );
}

export const Toggle = ({ on }: { on: boolean }) => (
  <span
    aria-hidden
    className={cn(
      "flex h-4 w-7 items-center rounded-full border p-px transition-colors duration-200",
      on ? "border-[#5c5c5c] bg-[#303030] group-hover:border-foreground" : "border-border-strong bg-background",
    )}
  >
    <span className={cn("size-3 rounded-full motion-safe:transition-[translate,background-color] motion-safe:duration-200", on ? "translate-x-3 bg-foreground" : "bg-[#5c5c5c]")} />
  </span>
);
