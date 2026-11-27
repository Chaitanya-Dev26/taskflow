"""TaskFlow worker runtime.

Usage in your own code::

    from taskflow_worker import task

    @task("send_welcome_email", max_attempts=5, timeout=30)
    def send_welcome_email(ctx, payload):
        ctx.log(f"sending to {payload['email']}")
"""

from .context import JobContext
from .registry import TaskSpec, registry, task

__all__ = ["JobContext", "TaskSpec", "registry", "task"]
