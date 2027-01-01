"""Phase 5a: HTTP target mode (signing, SSRF guard, dispatch semantics)."""

from __future__ import annotations

import json
import threading
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import psycopg
import pytest
import redis

from taskflow_worker.http_dispatch import printable
from taskflow_worker.registry import Registry, TaskSpec
from taskflow_worker.runtime import Worker
from taskflow_worker.signing import signature_header, verify_signature
from taskflow_worker.ssrf import UnsafeUrlError, assert_safe_url, is_blocked_address

# Same vector is asserted in server/test/unit/signing.test.ts: both languages must agree.
VECTOR_SECRET = "whsec_test_vector"
VECTOR_BODY = b'{"job_id":"abc","n":1}'
VECTOR_HEADER = "t=1795000000,v1=e7a31cb26c77c039a3e1b17a42141c1c0b207ed1d956422db6a97696acbe2ee5"


def test_signature_matches_cross_language_vector() -> None:
    assert signature_header(VECTOR_SECRET, VECTOR_BODY, now_s=1795000000) == VECTOR_HEADER
    assert verify_signature(VECTOR_SECRET, VECTOR_BODY, VECTOR_HEADER, now_s=1795000100)


def test_signature_rejects_tampering_replay_and_garbage() -> None:
    assert not verify_signature(VECTOR_SECRET, VECTOR_BODY + b" ", VECTOR_HEADER, now_s=1795000000)
    assert not verify_signature("other", VECTOR_BODY, VECTOR_HEADER, now_s=1795000000)
    assert not verify_signature(VECTOR_SECRET, VECTOR_BODY, VECTOR_HEADER, now_s=1795000301)
    assert not verify_signature(VECTOR_SECRET, VECTOR_BODY, "garbage", now_s=1795000000)
    assert not verify_signature(VECTOR_SECRET, VECTOR_BODY, None)


@pytest.mark.parametrize(
    ("ip", "blocked"),
    [
        ("127.0.0.1", True),
        ("10.1.2.3", True),
        ("172.20.0.5", True),
        ("192.168.1.1", True),
        ("169.254.169.254", True),  # cloud metadata endpoint
        ("100.64.0.1", True),  # CGNAT
        ("::1", True),
        ("::ffff:10.0.0.1", True),  # IPv4-mapped private
        ("fd00::1", True),
        ("0.0.0.0", True),
        ("8.8.8.8", False),
        ("2606:4700:4700::1111", False),
        ("::ffff:7f00:1", True),
        ("::ffff:808:808", False),
        # IPv4 addresses embedded in IPv6 ones (ISSUE-044): NAT64, 6to4, Teredo, IPv4-compatible
        ("64:ff9b::7f00:1", True),
        ("64:ff9b::a9fe:a9fe", True),
        ("64:ff9b:1::a00:1", True),
        ("2002:7f00:1::", True),
        ("2001:0:7f00:1::", True),
        ("::7f00:1", True),
    ],
)
def test_ssrf_address_classification(ip: str, blocked: bool) -> None:
    assert is_blocked_address(ip) is blocked


def test_ssrf_url_checks() -> None:
    with pytest.raises(UnsafeUrlError):
        assert_safe_url("ftp://example.com/x", allow_private=True)
    with pytest.raises(UnsafeUrlError):
        assert_safe_url("http://127.0.0.1:9/x", allow_private=False)
    with pytest.raises(UnsafeUrlError):
        assert_safe_url("http://localhost/x", allow_private=False)
    assert_safe_url("http://127.0.0.1:9/x", allow_private=True)


def test_printable_address_has_no_secrets() -> None:
    assert printable("https://ann:pa55@shop.example:8443/hook?token=s3cret#x") == (
        "https://shop.example:8443/hook"
    )


# ---- dispatch against a real local HTTP server ---------------------------------------------


class Recorder:
    def __init__(self) -> None:
        self.requests: list[dict[str, Any]] = []
        self.status = 200
        self.body: bytes = b'{"invoice":"INV-1"}'


