#!/usr/bin/env bash
# Runs all migrations + RLS/behaviour tests against a scratch Postgres.
# Usage: PGHOST=/tmp/pgtest PGPORT=54329 PGUSER=postgres ./supabase/tests/run_db_tests.sh
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
DB=cricket_test
psql -v ON_ERROR_STOP=1 -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
psql -v ON_ERROR_STOP=1 -q -d $DB -f "$DIR/tests/supabase_stub.sql"
for f in "$DIR"/migrations/*.sql; do
  echo "→ $(basename "$f")"
  # vanilla PG14 lacks security_invoker views (Supabase runs PG15+)
  sed -e 's/ with (security_invoker = true)//' -e 's/^create extension if not exists pg_net;//' "$f" | psql -v ON_ERROR_STOP=1 -q -d $DB
done
[ -f "$DIR/seed.sql" ] && psql -v ON_ERROR_STOP=1 -q -d $DB -f "$DIR/seed.sql"
echo "→ tests"
psql -v ON_ERROR_STOP=1 -q -d $DB -f "$DIR/tests/rls_and_flows.test.sql"
echo "ALL DB TESTS PASSED"
