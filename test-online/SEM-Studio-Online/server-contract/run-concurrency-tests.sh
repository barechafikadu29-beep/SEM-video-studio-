#!/usr/bin/env bash
set -euo pipefail
psql_base=(psql --host "${PGHOST:-localhost}" --username "${PGUSER:-postgres}" --dbname "${PGDATABASE:-sem_contract_test}" --set ON_ERROR_STOP=1 --no-align --tuples-only)
export PGPASSWORD="${PGPASSWORD:?PGPASSWORD must be set}"

duplicate_sql=$(cat <<'SQL'
BEGIN;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false);
SELECT public.sem_apply_sync_operation($op${"operation_id":"77777777-7777-4777-8777-777777777777","record_id":"77777777-7777-4777-8777-777777777778","record_type":"sem_scripts","operation_type":"upsert","expected_revision":0,"payload":{"title":"concurrent duplicate"}}$op$::jsonb);
SELECT pg_sleep(1.5);
COMMIT;
SQL
)
"${psql_base[@]}" --command "$duplicate_sql" > /tmp/sem-duplicate-a.log &
pid_a=$!
sleep 0.25
"${psql_base[@]}" --command "$duplicate_sql" > /tmp/sem-duplicate-b.log &
pid_b=$!
wait "$pid_a"
wait "$pid_b"
grep -q '"outcome": "applied"' /tmp/sem-duplicate-a.log
grep -q '"outcome": "replayed"' /tmp/sem-duplicate-b.log

race_a=$(cat <<'SQL'
BEGIN;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false);
SELECT public.sem_apply_sync_operation($op${"operation_id":"88888888-8888-4888-8888-888888888881","record_id":"88888888-8888-4888-8888-888888888880","record_type":"sem_scripts","operation_type":"upsert","expected_revision":0,"payload":{"title":"race A"}}$op$::jsonb);
SELECT pg_sleep(1.5);
COMMIT;
SQL
)
race_b=$(cat <<'SQL'
BEGIN;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false);
SELECT public.sem_apply_sync_operation($op${"operation_id":"88888888-8888-4888-8888-888888888882","record_id":"88888888-8888-4888-8888-888888888880","record_type":"sem_scripts","operation_type":"upsert","expected_revision":0,"payload":{"title":"race B"}}$op$::jsonb);
COMMIT;
SQL
)
"${psql_base[@]}" --command "$race_a" > /tmp/sem-race-a.log &
race_pid=$!
sleep 0.25
set +e
"${psql_base[@]}" --command "$race_b" > /tmp/sem-race-b.log 2>&1
race_status=$?
set -e
wait "$race_pid"
if [[ "$race_status" -eq 0 ]]; then
  echo "second same-revision writer unexpectedly succeeded" >&2
  exit 1
fi
grep -q 'revision conflict' /tmp/sem-race-b.log
echo "PASS: concurrent duplicate operations serialize to applied+replayed; competing same-revision writes yield exactly one winner"
