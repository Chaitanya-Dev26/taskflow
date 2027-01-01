"""Make whatever a job returns, raises or logs safe to store in Postgres (ISSUE-036).

Python accepts values that Postgres rejects: NaN and Infinity in JSON, null characters, and lone
surrogates (half of a broken emoji). One of those must not stop the worker.
"""

from __future__ import annotations

import json
import re
from typing import Any

_UNSTORABLE = re.compile("[\x00\ud800-\udfff]")


def clean_text(text: str) -> str:
    """Replace characters that Postgres can't store with U+FFFD, the replacement character."""
    return _UNSTORABLE.sub("\ufffd", text)


def to_jsonable(value: Any) -> Any:
    """Return `value` as JSON data that Postgres accepts.

    NaN and Infinity become null (as in JavaScript). A value that isn't JSON-serialisable at all
    is stored as `{"repr": "..."}`.
    """
    try:
        return _clean(json.loads(json.dumps(value), parse_constant=lambda _: None))
    except (TypeError, ValueError, RecursionError):
        return {"repr": _safe_repr(value)}


def error_text(exc: BaseException) -> str:
    """`Type: message`, even for an exception whose own __str__ is broken."""
    try:
        message = str(exc)
    except Exception:  # noqa: BLE001 - user code
        message = "<no readable message>"
    return f"{type(exc).__name__}: {message}"


def _clean(data: Any) -> Any:
    if isinstance(data, str):
        return clean_text(data)
    if isinstance(data, list):
        return [_clean(item) for item in data]
    if isinstance(data, dict):
        return {clean_text(key): _clean(item) for key, item in data.items()}
    return data


def _safe_repr(value: Any) -> str:
    try:
        return clean_text(repr(value)[:2000])
    except Exception:  # noqa: BLE001 - user code, or too large or deep to print
        return f"<{type(value).__name__}>"
