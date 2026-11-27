"""Per-job time limits using SIGALRM (Unix, main thread only)."""

from __future__ import annotations

import signal
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from types import FrameType

from .errors import JobTimeout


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
        raise JobTimeout(f"exceeded timeout of {seconds:g}s")

    previous = signal.signal(signal.SIGALRM, _raise)
    signal.setitimer(signal.ITIMER_REAL, seconds)
    try:
        yield True
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, previous)
