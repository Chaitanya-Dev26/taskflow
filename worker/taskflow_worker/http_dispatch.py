"""HTTP target mode: run a job by POSTing it to an endpoint in the customer's own app.

Response handling:
  2xx                      -> success; JSON body (or text) becomes the job result
  429, 5xx, timeout, conn  -> retryable failure (normal backoff, then dead letter)
  other 4xx                -> PermanentError (the endpoint rejected the job; retrying won't help)
"""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Any
from urllib.parse import urlsplit

from .context import JobContext
from .errors import PermanentError
from .metrics import HTTP_DISPATCH
from .signing import SIGNATURE_HEADER, signature_header
from .ssrf import assert_safe_url


class RetryableHttpError(Exception):
    pass


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Don't follow redirects: a redirect could point at an internal address (SSRF)."""

    def redirect_request(self, *args: Any, **kwargs: Any) -> None:
        return None


_opener = urllib.request.build_opener(_NoRedirect)


def printable(url: str) -> str:
    """The address for logs and errors, without its login and query, which may hold a secret."""
    parts = urlsplit(url)
    return f"{parts.scheme}://{parts.netloc.rpartition('@')[2]}{parts.path}"


def dispatch(
    ctx: JobContext,
    url: str,
    secret: str,
    payload: Any,
    timeout_s: float,
    allow_private: bool,
) -> Any:
    assert_safe_url(url, allow_private)
    body = json.dumps(
        {
            "job_id": ctx.job_id,
            "type": ctx.type,
            "queue": ctx.queue,
            "attempt": ctx.attempt,
            "max_attempts": ctx.max_attempts,
            "payload": payload,
        },
        separators=(",", ":"),
    ).encode()
    req = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "User-Agent": "TaskFlow-Worker/1.0",
            "X-TaskFlow-Job-Id": ctx.job_id,
            "X-TaskFlow-Attempt": str(ctx.attempt),
            SIGNATURE_HEADER: signature_header(secret, body),
        },
    )
    address = printable(url)
    ctx.log(f"POST {address} (attempt {ctx.attempt})")
    try:
        with _opener.open(req, timeout=timeout_s) as resp:
            status, raw = resp.status, resp.read(1_000_000)
    except urllib.error.HTTPError as exc:
        status, raw = exc.code, exc.read(2000)
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        HTTP_DISPATCH.labels(status_class="error").inc()
        raise RetryableHttpError(f"request to {address} failed: {exc}") from exc
    HTTP_DISPATCH.labels(status_class=f"{status // 100}xx").inc()

    text = raw.decode("utf-8", errors="replace")
    if 200 <= status < 300:
        try:
            return json.loads(text) if text else None
        except ValueError:
            return {"status": status, "body": text[:2000]}
    if status == 429 or status >= 500 or 300 <= status < 400:
        raise RetryableHttpError(f"HTTP {status} from {address}: {text[:300]}")
    raise PermanentError(f"HTTP {status} from {address}: {text[:300]}")
