from __future__ import annotations

import json
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime
from typing import Any

from .duration import parse_duration

FINAL_STATES = {"succeeded", "dead", "cancelled"}
Json = dict[str, Any]


class TaskFlowError(Exception):
    def __init__(self, message: str, status: int, code: str, details: Any = None) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.details = details


class TaskFlow:
    def __init__(
        self, base_url: str, api_key: str, *, max_retries: int = 3, timeout_s: float = 10
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.max_retries = max_retries
        self.timeout_s = timeout_s

    # ---- jobs ----------------------------------------------------------------------------

    def enqueue(
        self,
        type: str,
        payload: Json | None = None,
        *,
        queue: str | None = None,
        delay: str | int | None = None,
        run_at: datetime | str | None = None,
        max_attempts: int | None = None,
        timeout_s: int | None = None,
        idempotency_key: str | None = None,
        target_url: str | None = None,
        callback_url: str | None = None,
    ) -> Json:
        """Submit a job. Always sends an idempotency key, so automatic retries are safe."""
        body: Json = {"type": type, "payload": payload or {}}
        if queue:
            body["queue"] = queue
        if delay is not None:
            body["delay_ms"] = parse_duration(delay)
        if run_at is not None:
            body["run_at"] = run_at.isoformat() if isinstance(run_at, datetime) else run_at
        if max_attempts is not None:
            body["max_attempts"] = max_attempts
        if timeout_s is not None:
            body["timeout_s"] = timeout_s
        if target_url:
            body["target_url"] = target_url
        if callback_url:
            body["callback_url"] = callback_url
        key = idempotency_key or f"sdk:{uuid.uuid4()}"
        res = self._request("POST", "/v1/jobs", body, {"Idempotency-Key": key}, retry_safe=True)
        return res["job"]  # type: ignore[no-any-return]

    def get_job(self, job_id: str) -> Json:
        return self._request("GET", f"/v1/jobs/{urllib.parse.quote(job_id)}")["job"]  # type: ignore[no-any-return]

    def cancel(self, job_id: str) -> Json:
        return self._request("POST", f"/v1/jobs/{urllib.parse.quote(job_id)}/cancel")["job"]  # type: ignore[no-any-return]

    def retry(self, job_id: str, extra_attempts: int = 1) -> Json:
        res = self._request(
            "POST",
            f"/v1/jobs/{urllib.parse.quote(job_id)}/retry",
            {"extra_attempts": extra_attempts},
        )
        return res["job"]  # type: ignore[no-any-return]

    def wait_for(self, job_id: str, timeout_s: float = 60, poll_s: float = 0.25) -> Json:
        """Poll until the job is succeeded / dead / cancelled."""
        deadline = time.monotonic() + timeout_s
        while True:
            job = self.get_job(job_id)
            if job["state"] in FINAL_STATES:
                return job
            if time.monotonic() + poll_s > deadline:
                raise TaskFlowError(f"timed out waiting for job {job_id}", 0, "timeout")
            time.sleep(poll_s)

    # ---- schedules -----------------------------------------------------------------------

    def create_schedule(
        self,
        name: str,
        cron: str,
        type: str,
        payload: Json | None = None,
        *,
        timezone: str = "UTC",
        queue: str = "default",
        max_attempts: int | None = None,
        timeout_s: int | None = None,
        target_url: str | None = None,
    ) -> Json:
        """Run a job at the times of a cron expression. `target_url` is for jobs that run in your
        app: TaskFlow POSTs them to that address."""
        body: Json = {
            "name": name,
            "cron_expr": cron,
            "job_type": type,
            "payload": payload or {},
            "timezone": timezone,
            "queue": queue,
        }
        if max_attempts is not None:
            body["max_attempts"] = max_attempts
        if timeout_s is not None:
            body["timeout_s"] = timeout_s
        if target_url:
            body["target_url"] = target_url
        return self._request("POST", "/v1/schedules", body)["schedule"]  # type: ignore[no-any-return]

    # ---- transport -----------------------------------------------------------------------

    def _request(
        self,
        method: str,
        path: str,
        body: Json | None = None,
        headers: dict[str, str] | None = None,
        retry_safe: bool | None = None,
    ) -> Json:
        retries = (
            self.max_retries if (retry_safe or (retry_safe is None and method == "GET")) else 0
        )
        data = json.dumps(body).encode() if body is not None else None
        hdrs = {"X-API-Key": self.api_key, **(headers or {})}
        if data is not None:
            hdrs["Content-Type"] = "application/json"
        for attempt in range(retries + 1):
            req = urllib.request.Request(
                self.base_url + path, data=data, method=method, headers=hdrs
            )
            try:
                with urllib.request.urlopen(req, timeout=self.timeout_s) as resp:
                    raw = resp.read()
                    return json.loads(raw) if raw else {}
            except urllib.error.HTTPError as exc:
                if exc.code >= 500 and attempt < retries:
                    time.sleep(0.1 * 2**attempt)
                    continue
                err = json.loads(exc.read() or b"{}").get("error", {})
                raise TaskFlowError(
                    err.get("message", f"HTTP {exc.code}"),
                    exc.code,
                    err.get("code", "http_error"),
                    err.get("details"),
                ) from None
            except (urllib.error.URLError, TimeoutError, ConnectionError) as exc:
                if attempt < retries:
                    time.sleep(0.1 * 2**attempt)
                    continue
                raise TaskFlowError(f"request failed: {exc}", 0, "network_error") from exc
        raise AssertionError("unreachable")
