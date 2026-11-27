"""TaskFlow request signatures (identical to server/src/lib/signing.ts).

X-TaskFlow-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>
"""

from __future__ import annotations

import hashlib
import hmac
import time

SIGNATURE_HEADER = "X-TaskFlow-Signature"


def signature_header(secret: str, body: bytes, now_s: int | None = None) -> str:
    t = int(time.time()) if now_s is None else now_s
    mac = hmac.new(secret.encode(), f"{t}.".encode() + body, hashlib.sha256).hexdigest()
    return f"t={t},v1={mac}"


def verify_signature(
    secret: str,
    body: bytes,
    header: str | None,
    tolerance_s: int = 300,
    now_s: int | None = None,
) -> bool:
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
    expected = hmac.new(secret.encode(), f"{t}.".encode() + body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, given)
