import { cn } from "@/lib/utils";

/** The digits 0 to 9 next to each other, each 5 squares wide and followed by a gap. */
const SHAPES = [
  " ###    #    ###   ###     #  #####   ##  #####  ###   ### ",
  "#   #  ##   #   # #   #   ##  #      #        # #   # #   #",
  "#   #   #       #     #  # #  ####  #        #  #   # #   #",
  "#   #   #      #    ##  #  #      # ####    #    ###   ####",
  "#   #   #     #       # #####     # #   #  #    #   #     #",
  "#   #   #    #    #   #    #  #   # #   #  #    #   #    # ",
  " ###   ###  #####  ###     #   ###   ###   #     ###   ##  ",
];
const ROWS = SHAPES.length;
const COLUMNS = 5;

/** A number drawn with the squares from the background. They stay dark until there is a value. */
export function Digits({ value, className }: { value?: number; className?: string }) {
  const digits = value === undefined ? [undefined, undefined] : [...String(value).padStart(2, "0")].map(Number);
  return (
    <svg viewBox={`0 0 ${digits.length * (COLUMNS + 1) - 1} ${ROWS}`} aria-hidden className={cn("fill-foreground", className)}>
      {digits.map((digit, i) =>
        SHAPES.map((row, y) =>
          Array.from({ length: COLUMNS }, (_, x) => {
            const lit = digit !== undefined && row[digit * (COLUMNS + 1) + x] === "#";
            return (
              <rect
                key={`${i} ${x} ${y}`}
                x={i * (COLUMNS + 1) + x + 0.14}
                y={y + 0.14}
                width={0.72}
                height={0.72}
                className={cn("origin-center duration-300 [transform-box:fill-box] motion-safe:transition-[scale,opacity]", lit ? "scale-100" : "scale-40 opacity-15")}
              />
            );
          }),
        ),
      )}
    </svg>
  );
}
