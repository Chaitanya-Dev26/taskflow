#!/usr/bin/env python3
"""A stand-in for "the company's app" in HTTP target mode demos and e2e tests.

Serves:
  POST /jobs/<anything>   an HTTP target: verifies the signature, returns a JSON result
                          (?fail=500 / ?fail=422 to simulate errors)
  POST /callback          receives result callbacks and verifies their signature
  GET  /received          JSON list of everything received (used by the e2e script)

    python3 scripts/demo_receiver.py --port 9911 --target-secret <tfsec_...> --signing-secret <...>
"""

from __future__ import annotations

import argparse
import hashlib
import hmac
import json
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

RECEIVED: list[dict] = []


def verify(secret: str, body: bytes, header: str | None, tolerance_s: int = 300) -> bool:
    try:
        parts = dict(kv.split("=", 1) for kv in (header or "").split(","))
        t = int(parts["t"])
    except (KeyError, ValueError):
        return False
    if abs(time.time() - t) > tolerance_s:
        return False
    mac = hmac.new(secret.encode(), f"{t}.".encode() + body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(mac, parts.get("v1", ""))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=9911)
    ap.add_argument("--target-secret", default="")
    ap.add_argument("--signing-secret", default="dev-signing-secret-change-me")
    args = ap.parse_args()

    class Handler(BaseHTTPRequestHandler):
        def _json(self, code: int, obj: object) -> None:
            data = json.dumps(obj).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self) -> None:  # noqa: N802
            if self.path == "/received":
                self._json(200, RECEIVED)
            else:
                self._json(404, {"error": "not found"})

        def do_POST(self) -> None:  # noqa: N802
            url = urlsplit(self.path)
            body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
            sig = self.headers.get("X-TaskFlow-Signature")
            data = json.loads(body or b"{}")
            if url.path == "/callback":
                ok = verify(args.signing_secret, body, sig)
                RECEIVED.append({"kind": "callback", "valid_signature": ok, "body": data})
                self._json(200 if ok else 401, {"ok": ok})
                return
            # Ad-hoc target_url jobs are signed with the global secret, registered targets
            # with their own; accept either for the demo.
            ok = verify(args.target_secret, body, sig) or verify(args.signing_secret, body, sig)
            RECEIVED.append(
                {"kind": "target", "path": url.path, "valid_signature": ok, "body": data}
            )
            if not ok:
                self._json(401, {"error": "bad signature"})
                return
            fail = parse_qs(url.query).get("fail", [None])[0]
            if fail:
                self._json(int(fail), {"error": f"simulated {fail}"})
                return
            self._json(
                200,
                {"handled_by": "demo_receiver", "job_id": data["job_id"], "echo": data["payload"]},
            )

        def log_message(self, *a: object) -> None:
            pass

    print(f"demo receiver on :{args.port}", flush=True)
    ThreadingHTTPServer(("0.0.0.0", args.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