@pytest.fixture
def endpoint() -> Iterator[tuple[str, Recorder]]:
    rec = Recorder()

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self) -> None:  # noqa: N802 - stdlib API
            raw = self.rfile.read(int(self.headers["Content-Length"]))
            # HTTP header names are case-insensitive (urllib sends "X-taskflow-signature").
            headers = {k.lower(): v for k, v in self.headers.items()}
            rec.requests.append({"headers": headers, "raw": raw, "path": self.path})
            self.send_response(rec.status)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(rec.body)

        def log_message(self, *args: Any) -> None:
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}", rec
    server.shutdown()


def submit(db: psycopg.Connection[Any], type_: str, **cols: Any) -> str:
    row = db.execute(
        """INSERT INTO jobs (type, queue, state, payload, max_attempts, target_url)
           VALUES (%s, 'default', 'queued', %s, %s, %s) RETURNING id""",
        (type_, json.dumps({"order": 7}), cols.get("max_attempts", 3), cols.get("target_url")),
    ).fetchone()
    assert row is not None
    return str(row[0])


def run(worker: Worker, r: redis.Redis, jid: str) -> None:
    r.lpush("tf:q:default", jid)
    worker.run_once()


def job(db: psycopg.Connection[Any], jid: str) -> tuple[Any, ...]:
    row = db.execute("SELECT state, result, last_error FROM jobs WHERE id = %s", (jid,)).fetchone()
    assert row is not None
    return tuple(row)


@pytest.fixture
def http_worker(worker: Worker) -> Worker:
    worker.settings.allow_private_targets = True  # the test endpoint is on 127.0.0.1
    worker.settings.signing_secret = "global-secret-123"
    return worker


def test_adhoc_target_url_success_is_signed_and_result_stored(
    http_worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, endpoint: Any
) -> None:
    url, rec = endpoint
    jid = submit(db, "make_invoice", target_url=f"{url}/jobs/invoice")
    run(http_worker, r, jid)

    assert job(db, jid)[:2] == ("succeeded", {"invoice": "INV-1"})
    [req] = rec.requests
    assert req["path"] == "/jobs/invoice"
    assert verify_signature("global-secret-123", req["raw"], req["headers"]["x-taskflow-signature"])
    sent = json.loads(req["raw"])
    assert sent["job_id"] == jid and sent["payload"] == {"order": 7} and sent["attempt"] == 1


def test_registered_target_uses_its_own_secret(
    http_worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, endpoint: Any
) -> None:
    url, rec = endpoint
    db.execute("DELETE FROM targets")
    db.execute(
        "INSERT INTO targets (job_type, url, secret) VALUES ('charge_card', %s, 'target-secret')",
        (f"{url}/charge",),
    )
    try:
        jid = submit(db, "charge_card")  # no Python handler exists for this type
        run(http_worker, r, jid)
        assert job(db, jid)[0] == "succeeded"
        [req] = rec.requests
        assert verify_signature("target-secret", req["raw"], req["headers"]["x-taskflow-signature"])
    finally:
        db.execute("DELETE FROM targets")


@pytest.mark.parametrize(("status", "expected_state"), [(503, "retrying"), (429, "retrying")])
def test_server_errors_and_429_are_retried(
    http_worker: Worker,
    db: psycopg.Connection[Any],
    r: redis.Redis,
    endpoint: Any,
    status: int,
    expected_state: str,
) -> None:
    url, rec = endpoint
    rec.status, rec.body = status, b"busy"
    jid = submit(db, "x", target_url=url)
    run(http_worker, r, jid)
    state, _, err = job(db, jid)
    assert state == expected_state and f"HTTP {status}" in err


def test_client_errors_fail_permanently(
    http_worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, endpoint: Any
) -> None:
    url, rec = endpoint
    rec.status, rec.body = 422, b'{"error":"bad order"}'
    jid = submit(db, "x", target_url=url, max_attempts=5)
    run(http_worker, r, jid)
    state, _, err = job(db, jid)
    assert state == "dead" and "HTTP 422" in err


