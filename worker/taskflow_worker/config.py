"""Worker settings, read from environment variables."""

from __future__ import annotations

import os
from pathlib import Path

from pydantic import BaseModel, Field

_REPO_LUA = Path(__file__).resolve().parents[2] / "lua"

DEFAULT_WEIGHTS = {"high": 6, "default": 3, "low": 1}


def parse_queues(spec: str) -> dict[str, int]:
    """Parse "high:6,default:3,low:1" (weights optional: "high,default" uses known defaults).

    Order is preserved; it is the tie-break order inside dequeue.lua.
    """
    out: dict[str, int] = {}
    for part in spec.split(","):
        part = part.strip()
        if not part:
            continue
        name, _, weight = part.partition(":")
        name = name.strip()
        out[name] = int(weight) if weight else DEFAULT_WEIGHTS.get(name, 1)
        if out[name] < 0:
            raise ValueError(f"queue weight must be >= 0: {part!r}")
    if not out:
        raise ValueError("at least one queue is required")
    return out


class Settings(BaseModel):
    database_url: str = "postgresql://taskflow:taskflow@localhost:55432/taskflow"
    redis_url: str = "redis://localhost:56379"
    lua_dir: Path = _REPO_LUA
    # Queue name -> dequeue weight. Insertion order is preserved.
    queues: dict[str, int] = Field(default_factory=lambda: dict(DEFAULT_WEIGHTS))
    idle_sleep_min_ms: int = 5
    idle_sleep_max_ms: int = 200
    log_level: str = "info"
    retry_base_ms: int = 1000
    retry_cap_ms: int = 300_000
    heartbeat_interval_s: float = 5.0
    alive_ttl_s: int = 15
    signing_secret: str = "dev-signing-secret-change-me"
    allow_private_targets: bool = False
    # Worker role (ISSUE-021): False = this worker runs only its Python handlers and hands
    # HTTP-target jobs back to workers that can reach the targets.
    http_targets: bool = True
    metrics_port: int = 9100  # 0 disables the /metrics endpoint
    # A job this worker can't run is released back to the queue (another worker may have the
    # handler). It is dead-lettered this long after the first hand-back if none has run it.
    unknown_type_grace_s: int = 600
    unknown_type_retry_ms: int = 1000

    @classmethod
    def from_env(cls) -> Settings:
        env = os.environ
        data: dict[str, object] = {}
        if v := env.get("DATABASE_URL"):
            data["database_url"] = v
        if v := env.get("REDIS_URL"):
            data["redis_url"] = v
        if v := env.get("LUA_DIR"):
            data["lua_dir"] = Path(v)
        if v := env.get("WORKER_QUEUES"):
            data["queues"] = parse_queues(v)
        if v := env.get("LOG_LEVEL"):
            data["log_level"] = v
        for key, field in (
            ("RETRY_BASE_MS", "retry_base_ms"),
            ("RETRY_CAP_MS", "retry_cap_ms"),
            ("HEARTBEAT_INTERVAL_S", "heartbeat_interval_s"),
            ("ALIVE_TTL_S", "alive_ttl_s"),
            ("TASKFLOW_SIGNING_SECRET", "signing_secret"),
            ("ALLOW_PRIVATE_TARGETS", "allow_private_targets"),
            ("UNKNOWN_TYPE_GRACE_S", "unknown_type_grace_s"),
            ("WORKER_HTTP_TARGETS", "http_targets"),
            ("METRICS_PORT", "metrics_port"),
        ):
            if v := env.get(key):
                data[field] = v
        return cls.model_validate(data)
