"""Background heartbeat: proves to the coordinator's reaper that this worker is alive."""

from __future__ import annotations

import threading

import redis

from .logging import get_logger
from .store import Store


class Heartbeat:
    """Every `interval_s`: SET tf:alive:{id} EX ttl_s, and update workers.last_heartbeat_at.

    If this process dies (kill -9, OOM, host loss), the key expires after `ttl_s` and the
    reaper recovers the jobs in this worker's processing list.
    """

    def __init__(
        self,
        worker_id: str,
        redis_client: redis.Redis,
        store: Store,
        interval_s: float,
        ttl_s: int,
    ) -> None:
        self.worker_id = worker_id
        self.redis = redis_client
        self.store = store
        self.interval_s = interval_s
        self.ttl_s = ttl_s
        self.alive_key = f"tf:alive:{worker_id}"
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._loop, name="heartbeat", daemon=True)
        self.log = get_logger(worker_id=worker_id)

    def start(self) -> None:
        # Alive key BEFORE joining tf:workers, so the reaper never sees us without it.
        self.beat()
        self.redis.sadd("tf:workers", self.worker_id)
        self._thread.start()

    def beat(self) -> None:
        self.redis.set(self.alive_key, "1", ex=self.ttl_s)
        try:
            self.store.heartbeat(self.worker_id)
        except Exception as exc:  # noqa: BLE001 - Postgres hiccup must not stop the Redis beat
            self.log.warning("heartbeat db update failed", error=str(exc))

    def _loop(self) -> None:
        while not self._stop.wait(self.interval_s):
            try:
                self.beat()
            except Exception as exc:  # noqa: BLE001 - keep beating through transient errors
                self.log.warning("heartbeat failed", error=str(exc))

    def stop(self, deregister: bool = True) -> None:
        """Stop beating. With deregister=True (clean shutdown) remove ourselves immediately."""
        self._stop.set()
        if self._thread.is_alive():
            self._thread.join(timeout=self.interval_s + 1)
        if deregister:
            self.redis.srem("tf:workers", self.worker_id)
            self.redis.delete(self.alive_key)
