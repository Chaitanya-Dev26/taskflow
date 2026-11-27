"""Retry delays: exponential backoff with "full jitter".

delay = random(0, min(cap, base * 2^(attempt-1)))

Full jitter spreads retries out so a burst of failures (e.g. a downstream outage) doesn't
come back as a synchronized thundering herd. See AWS Architecture Blog, "Exponential Backoff
And Jitter".
"""

from __future__ import annotations

import random


def backoff_ms(attempt: int, base_ms: int, cap_ms: int, rng: random.Random | None = None) -> int:
    if attempt < 1:
        raise ValueError("attempt must be >= 1")
    ceiling = min(cap_ms, base_ms * (2 ** min(attempt - 1, 32)))
    return int((rng or random).uniform(0, ceiling))
