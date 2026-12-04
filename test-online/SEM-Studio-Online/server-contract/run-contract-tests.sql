\set ON_ERROR_STOP on
\ir disposable-contract.sql

-- Calls below run as authenticated, not as the database owner.
SET ROLE authenticated;
DO $tests$
DECLARE
  v_a uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_b uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  v_record uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  v_result jsonb;
BEGIN
  PERFORM set_config('request.jwt.claim.sub',v_a::text,false);
  v_result := public.sem_apply_sync_operation(jsonb_build_object(
    'operation_id','11111111-1111-4111-8111-111111111111',
    'record_id',v_record,'record_type','sem_scripts','operation_type','upsert',
    'expected_revision',0,'payload',jsonb_build_object('title','A private script'),
    'account_id',v_b,'user_id',v_b
  ));
  IF v_result->>'outcome' <> 'applied' OR (v_result->>'revision')::int <> 1 OR v_result->>'account_id' <> v_a::text THEN
    RAISE EXCEPTION 'owner derivation / initial upsert assertion failed: %',v_result;
  END IF;

  v_result := public.sem_apply_sync_operation(jsonb_build_object(
    'operation_id','11111111-1111-4111-8111-111111111111',
    'record_id',v_record,'record_type','sem_scripts','operation_type','upsert',
    'expected_revision',0,'payload',jsonb_build_object('title','A private script'),
    'account_id',v_b,'user_id',v_b
  ));
  IF v_result->>'outcome' <> 'replayed' OR (v_result->>'revision')::int <> 1 THEN
    RAISE EXCEPTION 'idempotent replay assertion failed: %',v_result;
  END IF;

  BEGIN
    PERFORM public.sem_apply_sync_operation(jsonb_build_object(
      'operation_id','11111111-1111-4111-8111-111111111111',
      'record_id',v_record,'record_type','sem_scripts','operation_type','upsert',
      'expected_revision',0,'payload',jsonb_build_object('title','changed request')
    ));
    RAISE EXCEPTION 'expected idempotency key-reuse rejection';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM='expected idempotency key-reuse rejection' THEN RAISE; END IF;
    IF SQLERRM NOT LIKE '%idempotency key reused%' THEN RAISE; END IF;
  END;

  BEGIN
    PERFORM public.sem_apply_sync_operation(jsonb_build_object(
      'operation_id','22222222-2222-4222-8222-222222222222',
      'record_id',v_record,'record_type','sem_scripts','operation_type','upsert',
      'expected_revision',0,'payload',jsonb_build_object('title','stale write')
    ));
    RAISE EXCEPTION 'expected stale revision rejection';
  EXCEPTION WHEN SQLSTATE '40001' THEN NULL;
  END;

  v_result := public.sem_apply_sync_operation(jsonb_build_object(
    'operation_id','33333333-3333-4333-8333-333333333333',
    'record_id',v_record,'record_type','sem_scripts','operation_type','upsert',
    'expected_revision',1,'payload',jsonb_build_object('title','A updated')
  ));
  IF (v_result->>'revision')::int <> 2 THEN RAISE EXCEPTION 'revision did not advance to 2'; END IF;

  v_result := public.sem_apply_sync_operation(jsonb_build_object(
    'operation_id','44444444-4444-4444-8444-444444444444',
    'record_id',v_record,'record_type','sem_scripts','operation_type','delete',
    'expected_revision',2,'payload',null
  ));
  IF (v_result->>'deleted')::boolean IS DISTINCT FROM true OR (v_result->>'revision')::int <> 3 THEN
    RAISE EXCEPTION 'delete tombstone assertion failed: %',v_result;
  END IF;

  BEGIN
    PERFORM public.sem_apply_sync_operation(jsonb_build_object(
      'operation_id','55555555-5555-4555-8555-555555555555',
      'record_id',v_record,'record_type','sem_scripts','operation_type','upsert',
      'expected_revision',3,'payload',jsonb_build_object('title','resurrection')
    ));
    RAISE EXCEPTION 'expected tombstone resurrection rejection';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM='expected tombstone resurrection rejection' THEN RAISE; END IF;
    IF SQLERRM NOT LIKE '%record is tombstoned%' THEN RAISE; END IF;
  END;

  BEGIN
    PERFORM public.sem_apply_sync_operation(jsonb_build_object(
      'operation_id','99999999-9999-4999-8999-999999999991',
      'record_id',v_record,'record_type','sem_scripts','operation_type','upsert',
      'expected_revision',1.5,'payload',jsonb_build_object('title','fractional revision')
    ));
    RAISE EXCEPTION 'expected fractional revision rejection';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM='expected fractional revision rejection' THEN RAISE; END IF;
    IF SQLERRM NOT LIKE '%expected_revision must be a non-negative integer%' THEN RAISE; END IF;
  END;

  BEGIN
    PERFORM public.sem_apply_sync_operation(jsonb_build_object(
      'operation_id','99999999-9999-4999-8999-999999999992',
      'record_id',v_record,'record_type','sem_scripts','operation_type','upsert',
      'expected_revision',0,'payload',jsonb_build_object('body',repeat('x',2097153))
    ));
    RAISE EXCEPTION 'expected oversized payload rejection';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM='expected oversized payload rejection' THEN RAISE; END IF;
    IF SQLERRM NOT LIKE '%payload exceeds 2 MiB%' THEN RAISE; END IF;
  END;

  -- A different authenticated user can create only their own namespace,
  -- even when forged account_id/user_id values name A.
  PERFORM set_config('request.jwt.claim.sub',v_b::text,false);
  v_result := public.sem_apply_sync_operation(jsonb_build_object(
    'operation_id','66666666-6666-4666-8666-666666666666',
    'record_id',v_record,'record_type','sem_scripts','operation_type','upsert',
    'expected_revision',0,'payload',jsonb_build_object('title','B private'),
    'account_id',v_a,'user_id',v_a
  ));
  IF v_result->>'account_id' <> v_b::text THEN RAISE EXCEPTION 'forged owner was trusted'; END IF;
