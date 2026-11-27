"""SSRF guard for HTTP target dispatches (mirrors server/src/lib/ssrf.ts).

Blocks loopback, private, link-local (incl. cloud metadata 169.254.169.254), CGNAT,
multicast and reserved addresses unless explicitly allowed (local development).
Known limit: resolve-then-connect leaves a DNS-rebinding window.
"""

from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urlsplit

from .errors import PermanentError

_CGNAT = ipaddress.ip_network("100.64.0.0/10")


class UnsafeUrlError(PermanentError):
    pass


def is_blocked_address(ip: str) -> bool:
    addr = ipaddress.ip_address(ip)
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped is not None:
        addr = addr.ipv4_mapped
    return bool(
        addr.is_private
        or addr.is_loopback
        or addr.is_link_local
        or addr.is_multicast
        or addr.is_reserved
        or addr.is_unspecified
        or (isinstance(addr, ipaddress.IPv4Address) and addr in _CGNAT)
    )


def assert_safe_url(url: str, allow_private: bool) -> None:
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise UnsafeUrlError(f"only absolute http(s) URLs are allowed: {url!r}")
    if allow_private:
        return
    try:
        infos = socket.getaddrinfo(parts.hostname, parts.port or None, proto=socket.IPPROTO_TCP)
    except socket.gaierror as exc:
        raise OSError(f"cannot resolve {parts.hostname}: {exc}") from exc  # retryable
    for info in infos:
        ip = str(info[4][0])
        if is_blocked_address(ip):
            raise UnsafeUrlError(f"refusing to call private/reserved address {ip}")
