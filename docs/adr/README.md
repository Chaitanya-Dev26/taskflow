# Architecture decision records

Short records of the decisions that shape TaskFlow: the context, what was chosen, what it costs
and what else was considered. The system as a whole is described in [design.md](../design.md).

| # | Decision | Status |
|---|---|---|
| [0001](0001-postgres-source-of-truth.md) | PostgreSQL is the source of truth; Redis is a disposable index | Accepted |
| [0002](0002-transactional-outbox.md) | Jobs reach Redis through a transactional outbox | Accepted |
| [0003](0003-redis-lists-and-lua.md) | Redis lists + Lua scripts, not Redis Streams | Accepted |
| [0004](0004-weighted-priority.md) | Weighted random priority (6:3:1) instead of strict priority | Accepted |
| [0005](0005-advisory-lock-leader-election.md) | Coordinator leader election with a Postgres advisory lock | Accepted |
| [0006](0006-at-least-once-with-idempotency.md) | At-least-once delivery, with idempotency keys on submission | Accepted |
| [0007](0007-http-target-mode.md) | HTTP target mode with HMAC-signed requests | Accepted |
| [0008](0008-hand-back-unknown-job-types.md) | Workers hand back jobs they can't run instead of failing them | Accepted |
