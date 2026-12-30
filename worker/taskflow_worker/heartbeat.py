"""Background heartbeat: proves to the coordinator's reaper that this worker is alive."""

from __future__ import annotations

import threading
from collections.abc import Callable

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
        register: Callable[[Store], None] | None = None,
    ) -> None:
        self.worker_id = worker_id
        self.redis = redis_client
        self.store = store
        self.interval_s = interval_s
        self.ttl_s = ttl_s
        self._register = register  # re-creates this worker's row if it was pruned
        self.alive_key = f"tf:alive:{worker_id}"
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._loop, name="heartbeat", daemon=True)
        self.log = get_logger(worker_id=worker_id)

    def start(self) -> None:
        # beat() sets the alive key BEFORE adding us to tf:workers (pipeline order), so the
        # reaper never sees a registered worker without an alive key.
        self.beat()
        self._thread.start()

    def beat(self) -> None:
        # Pipelined: refresh the alive key AND re-assert registration. Re-adding to tf:workers
        # every beat means that after a Redis wipe, live workers re-register within one
        # interval, so the reaper can still see them if they die later.
        pipe = self.redis.pipeline(transaction=False)
        pipe.set(self.alive_key, "1", ex=self.ttl_s)
        pipe.sadd("tf:workers", self.worker_id)
        pipe.execute()
        try:
            if not self.store.heartbeat(self.worker_id) and self._register is not None:
                self.log.warning("worker row was pruned while frozen; registering again")
                self._register(self.store)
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
