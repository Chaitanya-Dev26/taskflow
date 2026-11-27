"""The shop's own background jobs, run by TaskFlow's worker runtime (Python worker mode).

This file is all a company writes: plain functions decorated with @task. Retries, timeouts,
crash recovery, scheduling and the dashboard come from TaskFlow.
"""

from __future__ import annotations

import json
import os
import time
import urllib.request
from typing import Any

from taskflow_worker import JobContext, PermanentError, task

SHOP_URL = os.environ.get("SHOP_URL", "http://shop:3000")


@task("send_welcome_email", max_attempts=5, timeout=30)
def send_welcome_email(ctx: JobContext, payload: dict[str, Any]) -> dict[str, Any]:
    email = str(payload.get("email", ""))
    if "@" not in email:
        raise PermanentError(f"invalid email address: {email!r}")  # retrying can't fix this
    ctx.log(f"rendering welcome template for {email}")
    time.sleep(0.3)  # stand-in for an SMTP / email-API call
    ctx.log("handed to mail provider")
    return {"sent_to": email, "template": "welcome-v2"}


@task("sales_report", max_attempts=3, timeout=120)
def sales_report(ctx: JobContext, payload: dict[str, Any]) -> dict[str, Any]:
    ctx.log(f"fetching sales summary from {SHOP_URL}")
    with urllib.request.urlopen(f"{SHOP_URL}/api/internal/sales-summary", timeout=10) as r:
        summary = json.loads(r.read())
    ctx.log(
        f"orders={summary['orders']} invoiced={summary['invoiced']} revenue=${summary['revenue']}"
    )
    return summary
