# 0003. Redis lists + Lua scripts, not Redis Streams

**Status:** Accepted

## Context
Workers need to take one job id from one of three priority queues, skip paused queues, and record
which worker holds it, without races between workers. Redis offers lists (with `LMOVE`) and
Streams (consumer groups with a pending entries list).

## Decision
Use one **list per priority** (`tf:q:high`, `tf:q:default`, `tf:q:low`), a **sorted set** for
delayed jobs, and a **processing list per worker**. Two Lua scripts in `lua/`, shared by the Node
coordinator and the Python workers, do the multi-key operations atomically:
- `dequeue.lua` picks a queue by weight among non-empty, non-paused queues and `LMOVE`s an id into
  the worker's processing list.
- `promote.lua` moves due delayed members to their ready lists.

The caller passes the random number to `dequeue.lua`, so the script stays deterministic.

## Consequences
- Taking a job and recording who holds it is a single atomic step; a worker that dies leaves its
  ids in a list the reaper can read.
- Weighted choice across queues happens in one round trip.
- Lists have no built-in acknowledgement or redelivery; TaskFlow provides that itself (heartbeats,
  reaper, Postgres claims), and needed to anyway because Postgres is the source of truth.
- When Redis flushes its script cache, `NOSCRIPT` errors are handled by re-sending the script
  (covered by a test).

## Alternatives considered
- **Redis Streams with consumer groups:** built-in pending lists and `XAUTOCLAIM`, but one stream
  per priority still needs custom cross-stream selection. Pending-entry state would duplicate what
  Postgres already tracks, and `XAUTOCLAIM` reclaims by idle time, not by worker liveness.
- **Blocking pops:** `BLMOVE` watches a single list. `BLMPOP` watches several but always takes
  from the first non-empty one (strict priority) and can't atomically record the id in a
  processing list. Workers instead poll `dequeue.lua`, waiting 5 ms when idle and doubling up to
  200 ms.
