"""Per-job context object passed to handlers."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field

from .timeouts import hold_timeout

LogSink = Callable[[str, int, str, str], None]


@dataclass
class JobContext:
    job_id: str
    type: str
    queue: str
    attempt: int
    max_attempts: int
    _log_sink: LogSink | None = field(default=None, repr=False)

    def log(self, message: str, level: str = "info") -> None:
        """Write a log line attached to this job (visible in the API and dashboard)."""
        if self._log_sink is not None:
            with hold_timeout():
                self._log_sink(self.job_id, self.attempt, level, message)
