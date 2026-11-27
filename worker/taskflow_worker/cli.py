"""`taskflow-worker` command-line entrypoint."""

from __future__ import annotations

import argparse
import importlib
import os
import sys

from .config import Settings, parse_queues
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
        help='Queues and weights, e.g. "high:6,default:3,low:1" (the default)',
    )
    parser.add_argument(
        "--no-http-targets",
        action="store_true",
        help="Worker role: run only Python handlers; leave HTTP-target jobs to other workers",
    )
    args = parser.parse_args(argv)

    settings = Settings.from_env()
    if args.queues:
        settings.queues = parse_queues(args.queues)
    if args.no_http_targets:
        settings.http_targets = False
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
