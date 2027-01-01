from __future__ import annotations

import json
import os
import threading
import time
import urllib.request
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import pytest

from taskflow_client import TaskFlow, TaskFlowError, parse_duration, verify_signature

VECTOR = "t=1795000000,v1=e7a31cb26c77c039a3e1b17a42141c1c0b207ed1d956422db6a97696acbe2ee5"


@pytest.mark.parametrize(
    ("value", "ms"), [("500ms", 500), ("30s", 30_000), ("10m", 600_000), ("1d", 86_400_000), (5, 5)]
)
def test_parse_duration(value: Any, ms: int) -> None:
    assert parse_duration(value) == ms


def test_parse_duration_rejects_garbage() -> None:
    with pytest.raises(ValueError):
        parse_duration("soon")


def test_verify_signature_cross_language_vector() -> None:
    body = b'{"job_id":"abc","n":1}'
    assert verify_signature("whsec_test_vector", body, VECTOR, now_s=1795000010)
    assert verify_signature("whsec_test_vector", body.decode(), VECTOR, now_s=1795000010)
    assert not verify_signature("whsec_test_vector", body + b"x", VECTOR, now_s=1795000010)
    assert not verify_signature("whsec_test_vector", body, VECTOR, now_s=1795099999)


class Fake:
    def __init__(self) -> None:
        self.responses: list[tuple[int, Any]] = []
        self.requests: list[dict[str, Any]] = []


@pytest.fixture
def fake() -> Iterator[tuple[str, Fake]]:
    f = Fake()

    class H(BaseHTTPRequestHandler):
        def _handle(self) -> None:
            n = int(self.headers.get("Content-Length") or 0)
            f.requests.append(
                {
                    "method": self.command,
                    "path": self.path,
                    "headers": {k.lower(): v for k, v in self.headers.items()},
                    "body": json.loads(self.rfile.read(n)) if n else None,
                }
            )
            status, body = f.responses.pop(0)
            data = json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        do_GET = do_POST = _handle

        def log_message(self, *a: Any) -> None:
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}", f
    server.shutdown()


def test_enqueue_maps_options_and_sends_idempotency_key(fake: tuple[str, Fake]) -> None:
    url, f = fake
    f.responses = [(202, {"job": {"id": "j1"}})]
    job = TaskFlow(url, "k").enqueue("send_email", {"to": "a"}, delay="10m", queue="high")
    assert job == {"id": "j1"}
    [req] = f.requests
    assert req["headers"]["x-api-key"] == "k"
    assert req["headers"]["idempotency-key"].startswith("sdk:")
    assert req["body"] == {
        "type": "send_email",
        "payload": {"to": "a"},
        "queue": "high",
        "delay_ms": 600_000,
    }


def test_create_schedule_sends_only_what_is_set(fake: tuple[str, Fake]) -> None:
    url, f = fake
    f.responses = [(201, {"schedule": {"id": "s1"}}), (201, {"schedule": {"id": "s2"}})]
    tf = TaskFlow(url, "k")
    assert tf.create_schedule("weekly", "0 9 * * 1", "sales_report") == {"id": "s1"}
    limits: dict[str, Any] = {"max_attempts": 1, "timeout_s": 60, "target_url": "https://app/jobs"}
    tf.create_schedule("weekly", "0 9 * * 1", "sales_report", **limits)
    defaults = {
        "name": "weekly",
        "cron_expr": "0 9 * * 1",
        "job_type": "sales_report",
        "payload": {},
        "timezone": "UTC",
        "queue": "default",
    }
    assert [r["body"] for r in f.requests] == [defaults, {**defaults, **limits}]


def test_enqueue_retries_5xx_with_same_key(fake: tuple[str, Fake]) -> None:
    url, f = fake
    f.responses = [(503, {}), (502, {}), (202, {"job": {"id": "j1"}})]
    TaskFlow(url, "k").enqueue("x", idempotency_key="order-1")
    assert [r["headers"]["idempotency-key"] for r in f.requests] == ["order-1"] * 3


def test_errors_map_to_taskflow_error_without_retry(fake: tuple[str, Fake]) -> None:
    url, f = fake
    f.responses = [(409, {"error": {"code": "invalid_state", "message": "job is running"}})]
    with pytest.raises(TaskFlowError) as exc:
        TaskFlow(url, "k").cancel("j1")
    assert (exc.value.status, exc.value.code, str(exc.value)) == (
        409,
        "invalid_state",
        "job is running",
    )
    assert len(f.requests) == 1


LIVE = os.environ.get("TASKFLOW_URL", "http://localhost:8080")


def _live() -> bool:
    try:
        with urllib.request.urlopen(f"{LIVE}/healthz", timeout=1):
            return True
    except OSError:
        return False


@pytest.mark.skipif(not _live(), reason="TaskFlow API not running")
def test_live_enqueue_wait_and_dedupe() -> None:
    tf = TaskFlow(LIVE, os.environ.get("TASKFLOW_API_KEY", "dev-secret-key"))
    key = f"py-sdk-live-{time.time()}"
    a = tf.enqueue("send_email", {"to": "py@example.com", "latency_s": 0.01}, idempotency_key=key)
    b = tf.enqueue("send_email", {"to": "py@example.com", "latency_s": 0.01}, idempotency_key=key)
    assert a["id"] == b["id"]
    done = tf.wait_for(a["id"], timeout_s=15)
    assert done["state"] == "succeeded"
    assert done["result"]["delivered_to"] == "py@example.com"
