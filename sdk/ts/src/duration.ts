const UNITS: Record<string, number> = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };

/** "250ms" | "30s" | "10m" | "2h" | "1d" | number of ms  ->  milliseconds */
export function parseDuration(value: string | number): number {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) throw new TypeError(`Invalid duration: ${value}`);
    return Math.round(value);
  }
  const m = /^\s*(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)\s*$/.exec(value);
  if (!m) throw new TypeError(`Invalid duration "${value}" (use e.g. 500ms, 30s, 10m, 2h, 1d)`);
  return Math.round(Number(m[1]) * UNITS[m[2]!]!);
}