END;
$tests$;
RESET ROLE;

-- Anonymous must not have EXECUTE on the public RPC.
SET ROLE anon;
DO $anon$
BEGIN
  BEGIN
    PERFORM public.sem_apply_sync_operation('{}'::jsonb);
    RAISE EXCEPTION 'anonymous RPC execution unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$anon$;
RESET ROLE;

-- Owner-side assertions prove forged owner fields did not cross partitions,
-- tombstone retained its revision, and failed attempts did not leave receipts.
DO $owner_checks$
DECLARE
  v_a uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_b uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  v_record uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
BEGIN
  IF has_schema_privilege('authenticated','private','USAGE') OR has_schema_privilege('anon','private','USAGE') THEN
    RAISE EXCEPTION 'client roles can access private schema';
  END IF;
  IF has_table_privilege('authenticated','private.sem_sync_records','SELECT') OR
     has_table_privilege('authenticated','private.sem_sync_records','INSERT') OR
     has_table_privilege('anon','private.sem_sync_records','SELECT') THEN
    RAISE EXCEPTION 'client roles have direct access to private record storage';
  END IF;
  IF has_schema_privilege('sem_sync_owner','public','CREATE') THEN
    RAISE EXCEPTION 'function owner retained CREATE on public schema';
  END IF;
  IF has_function_privilege('anon','public.digest(bytea,text)','EXECUTE') OR has_function_privilege('authenticated','public.digest(bytea,text)','EXECUTE') THEN
    RAISE EXCEPTION 'client roles can execute internal fingerprint helper';
  END IF;
  IF has_function_privilege('anon','public.sem_apply_sync_operation(jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'anon retained RPC EXECUTE';
  END IF;
  IF NOT has_function_privilege('authenticated','public.sem_apply_sync_operation(jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'authenticated lacks intended RPC EXECUTE';
  END IF;
  IF (SELECT revision FROM private.sem_sync_record_state WHERE user_id=v_a AND record_type='sem_scripts' AND record_id=v_record) <> 3 THEN
    RAISE EXCEPTION 'A tombstone revision mismatch';
  END IF;
  IF NOT (SELECT deleted FROM private.sem_sync_record_state WHERE user_id=v_a AND record_type='sem_scripts' AND record_id=v_record) THEN
    RAISE EXCEPTION 'A tombstone flag missing';
  END IF;
  IF EXISTS (SELECT 1 FROM private.sem_sync_records WHERE user_id=v_a AND record_type='sem_scripts' AND record_id=v_record) THEN
    RAISE EXCEPTION 'A deleted payload still exists';
  END IF;
  IF (SELECT payload->>'title' FROM private.sem_sync_records WHERE user_id=v_b AND record_type='sem_scripts' AND record_id=v_record) <> 'B private' THEN
    RAISE EXCEPTION 'B record was not stored in B partition';
  END IF;
  IF (SELECT count(*) FROM private.sem_sync_operation_receipts WHERE user_id=v_a) <> 3 THEN
    RAISE EXCEPTION 'failed operation unexpectedly left a receipt';
  END IF;
END;
$owner_checks$;

\echo 'PASS: owner derivation, idempotent replay, key-reuse rejection, CAS conflict, revision advance, tombstone, anti-resurrection, cross-account isolation, and anonymous RPC denial'
