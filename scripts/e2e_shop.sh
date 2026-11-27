#!/usr/bin/env bash
# End-to-end checks for the example shop (Phase 5d):
#   docker compose --profile example up -d --build --scale worker=2
# Verifies every integration path between a customer app and TaskFlow.
set -euo pipefail
SHOP=${SHOP:-http://localhost:3200}
API=${API:-http://localhost:8080}
K="X-API-Key: ${TASKFLOW_API_KEY:-dev-secret-key}"
H='Content-Type: application/json'

j() { python3 -c "import sys,json;d=json.load(sys.stdin);print($1)"; }
job() { curl -s "$API/v1/jobs/$1" -H "$K"; }
wait_final() { local t0=$SECONDS; while :; do
  s=$(job "$1" | j 'd["job"]["state"]')
  case $s in succeeded|dead|cancelled) echo "$s"; return;; esac
  [ $((SECONDS - t0)) -ge "$2" ] && { echo "TIMEOUT($s)"; return; }; sleep 0.5; done; }
order_status() { curl -s "$SHOP/api/state" | python3 -c "import sys,json;d=json.load(sys.stdin);o=[o for o in d['orders'] if o['id']=='$1'][0];print(o['status'], o.get('invoiceId') or '-', o['invoiceAttempts'])"; }

EMAIL="ada+$RANDOM@example.com"
echo "== 1. signup -> send_welcome_email runs on the SHOP's own worker (Python worker mode)"
A=$(curl -s -XPOST "$SHOP/api/signup" -H "$H" -d "{\"email\":\"$EMAIL\"}" | j 'd["jobId"]')
B=$(curl -s -XPOST "$SHOP/api/signup" -H "$H" -d "{\"email\":\"$EMAIL\"}" | j 'd["jobId"]')
[ "$A" = "$B" ] || { echo "FAIL: double signup created two jobs"; exit 1; }
[ "$(wait_final "$A" 30)" = succeeded ] || { echo "FAIL: welcome email"; exit 1; }
job "$A" | j '"   worker=%s result=%s (double signup -> same job %s)" % (d["job"]["worker_id"], d["job"]["result"], d["job"]["id"][:8])'

echo "== 2. buy -> make_invoice dispatched back INTO the shop (HTTP target) + signed callback"
O=$(curl -s -XPOST "$SHOP/api/checkout" -H "$H" -d '{"productId":"notebook"}' | j 'd["order"]["id"]+" "+d["jobId"]')
OID=${O% *}; JID=${O#* }
[ "$(wait_final "$JID" 30)" = succeeded ] || { echo "FAIL: invoice"; exit 1; }
sleep 2.5   # callback delivery (coordinator loop: 1s)
read -r st inv att <<< "$(order_status "$OID")"
echo "   $OID: status=$st invoice=$inv attempts=$att"
[ "$st" = invoiced ] || { echo "FAIL: order not marked invoiced by the callback"; exit 1; }

echo "== 3. flaky product -> 503, 503, then 200: TaskFlow retries with backoff"
O=$(curl -s -XPOST "$SHOP/api/checkout" -H "$H" -d '{"productId":"headphones"}' | j 'd["order"]["id"]+" "+d["jobId"]')
OID=${O% *}; JID=${O#* }
[ "$(wait_final "$JID" 60)" = succeeded ] || { echo "FAIL: flaky invoice"; exit 1; }
sleep 2.5
read -r st inv att <<< "$(order_status "$OID")"
job "$JID" | python3 -c 'import sys,json; d=json.load(sys.stdin); print("   attempts: " + ", ".join(str(a["attempt_no"]) + ":" + str(a["outcome"]) for a in d["job"]["attempts_detail"]))'
[ "$st" = invoiced ] && [ "$att" = 3 ] || { echo "FAIL: expected invoiced on attempt 3, got $st/$att"; exit 1; }

echo "== 4. the shop rejects requests that are not signed by TaskFlow"
CODE=$(curl -s -o /dev/null -w '%{http_code}' -XPOST "$SHOP/api/jobs/invoice" -H "$H" -H 'X-TaskFlow-Signature: t=1,v1=00' -d '{"job_id":"x","attempt":1,"payload":{"orderId":"ORD-0001"}}')
CODE2=$(curl -s -o /dev/null -w '%{http_code}' -XPOST "$SHOP/api/taskflow/callback" -H "$H" -d '{"event":"job.succeeded","job":{"id":"x"}}')
[ "$CODE" = 401 ] && [ "$CODE2" = 401 ] || { echo "FAIL: forged requests accepted ($CODE/$CODE2)"; exit 1; }
echo "   forged dispatch -> $CODE, unsigned callback -> $CODE2"

echo "== 5. cron registered by the shop at startup; run it now -> sales_report on the shop worker"
SID=$(curl -s "$API/v1/schedules" -H "$K" | python3 -c 'import sys,json;print([s for s in json.load(sys.stdin)["schedules"] if s["name"]=="shop-nightly-sales-report"][0]["id"])')
R=$(curl -s -XPOST "$API/v1/schedules/$SID/trigger" -H "$K" | j 'd["job"]["id"]')
[ "$(wait_final "$R" 30)" = succeeded ] || { echo "FAIL: sales_report"; exit 1; }
job "$R" | j '"   result=%s" % d["job"]["result"]'

echo "ALL SHOP E2E CHECKS PASSED"
