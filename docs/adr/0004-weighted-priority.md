# 0004. Weighted random priority (6:3:1) instead of strict priority

**Status:** Accepted

## Context
Jobs go to `high`, `default` or `low`. With **strict** priority (always drain `high` first), a
steady stream of high-priority jobs starves `low` indefinitely, a classic production failure.

## Decision
`dequeue.lua` chooses among the **non-empty, non-paused** queues with probability proportional to
their weights, 6:3:1 by default. Empty queues don't use up their share. Weights are configurable
per worker (`--queues "high:6,default:3,low:1"` or `WORKER_QUEUES`), and a weight of 0 removes a
queue from that worker.

## Consequences
- With all three queues busy, `high` gets about 60%, `default` about 30% and `low` about 10% of
  dequeues; `low` can't starve.
- `high` is *preferred*, not absolute: a high-priority job can wait behind a few lower-priority
  ones. That is acceptable for background work.
- No ordering guarantee within or across queues (documented in [design.md](../design.md)).
- Per-worker weights double as a routing tool, e.g. a worker that serves only `high`.

## Alternatives considered
- **Strict priority:** simple, but starves lower queues.
- **Round-robin:** fair, but ignores priority entirely.
- **Per-queue worker pools:** strong isolation, but idle capacity in one pool can't help another.
