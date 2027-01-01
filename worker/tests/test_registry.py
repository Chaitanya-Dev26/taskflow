from __future__ import annotations

import pytest

from taskflow_worker.registry import Registry, TaskSpec, registry, task
from taskflow_worker.storable import to_jsonable


def test_decorator_registers_and_returns_function() -> None:
    @task("unit_test_task", max_attempts=4, timeout=9)
    def fn(ctx: object, payload: object) -> int:
        return 1

    spec = registry.get("unit_test_task")
    assert spec is not None
    assert spec.fn is fn and spec.max_attempts == 4 and spec.timeout == 9
    assert fn(None, None) == 1


def test_duplicate_names_with_different_functions_are_rejected() -> None:
    reg = Registry()
    reg.register(TaskSpec("a", lambda c, p: 1))
    with pytest.raises(ValueError):
        reg.register(TaskSpec("a", lambda c, p: 2))


def test_empty_name_rejected() -> None:
    with pytest.raises(ValueError):
        task("")


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ({"a": 1}, {"a": 1}),
        ([1, "x", None], [1, "x", None]),
        (None, None),
    ],
)
def test_to_jsonable_passthrough(value: object, expected: object) -> None:
    assert to_jsonable(value) == expected


def test_to_jsonable_falls_back_to_repr() -> None:
    out = to_jsonable({1, 2})
    assert isinstance(out, dict) and "repr" in out
