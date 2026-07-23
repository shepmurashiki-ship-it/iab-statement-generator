#!/usr/bin/env bash
# Forbidden-credential and static checks.
#
# Matches credential VALUES, not the words. Documentation and validation code
# must be able to name "service_role" or "sb_secret_" in order to warn about
# them, so a bare mention is not a finding — a populated credential is.
#
# Exit 0 = clean.
set -uo pipefail
cd "$(dirname "$0")/.."

STATUS=0
SCAN_DIRS=(database src tools tests)
SCAN_FILES=(README.md PRIVACY.md IMPLEMENTATION_STATUS.md index.html)
# The vendored library is third-party and contains no project credentials.
EXCLUDE='src/vendor/'

report() { # name, pattern, extra grep args
  local name="$1"; shift
  local hits
  hits=$(grep -rInE "$1" "${SCAN_DIRS[@]}" "${SCAN_FILES[@]}" 2>/dev/null | grep -v "$EXCLUDE" || true)
  if [ -n "$hits" ]; then
    echo "FAIL  $name"
    echo "$hits" | head -5 | sed 's/^/        /'
    STATUS=1
  else
    echo "PASS  $name"
  fi
}

echo "== forbidden credential scan =="
# A real secret key carries a payload after the prefix.
report "no secret key value (sb_secret_…)"        'sb_secret_[A-Za-z0-9_-]{8,}'
# A connection string only matters when it carries credentials.
report "no postgres connection string with credentials" 'postgres(ql)?://[^[:space:]"'"'"']*:[^[:space:]"'"'"']*@'
# A populated JWT (three dot-separated base64 segments with real length).
report "no embedded JWT"                          'eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{25,}\.[A-Za-z0-9_-]{10,}'
report "no private key block"                     'BEGIN [A-Z ]*PRIVATE KEY'
report "no hard-coded password assignment"        '(password|passwd|pwd)[[:space:]]*[:=][[:space:]]*["'"'"'][^"'"'"']{6,}'
report "no service-role key variable"             '(SERVICE_ROLE_KEY|SUPABASE_SERVICE_KEY)[[:space:]]*[:=][[:space:]]*["'"'"'][^"'"'"']+'

echo
echo "== deployment checks =="
if [ -f .nojekyll ]; then echo "PASS  .nojekyll present"; else echo "FAIL  .nojekyll missing"; STATUS=1; fi

# GitHub Pages serves the site from a subpath, so any absolute /path reference
# in the artefact would 404.
if grep -qE '(src|href)="/[^/]' index.html; then
  echo "FAIL  absolute root-relative path found in index.html"; STATUS=1
else
  echo "PASS  no absolute root-relative paths in index.html"
fi

# The register and the bucket must never be reachable without a session.
if grep -qE 'to[[:space:]]+anon|public[[:space:]]*=[[:space:]]*true' database/policies.sql; then
  echo "FAIL  a policy grants anonymous access"; STATUS=1
else
  echo "PASS  no anonymous access granted in policies.sql"
fi

if grep -q "public) *$" database/policies.sql 2>/dev/null; then :; fi
if grep -qE "values \('statements', 'statements', false\)" database/policies.sql; then
  echo "PASS  statements bucket is created private"
else
  echo "FAIL  statements bucket is not created private"; STATUS=1
fi

# RLS must be on for every protected table.
for t in staff_profiles statement_import_batches learner_statements statement_events application_settings; do
  if grep -qE "alter table public\.$t +enable row level security" database/schema.sql; then
    echo "PASS  RLS enabled on $t"
  else
    echo "FAIL  RLS not enabled on $t"; STATUS=1
  fi
done

echo
echo "== git hygiene =="
if git diff --check; then echo "PASS  git diff --check"; else echo "FAIL  git diff --check"; STATUS=1; fi

exit $STATUS
