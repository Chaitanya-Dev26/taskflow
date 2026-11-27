"""Worker settings, read from environment variables."""

from __future__ import annotations

import os
from pathlib import Path

from pydantic import BaseModel, Field

_REPO_LUA = Path(__file__).resolve().parents[2] / "lua"


class Settings(BaseModel):
    database_url: str = "postgresql://taskflow:taskflow@localhost:55432/taskflow"
    redis_url: str = "redis://localhost:56379"
    lua_dir: Path = _REPO_LUA
    queues: list[str] = Field(default_factory=lambda: ["high", "default", "low"])
    idle_sleep_min_ms: int = 5
    idle_sleep_max_ms: int = 200
    log_level: str = "info"
    retry_base_ms: int = 1000
    retry_cap_ms: int = 300_000
    heartbeat_interval_s: float = 5.0
    alive_ttl_s: int = 15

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
            data["queues"] = [q.strip() for q in v.split(",") if q.strip()]
        if v := env.get("LOG_LEVEL"):
            data["log_level"] = v
        for key, field in (
            ("RETRY_BASE_MS", "retry_base_ms"),
            ("RETRY_CAP_MS", "retry_cap_ms"),
            ("HEARTBEAT_INTERVAL_S", "heartbeat_interval_s"),
            ("ALIVE_TTL_S", "alive_ttl_s"),
        ):
            if v := env.get(key):
                data[field] = v
        return cls.model_validate(data)
