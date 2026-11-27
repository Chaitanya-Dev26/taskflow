# 0005. Coordinator leader election with a Postgres advisory lock

**Status:** Accepted

## Context
The coordinator runs background loops (outbox relay, promoter, reaper, sweeps, scheduler,
callbacks, Redis rebuild). One instance is a single point of failure; two instances doing the same
work duplicate effort and make "who is in charge" unclear.

## Decision
Every coordinator tries `pg_try_advisory_lock` on a fixed key over a dedicated connection. The
holder is the **leader** and runs the loops; others are **hot standbys** that retry every 2 s. The
lock is session-level, so it is released automatically when the leader's connection drops (crash,
`kill -9`, network loss), and a standby takes over. The leader also health-checks its lock
connection and steps down if it is lost. Leadership is exposed as the `tf_coordinator_is_leader`
metric.

## Consequences
- No extra infrastructure (ZooKeeper, etcd, Redis locks with TTL tuning): Postgres is already
  required.
- Failover takes roughly the retry interval once Postgres notices the closed connection. The chaos
  suite kills the leader under load and checks that no job is lost.
- **Correctness does not depend on the lock:** every loop is already safe to run concurrently
  (`SKIP LOCKED`, atomic Lua, unique cron fire keys). If two leaders ever overlapped briefly, the
  result would be duplicate work, not duplicate or lost jobs.

## Alternatives considered
- **Redis lock (`SET NX PX`, Redlock):** needs TTL tuning and is lost exactly when Redis is wiped,
  one of the failures TaskFlow must survive.
- **Run all coordinators active with sharded work:** more throughput, more complexity; not needed
  at this scale.
- **Kubernetes leases:** ties the project to Kubernetes, an explicit non-goal.
