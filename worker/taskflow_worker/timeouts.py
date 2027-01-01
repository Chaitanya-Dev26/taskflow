"""Per-job time limits using SIGALRM (Unix, main thread only)."""

from __future__ import annotations

import signal
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from types import FrameType

from .errors import JobTimeout


class _Hold:
    """Whether the main thread is inside `hold_timeout()`, and the timeout that fired meanwhile."""

    depth = 0
    fired: JobTimeout | None = None


@contextmanager
def hold_timeout() -> Iterator[None]:
    """Delay a JobTimeout until this block ends, for work that must not be cut off half-way.

    Interrupting a query would leave its database connection unusable (ISSUE-037). Keep the
    block short: the time limit isn't enforced while it runs.
    """
    if threading.current_thread() is not threading.main_thread():
        yield  # the alarm is only ever delivered to the main thread
        return
    _Hold.depth += 1
    try:
        yield
    finally:
        _Hold.depth -= 1
        if _Hold.depth == 0 and (fired := _Hold.fired) is not None:
            _Hold.fired = None
            raise fired


@contextmanager
def time_limit(seconds: float) -> Iterator[bool]:
    """Raise JobTimeout in the current (main) thread after `seconds`.

    Yields True when the limit is enforced, False when it can't be (not the main thread).
    PEP 475 guarantees that blocking calls like time.sleep() are interrupted when the
    handler raises, so the timeout also works for handlers that are waiting on I/O.
    """
    if threading.current_thread() is not threading.main_thread():
        yield False
        return

    def _raise(signum: int, frame: FrameType | None) -> None:
        timeout = JobTimeout(f"exceeded timeout of {seconds:g}s")
        if _Hold.depth > 0:
            _Hold.fired = timeout
            return
        raise timeout

    previous = signal.signal(signal.SIGALRM, _raise)
    signal.setitimer(signal.ITIMER_REAL, seconds)
    try:
        yield True
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, previous)
