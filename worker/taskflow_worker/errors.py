"""Exceptions handlers can raise (or that the runtime raises) to control retry behaviour."""

from __future__ import annotations


class PermanentError(Exception):
    """Raise from a handler when retrying cannot help (e.g. invalid payload).

    The job goes straight to the dead-letter queue without using its remaining attempts.
    """


class JobTimeout(BaseException):  # noqa: N818 - reads better at call sites than JobTimeoutError
    """Raised inside a handler when it exceeds its timeout.

    Deliberately a BaseException so that a handler's broad ``except Exception`` cannot
    swallow it and keep running past its deadline.
    """


class UnknownTaskError(PermanentError):
    """No handler is registered for the job's type."""
