#!/usr/bin/env bash
# SDK type compatibility check: install the packed SDK into a throwaway "customer" project and
# type-check compat/usage.ts with several TypeScript versions (oldest supported → newest).
#   npm run test:compat                       # default versions
#   TS_VERSIONS="5.0.4 5.9.3" npm run test:compat
set -euo pipefail
cd "$(dirname "$0")/.."
VERSIONS=${TS_VERSIONS:-"5.0.4 5.4.5 5.9.3 7.0.2"}

npm run build --silent
TARBALL="$PWD/$(npm pack --silent | tail -1)"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
cp compat/usage.ts compat/tsconfig.json "$WORK/"
cd "$WORK"
echo '{"name":"sdk-compat-check","private":true,"type":"module"}' > package.json
npm install --silent --no-audit --no-fund "$TARBALL" @types/node@20 > /dev/null

fail=0
for v in $VERSIONS; do
  npm install --silent --no-save --no-audit --no-fund "typescript@$v" > /dev/null
  if npx --no-install tsc -p . > out.txt 2>&1; then
    echo "✅ TypeScript $v: customer project type-checks with @taskflow/client"
  else
    echo "❌ TypeScript $v:"; head -20 out.txt; fail=1
  fi
done
exit $fail
