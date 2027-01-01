#!/usr/bin/env bash
# The website is the front page, and the real dashboard is behind it:
#   docker compose up -d --build
set -euo pipefail
WEB=${WEB:-http://localhost:3100}

wait_for() { curl -fsS --retry 40 --retry-delay 1 --retry-all-errors -o /dev/null "$WEB$1" 2> /dev/null; }

# Fails unless the address answers with this status, and with this text on the page.
check() {
  local page status
  page=$(mktemp)
  status=$(curl -sS -o "$page" -w '%{http_code}' "$WEB$1")
  if [ "$status" != "$2" ] || ! grep -qF -- "$3" "$page"; then
    echo "FAIL: $1 answered $status, expected $2 with '$3'"
    exit 1
  fi
  echo "   $1 -> $status"
}

wait_for /dashboard
echo "== 1. the website opens first"
check / 200 "Background jobs"
check /pricing/ 200 "Pay when you grow"
check /launch/ 200 "Accounts open with the launch"
check /demo/ 200 "TaskFlow demo"
check /nowhere 404 "Page not found"

echo "== 2. the dashboard is behind it, and reaches the API"
check /dashboard 200 "<title>TaskFlow</title>"
check /dashboard/jobs 200 "TaskFlow"
check /dashboard/api/tf/v1/queues 200 '"queues"'

echo "== 3. the website stays up without the dashboard, and finds it again after a restart"
docker compose stop dashboard > /dev/null 2>&1
check / 200 "Background jobs"
docker compose up -d --force-recreate dashboard > /dev/null 2>&1
wait_for /dashboard
check /dashboard/api/tf/v1/queues 200 '"queues"'
echo "ALL WEBSITE CHECKS PASSED"
