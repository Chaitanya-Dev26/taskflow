from __future__ import annotations

import pytest

from .harness import ensure_executions_table, wait_healthy


@pytest.fixture(scope="session", autouse=True)
def _stack_ready() -> None:
    ensure_executions_table()
    wait_healthy()


@pytest.fixture(autouse=True)
def _recover_between_scenarios():
    yield
    wait_healthy(90)
