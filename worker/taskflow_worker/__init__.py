"""TaskFlow worker runtime.

Usage in your own code::

    from taskflow_worker import task, PermanentError

    @task("send_welcome_email", max_attempts=5, timeout=30)
    def send_welcome_email(ctx, payload):
        if "email" not in payload:
            raise PermanentError("payload.email is required")  # no point retrying
        ctx.log(f"sending to {payload['email']}")
"""

from .context import JobContext
from .errors import JobTimeout, PermanentError
from .registry import TaskSpec, registry, task

__all__ = ["JobContext", "JobTimeout", "PermanentError", "TaskSpec", "registry", "task"]
