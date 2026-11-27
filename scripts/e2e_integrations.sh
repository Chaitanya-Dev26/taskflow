#!/usr/bin/env bash
# End-to-end checks for Phase 5a: HTTP target mode + signed result callbacks.
# Starts scripts/demo_receiver.py on the host (port 9911) as "the company's app";
# the dockerized workers/coordinator reach it via host.docker.internal.
set -euo pipefail
BASE=${BASE:-http://localhost:8080}
K="X-API-Key: ${TASKFLOW_API_KEY:-dev-secret-key}"
H='Content-Type: application/json'
APP=http://host.docker.internal:9911
cd "$(dirname "$0")/.."

j() { python3 -c "import sys,json;d=json.load(sys.stdin);print($1)"; }
job() { curl -s "$BASE/v1/jobs/$1" -H "$K"; }
wait_final() { local t0=$SECONDS; while :; do
  s=$(job "$1" | j 'd["job"]["state"]')
  case $s in succeeded|dead|cancelled) echo "$s"; return;; esac
  [ $((SECONDS - t0)) -ge "$2" ] && { echo "TIMEOUT($s)"; return; }; sleep 0.3; done; }

echo "== register an HTTP target for job type 'make_invoice'"
SECRET=$(curl -s -XPUT "$BASE/v1/targets/make_invoice" -H "$K" -H "$H" \
  -d "{\"url\":\"$APP/jobs/invoice\",\"timeout_s\":10}" | j 'd["target"].get("secret") or ""')
if [ -z "$SECRET" ]; then  # already existed: rotate to learn a secret
  SECRET=$(curl -s -XPOST "$BASE/v1/targets/make_invoice/rotate-secret" -H "$K" | j 'd["target"]["secret"]')
fi
python3 scripts/demo_receiver.py --port 9911 --target-secret "$SECRET" >/dev/null 2>&1 &
RECV=$!
trap 'kill $RECV 2>/dev/null || true' EXIT
sleep 0.7

echo "== 1. registered target: job type routed to the app, signed with the target's secret"
A=$(curl -s -XPOST "$BASE/v1/jobs" -H "$K" -H "$H" -d "{\"type\":\"make_invoice\",\"payload\":{\"order\":101},\"callback_url\":\"$APP/callback\"}" | j 'd["job"]["id"]')
[ "$(wait_final "$A" 15)" = succeeded ] || { echo "FAIL: registered target job"; exit 1; }
job "$A" | j 'd["job"]["result"]' | sed 's/^/   result: /'

echo "== 2. ad-hoc target_url (signed with the global secret)"
B=$(curl -s -XPOST "$BASE/v1/jobs" -H "$K" -H "$H" -d "{\"type\":\"resize_image\",\"payload\":{\"w\":64},\"target_url\":\"$APP/jobs/resize\"}" | j 'd["job"]["id"]')
[ "$(wait_final "$B" 15)" = succeeded ] || { echo "FAIL: ad-hoc target job"; exit 1; }
echo "   succeeded"

echo "== 3. app returns 422 -> permanent failure (no retries), callback reports job.dead"
C=$(curl -s -XPOST "$BASE/v1/jobs" -H "$K" -H "$H" -d "{\"type\":\"x\",\"max_attempts\":5,\"target_url\":\"$APP/jobs/x?fail=422\",\"callback_url\":\"$APP/callback\"}" | j 'd["job"]["id"]')
[ "$(wait_final "$C" 15)" = dead ] || { echo "FAIL: 422"; exit 1; }
job "$C" | j '"   attempts=%s error=%s" % (d["job"]["attempts"], d["job"]["last_error"][:60])'

echo "== 4. app returns 500 -> retried with backoff, then dead after max_attempts=2"
D=$(curl -s -XPOST "$BASE/v1/jobs" -H "$K" -H "$H" -d "{\"type\":\"x\",\"max_attempts\":2,\"target_url\":\"$APP/jobs/x?fail=500\"}" | j 'd["job"]["id"]')
[ "$(wait_final "$D" 20)" = dead ] || { echo "FAIL: 500"; exit 1; }
job "$D" | j '"   attempts=%s" % d["job"]["attempts"]'

echo "== 5. callbacks delivered and signed"
sleep 2.5
curl -s localhost:9911/received | python3 -c '
import sys, json
recs = json.load(sys.stdin)
targets = [r for r in recs if r["kind"] == "target"]
cbs = [r for r in recs if r["kind"] == "callback"]
assert all(r["valid_signature"] for r in recs), "every request must carry a valid signature"
events = sorted(r["body"]["event"] for r in cbs)
print(f"   target requests: {len(targets)} (all signatures valid)")
print(f"   callbacks: {events}")
assert events == ["job.dead", "job.succeeded"], events
'
echo "ALL INTEGRATION E2E CHECKS PASSED"
