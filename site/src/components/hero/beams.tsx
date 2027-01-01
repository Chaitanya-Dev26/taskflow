import type { CSSProperties } from "react";

const LINES = Array.from({ length: 28 }, (_, i) => ({
  left: `${((i + 0.5) / 28) * 100}%`,
  // Spread out by multiplying with numbers that share no factor with 28, so no two neighbours match.
  "--speed": `${5 + ((i * 11) % 28) / 5}s`,
  "--delay": `${-((i * 17) % 28) / 2.6}s`,
})) as CSSProperties[];

/** Thin lines with light running down them, like jobs falling into the dashboard below. */
export function Beams() {
  return (
    <div
      aria-hidden
      className="absolute inset-0 -z-10 [mask-image:radial-gradient(58%_46%_at_50%_34%,transparent_45%,black)]"
    >
      <div className="absolute inset-0 [mask-image:linear-gradient(transparent,black_55%,black_82%,transparent)]">
        {LINES.map((style, i) => (
          <span key={i} className="absolute inset-y-0 w-px overflow-hidden bg-white/[0.07] max-sm:odd:hidden" style={style}>
            <span className="fall absolute inset-x-0 top-0 h-[16%] bg-linear-to-b from-transparent to-white/80" />
          </span>
        ))}
      </div>
    </div>
  );
}