@pytest.mark.parametrize("status", [500, 422])
def test_log_shows_the_apps_answer_and_no_secrets(
    db: psycopg.Connection[Any],
    r: redis.Redis,
    http_worker: Worker,
    endpoint: tuple[str, Recorder],
    status: int,
) -> None:
    url, rec = endpoint
    rec.status, rec.body = status, b'{"error":"GST number missing"}'
    jid = submit(db, "invoice", target_url=f"{url}/hook?token=s3cret")
    run(http_worker, r, jid)
    logs = db.execute("SELECT message FROM job_logs WHERE job_id = %s ORDER BY id", (jid,))
    sent, failed = (row[0] for row in logs.fetchall())
    assert sent == f"POST {url}/hook (attempt 1)"
    assert failed.endswith(f'HTTP {status} from {url}/hook: {{"error":"GST number missing"}}')
    assert "Traceback" not in failed
    last_error = db.execute("SELECT last_error FROM jobs WHERE id = %s", (jid,)).fetchone()
    assert last_error == (failed,)


def test_unreachable_endpoint_is_retried(
    http_worker: Worker, db: psycopg.Connection[Any], r: redis.Redis
) -> None:
    jid = submit(db, "x", target_url="http://127.0.0.1:9/nothing-listens-here")
    run(http_worker, r, jid)
    assert job(db, jid)[0] == "retrying"


def test_private_target_blocked_by_default(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, endpoint: Any
) -> None:
    url, rec = endpoint
    assert worker.settings.allow_private_targets is False
    jid = submit(db, "x", target_url=url, max_attempts=5)
    run(worker, r, jid)
    state, _, err = job(db, jid)
    assert state == "dead" and "UnsafeUrlError" in err
    assert rec.requests == []


def test_unstorable_response_from_an_endpoint_does_not_crash_the_worker(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, endpoint: Any
) -> None:
    """ISSUE-036: Python's JSON parser accepts NaN and 1e999; Postgres doesn't."""
    url, rec = endpoint
    rec.body = b'{"score": NaN, "big": 1e999, "text": "a\\u0000b"}'
    worker.settings.allow_private_targets = True
    jid = submit(db, "x", target_url=url)
    run(worker, r, jid)
    state, result, _ = job(db, jid)
    assert state == "succeeded"
    assert result == {"score": None, "big": None, "text": "a\ufffdb"}


# ---- worker roles (ISSUE-021) --------------------------------------------------------------


def test_worker_without_http_role_releases_http_jobs_to_a_capable_worker(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, endpoint: Any
) -> None:
    url, rec = endpoint
    worker.settings.http_targets = False  # e.g. the shop's own worker: Python jobs only
    jid = submit(db, "make_invoice", target_url=url)
    run(worker, r, jid)

    row = db.execute(
        "SELECT state, attempts, max_attempts, last_error FROM jobs WHERE id = %s", (jid,)
    ).fetchone()
    assert row is not None
    state, attempts, _max, err = row
    assert (state, attempts) == ("queued", 0), "released without using an attempt"
    assert "does not run HTTP-target jobs" in err
    assert rec.requests == [], "the non-HTTP worker must not call the target"

    # A worker with the HTTP role (and network access) completes it.
    from taskflow_worker.config import Settings

    capable_settings = Settings(**{**worker.settings.model_dump(), "http_targets": True})
    capable_settings.allow_private_targets = True
    capable = Worker(
        capable_settings, Registry(), store=worker.store, redis_client=r, worker_id="http-1"
    )
    worker.store.register_worker("http-1", "h", 3, ["default"])
    db.execute("UPDATE jobs SET run_at = now() WHERE id = %s", (jid,))
    run(capable, r, jid)
    assert job(db, jid)[0] == "succeeded"
    assert len(rec.requests) == 1


def test_http_job_dead_lettered_if_no_http_worker_within_grace(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis
) -> None:
    worker.settings.http_targets = False
    jid = submit(db, "make_invoice", target_url="http://127.0.0.1:9/x")
    db.execute("UPDATE jobs SET unhandled_since = now() - interval '1 hour' WHERE id = %s", (jid,))
    run(worker, r, jid)
    state, _, err = job(db, jid)
    assert state == "dead" and "no worker handled HTTP-target job" in err


def test_python_jobs_still_run_on_a_worker_without_http_role(
    worker: Worker, db: psycopg.Connection[Any], r: redis.Redis, registry: Registry
) -> None:
    worker.settings.http_targets = False
    registry.register(TaskSpec("send_welcome_email", lambda ctx, p: {"ok": True}))
    jid = submit(db, "send_welcome_email")
    run(worker, r, jid)
    assert job(db, jid)[0] == "succeeded"
