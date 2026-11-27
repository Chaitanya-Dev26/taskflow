#!/bin/sh
# Redis entrypoint for TaskFlow: never let a damaged append-only file keep Redis (and with it
# all of TaskFlow) down after an unclean shutdown (ISSUE-028).
#
# Redis is disposable in TaskFlow's design: Postgres is the source of truth and the
# coordinator rebuilds every queue from it when the `tf:epoch` marker is missing. So:
#   1. if the AOF is damaged, repair it with Redis' own tool (drops the damaged tail), then
#   2. delete tf:epoch once Redis is up, forcing an immediate rebuild of anything the repair
#      may have dropped.
set -u
MANIFEST=/data/appendonlydir/appendonly.aof.manifest
REPAIRED=0
if [ -f "$MANIFEST" ] && ! redis-check-aof "$MANIFEST" > /tmp/aof-check.log 2>&1; then
  echo "taskflow: append-only file is damaged; repairing it (queues will be rebuilt from Postgres)"
  tail -n 3 /tmp/aof-check.log
  yes | redis-check-aof --fix "$MANIFEST" > /tmp/aof-fix.log 2>&1 || true
  tail -n 2 /tmp/aof-fix.log
  REPAIRED=1
fi
if [ "$REPAIRED" = 1 ]; then
  (
    # Wait for a real PONG: while Redis is still LOADING the dataset, redis-cli prints an
    # error but exits 0, and a DEL sent then is rejected (the old epoch would survive).
    until [ "$(redis-cli ping 2>/dev/null)" = "PONG" ]; do sleep 0.2; done
    until [ "$(redis-cli EXISTS tf:epoch 2>/dev/null)" = "0" ]; do
      redis-cli DEL tf:epoch > /dev/null 2>&1
      sleep 0.2
    done
    echo "taskflow: tf:epoch cleared, coordinator will rebuild queues from Postgres"
  ) &
fi
exec redis-server --appendonly yes --appendfsync everysec
