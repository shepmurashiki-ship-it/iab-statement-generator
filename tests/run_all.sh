#!/usr/bin/env bash
# Full verification suite. Exit 0 = everything passed.
#
#   ./tests/run_all.sh
#   PLAYWRIGHT_MODULE=/path/to/node_modules/playwright ./tests/run_all.sh
set -uo pipefail
cd "$(dirname "$0")/.."

STATUS=0
run() {
  local name="$1"; shift
  echo
  echo "════ $name ════"
  "$@"
  local rc=$?
  echo "── $name exit=$rc"
  [ $rc -ne 0 ] && STATUS=1
  return 0
}

run "bundle round-trip (byte-exactness)"  python3 tests/test_bundle_roundtrip.py
run "index.html is in step with src/"     python3 tools/bundle.py check
run "secret + deployment scan"            ./tests/scan_secrets.sh
run "statement output (real PDFs)"        node tests/verify_pdfs.mjs
run "supabase flows + role permissions"   node tests/verify_supabase_flows.mjs

echo
if [ $STATUS -eq 0 ]; then
  echo "ALL SUITES PASSED"
else
  echo "ONE OR MORE SUITES FAILED"
fi
exit $STATUS
