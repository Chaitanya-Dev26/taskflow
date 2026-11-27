from __future__ import annotations

import hashlib
import hmac
import time

SIGNATURE_HEADER = "X-TaskFlow-Signature"


def verify_signature(
    secret: str,
    raw_body: bytes | str,
    header: str | None,
    tolerance_s: int = 300,
    now_s: int | None = None,
) -> bool:
    """Verify a request from TaskFlow (HTTP-target dispatch or result callback).

    Pass the RAW body exactly as received. Example (Flask)::

        if not verify_signature(SECRET, request.get_data(), request.headers.get(SIGNATURE_HEADER)):
            abort(401)
    """
    if not header:
        return False
    try:
        parts = dict(kv.split("=", 1) for kv in header.split(","))
        t = int(parts["t"])
        given = parts["v1"]
    except (KeyError, ValueError):
        return False
    now = int(time.time()) if now_s is None else now_s
    if abs(now - t) > tolerance_s:
        return False
    body = raw_body.encode() if isinstance(raw_body, str) else raw_body
    expected = hmac.new(secret.encode(), f"{t}.".encode() + body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, given)
