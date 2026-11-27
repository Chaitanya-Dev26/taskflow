"""`taskflow-worker` command-line entrypoint."""

from __future__ import annotations

import argparse
import importlib
import os
import sys

from .config import Settings
from .logging import configure_logging, get_logger
from .registry import registry
from .runtime import Worker


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="taskflow-worker", description="Run TaskFlow jobs.")
    parser.add_argument(
        "--tasks",
        action="append",
        required=True,
        help="Python module(s) that define @task handlers, e.g. myapp.tasks (repeatable)",
    )
    parser.add_argument(
        "--queues",
        help="Comma-separated queues in priority order (default: high,default,low)",
    )
    args = parser.parse_args(argv)

    settings = Settings.from_env()
    if args.queues:
        settings.queues = [q.strip() for q in args.queues.split(",") if q.strip()]
    configure_logging(settings.log_level)

    # Like celery/rq: make the current directory importable so `--tasks myapp.tasks` works.
    sys.path.insert(0, os.getcwd())
    for module in args.tasks:
        importlib.import_module(module)
    if not registry.names():
        get_logger().error("no tasks registered; check --tasks")
        sys.exit(2)

    worker = Worker(settings, registry)
    worker.install_signal_handlers()
    worker.run()


if __name__ == "__main__":
    main()
