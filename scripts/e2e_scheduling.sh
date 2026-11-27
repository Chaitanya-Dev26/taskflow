#!/usr/bin/env bash
# End-to-end checks for Phase 3 (scheduling) against a running stack:
#   docker compose up -d --build --scale worker=2
# Checks: delayed job timing, pause/resume, cron firing, coordinator leader failover.
set -euo pipefail
BASE=${BASE:-http://localhost:8080}
K="X-API-Key: ${TASKFLOW_API_KEY:-dev-secret-key}"
H='Content-Type: application/json'
cd "$(dirname "$0")/.."

j() { python3 -c "import sys,json;d=json.load(sys.stdin);print($1)"; }
state() { curl -s "$BASE/v1/jobs/$1" -H "$K" | j 'd["job"]["state"]'; }
wait_state() { # id state timeout_s
  local t0=$SECONDS
  while [ "$(state "$1")" != "$2" ]; do
    [ $((SECONDS - t0)) -ge "$3" ] && { echo "FAIL: $1 not $2 within $3s (is $(state "$1"))"; exit 1; }
    sleep 0.2
  done
}

echo "== 1. delayed job (delay_ms=3000) runs no earlier than 3s"
ID=$(curl -s -XPOST "$BASE/v1/jobs" -H "$K" -H "$H" -d '{"type":"noop","delay_ms":3000}' | j 'd["job"]["id"]')
[ "$(state "$ID")" = scheduled ] || { echo "FAIL: expected scheduled"; exit 1; }
T0=$(python3 -c 'import time;print(time.time())')
wait_state "$ID" succeeded 10
python3 - "$T0" "$(curl -s "$BASE/v1/jobs/$ID" -H "$K")" <<'PY'
import sys, json, datetime as dt
job = json.loads(sys.argv[2])["job"]
created = dt.datetime.fromisoformat(job["created_at"].replace("Z", "+00:00"))
started = dt.datetime.fromisoformat(job["started_at"].replace("Z", "+00:00"))
lag = (started - created).total_seconds()
print(f"   created->started: {lag:.2f}s")
assert 3.0 <= lag < 4.5, lag
PY

echo "== 2. pause/resume: a paused queue holds jobs, resume releases them"
curl -s -XPOST "$BASE/v1/queues/default/pause" -H "$K" >/dev/null
ID=$(curl -s -XPOST "$BASE/v1/jobs" -H "$K" -H "$H" -d '{"type":"noop"}' | j 'd["job"]["id"]')
sleep 2
[ "$(state "$ID")" = queued ] || { echo "FAIL: ran while paused"; exit 1; }
echo "   still queued after 2s while paused"
curl -s -XPOST "$BASE/v1/queues/default/resume" -H "$K" >/dev/null
wait_state "$ID" succeeded 5
echo "   ran after resume"

echo "== 3. cron: a schedule firing every 2s (6-field cron) creates jobs"
SID=$(curl -s -XPOST "$BASE/v1/schedules" -H "$K" -H "$H" \
  -d "{\"name\":\"e2e-$RANDOM\",\"cron_expr\":\"*/2 * * * * *\",\"job_type\":\"noop\"}" | j 'd["schedule"]["id"]')
sleep 7
N=$(docker compose exec -T postgres psql -U taskflow -tAc "select count(*) from jobs where schedule_id='$SID' and state='succeeded'")
curl -s -XDELETE "$BASE/v1/schedules/$SID" -H "$K" >/dev/null
echo "   fired and succeeded: $N jobs in ~7s"
[ "$N" -ge 3 ] && [ "$N" -le 4 ] || { echo "FAIL: expected 3-4 fires"; exit 1; }

echo "== 4. leader failover: stop the leader (it stays down); the standby must take over"
holder_ip() {
  docker compose exec -T postgres psql -U taskflow -tAc \
    "select host(client_addr) from pg_locks l join pg_stat_activity a using (pid)
      where l.locktype = 'advisory' and l.granted
        and l.objid = (7461726001::bigint & 4294967295)::oid" | tr -d ' \r'
}
OLD_IP=$(holder_ip)
LEADER=""
for c in $(docker compose ps -q coordinator); do
  ip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$c")
  [ "$ip" = "$OLD_IP" ] && LEADER=$c
done
[ -n "$LEADER" ] || { echo "FAIL: could not find the lock holder"; exit 1; }
echo "   leader ${LEADER:0:12} ($OLD_IP); stopping it"
T0=$SECONDS
docker stop -t 10 "$LEADER" >/dev/null
until NEW_IP=$(holder_ip) && [ -n "$NEW_IP" ] && [ "$NEW_IP" != "$OLD_IP" ]; do
  [ $((SECONDS - T0)) -ge 20 ] && { echo "FAIL: no standby took over"; exit 1; }
  sleep 0.2
done
echo "   standby ($NEW_IP) took over within $((SECONDS - T0))s"
ID=$(curl -s -XPOST "$BASE/v1/jobs" -H "$K" -H "$H" -d '{"type":"noop","delay_ms":500}' | j 'd["job"]["id"]')
wait_state "$ID" succeeded 10
echo "   delayed job promoted and run by the new leader"
docker start "$LEADER" >/dev/null  # old leader rejoins as standby

echo "ALL SCHEDULING E2E CHECKS PASSED"
