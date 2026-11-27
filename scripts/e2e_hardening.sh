#!/usr/bin/env bash
# End-to-end checks for Phase 4 (hardening) against a running stack:
#   docker compose up -d --build --scale worker=2
# Checks: idempotency keys, cancel, FLUSHALL during load, worker death after a Redis wipe.
set -euo pipefail
BASE=${BASE:-http://localhost:8080}
K="X-API-Key: ${TASKFLOW_API_KEY:-dev-secret-key}"
H='Content-Type: application/json'
cd "$(dirname "$0")/.."

j() { python3 -c "import sys,json;d=json.load(sys.stdin);print($1)"; }
state() { curl -s "$BASE/v1/jobs/$1" -H "$K" | j 'd["job"]["state"]'; }
wait_state() { local t0=$SECONDS; while [ "$(state "$1")" != "$2" ]; do
  [ $((SECONDS - t0)) -ge "$3" ] && { echo "FAIL: $1 not $2 within $3s (is $(state "$1"))"; exit 1; }; sleep 0.5; done; }
redis() { docker compose exec -T redis redis-cli "$@"; }

echo "== 1. idempotency: the same key + body twice -> one job"
KEY="e2e-$RANDOM$RANDOM"
A=$(curl -s -XPOST "$BASE/v1/jobs" -H "$K" -H "$H" -H "Idempotency-Key: $KEY" -d '{"type":"noop","payload":{"n":1}}' | j 'd["job"]["id"]')
B=$(curl -s -XPOST "$BASE/v1/jobs" -H "$K" -H "$H" -H "Idempotency-Key: $KEY" -d '{"type":"noop","payload":{"n":1}}' | j 'd["job"]["id"]')
CODE=$(curl -s -o /dev/null -w '%{http_code}' -XPOST "$BASE/v1/jobs" -H "$K" -H "$H" -H "Idempotency-Key: $KEY" -d '{"type":"noop","payload":{"n":2}}')
[ "$A" = "$B" ] && [ "$CODE" = 409 ] || { echo "FAIL: $A $B $CODE"; exit 1; }
echo "   same id ($A); different body -> 409"

echo "== 2. cancel: a cancelled delayed job never runs"
ID=$(curl -s -XPOST "$BASE/v1/jobs" -H "$K" -H "$H" -d '{"type":"noop","delay_ms":1500}' | j 'd["job"]["id"]')
curl -s -XPOST "$BASE/v1/jobs/$ID/cancel" -H "$K" >/dev/null
sleep 3
[ "$(state "$ID")" = cancelled ] || { echo "FAIL: cancelled job changed state"; exit 1; }
echo "   still cancelled 1.5s after its run time"

echo "== 3. FLUSHALL while 400 jobs are being submitted (incl. delayed + retrying ones)"
OUT=$(mktemp)
python3 scripts/smoke.py --jobs 400 --flaky 20 --timeout 120 > "$OUT" 2>&1 &
SMOKE=$!
sleep 0.4
redis FLUSHALL >/dev/null
echo "   Redis wiped (queues, delayed set, processing lists, worker registry, epoch)"
wait $SMOKE && RC=0 || RC=$?
cat "$OUT"; rm -f "$OUT"
[ $RC -eq 0 ] || { echo "FAIL: smoke after FLUSHALL"; exit 1; }
docker compose logs --since 2m coordinator 2>&1 | grep -o '"requeued":[0-9]*,"msg":"redis epoch missing[^"]*"' | tail -1 | sed 's/^/   coordinator: /'

echo "== 4. worker dies AFTER a Redis wipe (no processing list left): Postgres sweep recovers"
ID=$(curl -s -XPOST "$BASE/v1/jobs" -H "$K" -H "$H" -d '{"type":"slow_task","payload":{"seconds":4},"queue":"high"}' | j 'd["job"]["id"]')
wait_state "$ID" running 10
redis FLUSHALL >/dev/null
WID=$(curl -s "$BASE/v1/jobs/$ID" -H "$K" | j 'd["job"]["worker_id"]')
HOST=${WID%%-*}
# `|| true`: under `set -o pipefail` a non-matching last iteration would otherwise abort the script.
C=$(docker ps --format '{{.ID}}' | while read -r c; do
  if [ "$(docker inspect -f '{{.Config.Hostname}}' "$c")" = "$HOST" ]; then echo "$c"; fi
done || true)
[ -n "$C" ] || { echo "FAIL: no container for worker $WID"; exit 1; }
docker kill -s KILL "$C" >/dev/null
T0=$SECONDS
echo "   wiped Redis, then killed worker ${C:0:12} mid-job; waiting for the sweep (stale after 60s)"
wait_state "$ID" succeeded 120
echo "   recovered and succeeded after $((SECONDS - T0))s"
curl -s "$BASE/v1/jobs/$ID" -H "$K" | python3 -c '
import sys,json
for a in json.load(sys.stdin)["job"]["attempts_detail"]: print("   attempt",a["attempt_no"],a["outcome"],a["error"] or "")'
docker compose up -d --scale worker=2 >/dev/null 2>&1

echo "ALL HARDENING E2E CHECKS PASSED"
