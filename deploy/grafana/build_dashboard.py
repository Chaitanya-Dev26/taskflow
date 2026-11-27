#!/usr/bin/env python3
"""Generates deploy/grafana/dashboards/taskflow.json (dashboard-as-code).

    python3 deploy/grafana/build_dashboard.py

Monochrome by design (matches the TaskFlow dashboard): single-series panels use fixed greys;
panels with one series per label (job type, route, queue, state) use Grafana's "shades" mode,
so every series gets its own grey and stays distinguishable.
"""

from __future__ import annotations

import json
from pathlib import Path

GREYS = ["#fafafa", "#a1a1aa", "#71717a", "#52525b", "#d4d4d8"]
DS = {"type": "prometheus", "uid": "prometheus"}
OUT = Path(__file__).parent / "dashboards" / "taskflow.json"
_id = 0


def nid() -> int:
    global _id
    _id += 1
    return _id


def stat(title, expr, unit, x, y, w, desc="", decimals=None):
    p = {
        "id": nid(),
        "type": "stat",
        "title": title,
        "description": desc,
        "datasource": DS,
        "gridPos": {"x": x, "y": y, "w": w, "h": 4},
        "targets": [{"refId": "A", "expr": expr, "datasource": DS}],
        "options": {
            "colorMode": "value",
            "graphMode": "area",
            "justifyMode": "auto",
            "textMode": "value",
            "reduceOptions": {"calcs": ["lastNotNull"], "fields": "", "values": False},
        },
        "fieldConfig": {
            "defaults": {
                "unit": unit,
                "color": {"mode": "fixed", "fixedColor": GREYS[0]},
                "thresholds": {"mode": "absolute", "steps": [{"color": GREYS[0], "value": None}]},
            },
            "overrides": [],
        },
    }
    if decimals is not None:
        p["fieldConfig"]["defaults"]["decimals"] = decimals
    return p


# Monochrome needs a second channel besides grey level: line style. 4 greys x 3 dash patterns
# give 12 distinguishable styles for series whose names we know in advance.
STYLES = [
    (g, d) for d in ([], [10, 6], [2, 4]) for g in ("#fafafa", "#a1a1aa", "#71717a", "#d4d4d8")
]
KNOWN = {
    "{{type}}": [
        "send_email",
        "noop",
        "generate_report",
        "flaky_task",
        "slow_task",
        "send_welcome_email",
        "make_invoice",
        "sales_report",
    ],
    "{{route}}": [
        "/v1/jobs/",
        "/v1/jobs/:id",
        "/v1/jobs/:id/retry",
        "/v1/jobs/:id/cancel",
        "/v1/queues/",
        "/v1/schedules/",
        "/v1/schedules/:id/trigger",
        "/v1/stats/",
    ],
    "{{queue}}": ["high", "default", "low"],
    "{{state}}": ["queued", "running", "retrying", "scheduled"],
    "{{result}}": ["delivered", "retry", "failed"],
}


def styled(names):
    out = []
    for i, name in enumerate(names):
        grey, dash = STYLES[i % len(STYLES)]
        props = [{"id": "color", "value": {"mode": "fixed", "fixedColor": grey}}]
        if dash:
            props.append({"id": "custom.lineStyle", "value": {"fill": "dash", "dash": dash}})
        out.append({"matcher": {"id": "byName", "options": name}, "properties": props})
    return out


def ts(title, targets, unit, x, y, w=12, h=8, desc="", stack=False, bars=False):
    # One series per label value ({{type}}, {{route}}...) -> shades; fixed list -> per-target greys.
    per_label = len(targets) == 1 and "{{" in targets[0][1]
    color = {"mode": "shades", "fixedColor": GREYS[1]} if per_label else {"mode": "palette-classic"}
    overrides = (
        styled(KNOWN.get(targets[0][1], []))
        if per_label
        else [
            {
                "matcher": {"id": "byFrameRefID", "options": chr(65 + i)},
                "properties": [
                    {"id": "color", "value": {"mode": "fixed", "fixedColor": GREYS[i % len(GREYS)]}}
                ],
            }
            for i in range(len(targets))
        ]
    )
    return {
        "id": nid(),
        "type": "timeseries",
        "title": title,
        "description": desc,
        "datasource": DS,
        "gridPos": {"x": x, "y": y, "w": w, "h": h},
        "targets": [
            {"refId": chr(65 + i), "expr": e, "legendFormat": lf, "datasource": DS}
            for i, (e, lf) in enumerate(targets)
        ],
        "options": {
            "legend": {"displayMode": "list", "placement": "bottom", "showLegend": True},
            "tooltip": {"mode": "multi", "sort": "desc"},
        },
        "fieldConfig": {
            "defaults": {
                "unit": unit,
                "color": color,
                "custom": {
                    "lineWidth": 1.5,
                    "fillOpacity": 80 if bars else 10,
                    "drawStyle": "bars" if bars else "line",
                    "showPoints": "never",
                    "gradientMode": "opacity",
                    "spanNulls": False,
                    "stacking": {"mode": "normal" if stack else "none", "group": "A"},
                },
            },
            "overrides": overrides,
        },
    }


def row(title, y):
    return {
        "id": nid(),
        "type": "row",
        "title": title,
        "collapsed": False,
        "gridPos": {"x": 0, "y": y, "w": 24, "h": 1},
        "panels": [],
    }


