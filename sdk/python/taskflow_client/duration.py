from __future__ import annotations

import re

_UNITS = {"ms": 1, "s": 1000, "m": 60_000, "h": 3_600_000, "d": 86_400_000}
_RE = re.compile(r"^\s*(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)\s*$")


def parse_duration(value: str | float) -> int:
    """'250ms' | '30s' | '10m' | '2h' | '1d' | milliseconds -> milliseconds."""
    if isinstance(value, (int, float)):
        if value < 0:
            raise ValueError(f"invalid duration: {value}")
        return round(value)
    m = _RE.match(value)
    if not m:
        raise ValueError(f"invalid duration {value!r} (use e.g. 500ms, 30s, 10m, 2h, 1d)")
    return round(float(m.group(1)) * _UNITS[m.group(2)])
