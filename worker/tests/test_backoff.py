from __future__ import annotations

import random

import pytest

from taskflow_worker.backoff import backoff_ms


def test_delay_is_within_exponential_ceiling() -> None:
    rng = random.Random(42)
    for attempt, ceiling in [(1, 1000), (2, 2000), (3, 4000), (4, 8000)]:
        for _ in range(200):
            d = backoff_ms(attempt, base_ms=1000, cap_ms=60_000, rng=rng)
            assert 0 <= d <= ceiling


def test_delay_never_exceeds_cap_even_for_huge_attempts() -> None:
    rng = random.Random(1)
    assert all(backoff_ms(500, 1000, 5000, rng) <= 5000 for _ in range(200))


def test_jitter_actually_spreads_values() -> None:
    rng = random.Random(7)
    values = {backoff_ms(5, 1000, 60_000, rng) for _ in range(100)}
    assert len(values) > 50, "full jitter should produce widely spread delays"


def test_attempt_must_be_positive() -> None:
    with pytest.raises(ValueError):
        backoff_ms(0, 1000, 5000)