def quantile(q, histogram, by="le", window="5m", selector=""):
    """PromQL quantile of a Prometheus histogram, e.g. quantile("0.95", "tf_job_run_seconds")."""
    return f"histogram_quantile({q}, sum by ({by}) (rate({histogram}_bucket{selector}[{window}])))"


panels = [
    row("Health", 0),
    stat(
        "Throughput",
        'sum(rate(tf_worker_jobs_total{outcome="succeeded"}[1m]))',
        "ops",
        0,
        1,
        4,
        "Jobs completed per second",
        1,
    ),
    stat(
        "Failure rate",
        'sum(rate(tf_worker_jobs_total{outcome=~"retry|timed_out|dead"}[5m])) / '
        'clamp_min(sum(rate(tf_worker_jobs_total{outcome!="released"}[5m])), 1e-9)',
        "percentunit",
        4,
        1,
        4,
        "Failed attempts / all attempts (5m)",
        1,
    ),
    stat(
        "p95 queue wait",
        quantile("0.95", "tf_worker_job_wait_seconds"),
        "s",
        8,
        1,
        4,
        "From due (run_at) to claimed by a worker",
    ),
    stat(
        "Backlog",
        "max(sum by (instance) (tf_queue_depth))",
        "short",
        12,
        1,
        3,
        "Ids waiting in Redis ready lists",
    ),
    stat(
        "Outbox lag",
        "max(tf_outbox_lag_seconds)",
        "s",
        15,
        1,
        3,
        "Oldest job not yet relayed to Redis",
    ),
    stat("Workers up", 'count(up{job="worker"} == 1)', "short", 18, 1, 3),
    stat(
        "Leader",
        "sum(tf_coordinator_is_leader)",
        "short",
        21,
        1,
        3,
        "Coordinators holding the lock: must be exactly 1",
    ),
    row("Throughput & latency", 5),
    ts(
        "Job outcomes per second",
        [
            ('sum(rate(tf_worker_jobs_total{outcome="succeeded"}[1m]))', "succeeded"),
            ('sum(rate(tf_worker_jobs_total{outcome="retry"}[1m]))', "retry"),
            ('sum(rate(tf_worker_jobs_total{outcome="timed_out"}[1m]))', "timed out"),
            ('sum(rate(tf_worker_jobs_total{outcome="dead"}[1m]))', "dead"),
            ('sum(rate(tf_worker_jobs_total{outcome="released"}[1m]))', "handed back"),
        ],
        "ops",
        0,
        6,
        stack=True,
    ),
    ts(
        "Queue wait (due → claimed)",
        [
            (quantile(q, "tf_worker_job_wait_seconds", window="1m"), label)
            for q, label in (("0.50", "p50"), ("0.95", "p95"), ("0.99", "p99"))
        ],
        "s",
        12,
        6,
    ),
    ts(
        "Handler run time p95 by job type",
        [(quantile("0.95", "tf_worker_job_run_seconds", by="le, type"), "{{type}}")],
        "s",
        0,
        14,
    ),
    ts(
        "API latency p95 by route",
        [
            (
                quantile(
                    "0.95",
                    "tf_http_request_duration_seconds",
                    by="le, route",
                    selector='{route!~"/metrics|/healthz"}',
                ),
                "{{route}}",
            )
        ],
        "s",
        12,
        14,
    ),
    row("Queues & pipeline", 22),
    ts(
        "Ready queue depth", [("max by (queue) (tf_queue_depth)", "{{queue}}")], "short", 0, 23, w=8
    ),
    ts(
        "Jobs by state (Postgres)",
        [('max by (state) (tf_jobs{state=~"queued|scheduled|running|retrying"})', "{{state}}")],
        "short",
        8,
        23,
        w=8,
    ),
    ts(
        "Pipeline throughput",
        [
            ("sum(rate(tf_jobs_enqueued_total[1m]))", "enqueued (API)"),
            ("sum(rate(tf_outbox_relayed_total[1m]))", "relayed (outbox → Redis)"),
            ("sum(rate(tf_jobs_promoted_total[1m]))", "promoted (delayed → ready)"),
        ],
        "ops",
        16,
        23,
        w=8,
    ),
    row("Reliability", 31),
    ts(
        "Recovered jobs (dead workers)",
        [
            (
                "sum by (source, outcome) (increase(tf_recovered_jobs_total[5m]))",
                "{{source}} · {{outcome}}",
            )
        ],
        "short",
        0,
        32,
        w=8,
        bars=True,
    ),
    ts(
        "Callbacks",
        [("sum by (result) (rate(tf_callbacks_total[5m]))", "{{result}}")],
        "ops",
        8,
        32,
        w=8,
    ),
    ts(
        "Dead letter & Redis rebuilds",
        [
            ('max(tf_jobs{state="dead"})', "dead jobs"),
            ("sum(increase(tf_redis_rebuilds_total[5m]))", "Redis rebuilds (5m)"),
        ],
        "short",
        16,
        32,
        w=8,
    ),
]

dashboard = {
    "uid": "taskflow-overview",
    "title": "TaskFlow overview",
    "tags": ["taskflow"],
    "timezone": "browser",
    "refresh": "5s",
    "time": {"from": "now-30m", "to": "now"},
    "schemaVersion": 39,
    "version": 1,
    "editable": False,
    "graphTooltip": 1,
    "panels": panels,
    "description": (
        "Throughput, latency, backlog and reliability of TaskFlow. Monochrome by design."
    ),
}

if __name__ == "__main__":
    OUT.write_text(json.dumps(dashboard, indent=2) + "\n")
    print(f"wrote {OUT} ({len(panels)} panels)")
