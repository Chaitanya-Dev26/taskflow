"""Handler registry: maps job type -> Python function."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

Handler = Callable[..., Any]


@dataclass(frozen=True)
class TaskSpec:
    name: str
    fn: Handler
    max_attempts: int | None = None
    timeout: int | None = None


class Registry:
    def __init__(self) -> None:
        self._tasks: dict[str, TaskSpec] = {}

    def register(self, spec: TaskSpec) -> None:
        existing = self._tasks.get(spec.name)
        if existing is not None and existing.fn is not spec.fn:
            raise ValueError(f"task {spec.name!r} is already registered")
        self._tasks[spec.name] = spec

    def get(self, name: str) -> TaskSpec | None:
        return self._tasks.get(name)

    def names(self) -> list[str]:
        return sorted(self._tasks)

    def clear(self) -> None:
        self._tasks.clear()


registry = Registry()


def task(
    name: str, *, max_attempts: int | None = None, timeout: int | None = None
) -> Callable[[Handler], Handler]:
    """Register a function as the handler for job type ``name``.

    The function is called as ``fn(ctx, payload)`` and may return any JSON-serialisable value,
    which is stored as the job's ``result``.
    """
    if not name:
        raise ValueError("task name must be non-empty")

    def decorator(fn: Handler) -> Handler:
        registry.register(TaskSpec(name=name, fn=fn, max_attempts=max_attempts, timeout=timeout))
        return fn

    return decorator
