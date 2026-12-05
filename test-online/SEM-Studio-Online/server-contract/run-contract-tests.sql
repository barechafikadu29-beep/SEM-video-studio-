\set ON_ERROR_STOP on
\ir disposable-contract.sql

DO $version_check$
BEGIN
  IF current_setting('server_version_num')::integer / 10000 <> 17 THEN
    RAISE EXCEPTION 'contract harness requires PostgreSQL 17 to match the connected Supabase project';
  END IF;
END;
$version_check$;

-- A legacy row without revision state must not be treated as a new revision-zero record.
INSERT INTO public.sem_scripts(id,user_id,title)
VALUES ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Legacy seeded row');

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
  BEGIN
    PERFORM public.sem_apply_sync_operation(jsonb_build_object(
      'operation_id','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
      'record_id','dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      'record_type','sem_scripts','operation_type','upsert','expected_revision',0,
      'payload',jsonb_build_object('title','Unsafe legacy overwrite')
    ));
    RAISE EXCEPTION 'expected legacy revision backfill guard';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM='expected legacy revision backfill guard' THEN RAISE; END IF;
    IF SQLERRM NOT LIKE '%legacy record requires revision backfill%' THEN RAISE; END IF;
  END;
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

  -- A lost delete response must be safely replayable without applying a second delete.
  v_result := public.sem_apply_sync_operation(jsonb_build_object(
    'operation_id','44444444-4444-4444-8444-444444444444',
    'record_id',v_record,'record_type','sem_scripts','operation_type','delete',
    'expected_revision',2,'payload',null
  ));
  IF v_result->>'outcome' <> 'replayed' OR
     (v_result->>'deleted')::boolean IS DISTINCT FROM true OR
     (v_result->>'revision')::int <> 3 THEN
    RAISE EXCEPTION 'idempotent delete replay assertion failed: %',v_result;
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
      'expected_revision',0,'payload',jsonb_build_object('title',repeat('x',2097153))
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

  -- Exercise the table-specific payload allowlists for the remaining SEM records.
  PERFORM set_config('request.jwt.claim.sub',v_a::text,false);
  v_result := public.sem_apply_sync_operation(jsonb_build_object(
    'operation_id','aaaaaaaa-0000-4000-8000-000000000001',
    'record_id','aaaaaaaa-0000-4000-8000-000000000011',
    'record_type','sem_content_plans','operation_type','upsert','expected_revision',0,
    'payload',jsonb_build_object('title','Weekly plan','platform',null,'language','English','planned_date','2026-12-05','status','draft','notes','test')
  ));
  IF (v_result->>'revision')::int <> 1 THEN RAISE EXCEPTION 'content plan payload validation failed'; END IF;

  v_result := public.sem_apply_sync_operation(jsonb_build_object(
    'operation_id','aaaaaaaa-0000-4000-8000-000000000002',
    'record_id','aaaaaaaa-0000-4000-8000-000000000012',
    'record_type','sem_media_assets','operation_type','upsert','expected_revision',0,
    'payload',jsonb_build_object('title','Lesson image','media_type','image','language','English','file_url','https://example.invalid/test.png','notes','synthetic')
  ));
  IF (v_result->>'revision')::int <> 1 THEN RAISE EXCEPTION 'media asset payload validation failed'; END IF;

  v_result := public.sem_apply_sync_operation(jsonb_build_object(
    'operation_id','aaaaaaaa-0000-4000-8000-000000000003',
    'record_id','aaaaaaaa-0000-4000-8000-000000000013',
    'record_type','sem_approval_items','operation_type','upsert','expected_revision',0,
    'payload',jsonb_build_object('title','Review lesson','content_type',null,'language','English','status','Needs review','scheduled_for','2026-12-05T10:00:00Z','notes','synthetic')
  ));
  IF (v_result->>'revision')::int <> 1 THEN RAISE EXCEPTION 'approval item payload validation failed'; END IF;

  -- Unknown fields, wrong JSON types, and invalid date/time values must fail closed.
  BEGIN
    PERFORM public.sem_apply_sync_operation(jsonb_build_object(
      'operation_id','bbbbbbbb-0000-4000-8000-000000000000',
      'record_id','bbbbbbbb-0000-4000-8000-000000000010',
      'record_type','sem_scripts','operation_type','upsert','expected_revision',0,
      'payload',jsonb_build_object('title','Bad envelope'),'admin_override',true
    ));
    RAISE EXCEPTION 'expected unknown operation field rejection';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM='expected unknown operation field rejection' THEN RAISE; END IF;
    IF SQLERRM NOT LIKE '%unsupported field%' THEN RAISE; END IF;
  END;

  BEGIN
    PERFORM public.sem_apply_sync_operation(jsonb_build_object(
      'operation_id','bbbbbbbb-0000-4000-8000-000000000001',
      'record_id','bbbbbbbb-0000-4000-8000-000000000011',
      'record_type','sem_scripts','operation_type','upsert','expected_revision',0,
      'payload',jsonb_build_object('title','Bad script','user_id',v_b)
    ));
    RAISE EXCEPTION 'expected sem_scripts unknown-field rejection';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM='expected sem_scripts unknown-field rejection' THEN RAISE; END IF;
    IF SQLERRM NOT LIKE '%unsupported field%' THEN RAISE; END IF;
  END;

  BEGIN
    PERFORM public.sem_apply_sync_operation(jsonb_build_object(
      'operation_id','bbbbbbbb-0000-4000-8000-000000000002',
      'record_id','bbbbbbbb-0000-4000-8000-000000000012',
      'record_type','sem_content_plans','operation_type','upsert','expected_revision',0,
      'payload',jsonb_build_object('title','Bad plan','planned_date','not-a-date')
    ));
    RAISE EXCEPTION 'expected invalid planned_date rejection';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM='expected invalid planned_date rejection' THEN RAISE; END IF;
  END;

  BEGIN
    PERFORM public.sem_apply_sync_operation(jsonb_build_object(
      'operation_id','bbbbbbbb-0000-4000-8000-000000000003',
      'record_id','bbbbbbbb-0000-4000-8000-000000000013',
      'record_type','sem_media_assets','operation_type','upsert','expected_revision',0,
      'payload',jsonb_build_object('title','Bad asset','file_url',42)
    ));
    RAISE EXCEPTION 'expected media field type rejection';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM='expected media field type rejection' THEN RAISE; END IF;
    IF SQLERRM NOT LIKE '%must be a string%' THEN RAISE; END IF;
  END;

  BEGIN
    PERFORM public.sem_apply_sync_operation(jsonb_build_object(
      'operation_id','bbbbbbbb-0000-4000-8000-000000000005',
      'record_id','bbbbbbbb-0000-4000-8000-000000000015',
      'record_type','sem_scripts','operation_type','upsert','expected_revision',0,
      'payload',jsonb_build_object('title','Bad status','status','Published')
    ));
    RAISE EXCEPTION 'expected sem_scripts status rejection';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM='expected sem_scripts status rejection' THEN RAISE; END IF;
    IF SQLERRM NOT LIKE '%invalid sem_scripts status%' THEN RAISE; END IF;
  END;

  BEGIN
    PERFORM public.sem_apply_sync_operation(jsonb_build_object(
      'operation_id','bbbbbbbb-0000-4000-8000-000000000006',
      'record_id','bbbbbbbb-0000-4000-8000-000000000016',
      'record_type','sem_approval_items','operation_type','upsert','expected_revision',0,
      'payload',jsonb_build_object('title','Bad approval status','status','Published')
    ));
    RAISE EXCEPTION 'expected sem_approval_items status rejection';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM='expected sem_approval_items status rejection' THEN RAISE; END IF;
    IF SQLERRM NOT LIKE '%invalid sem_approval_items status%' THEN RAISE; END IF;
  END;

  BEGIN
    PERFORM public.sem_apply_sync_operation(jsonb_build_object(
      'operation_id','bbbbbbbb-0000-4000-8000-000000000007',
      'record_id','bbbbbbbb-0000-4000-8000-000000000017',
      'record_type','sem_media_assets','operation_type','upsert','expected_revision',0,
      'payload',jsonb_build_object('title','Bad null','notes',null)
    ));
    RAISE EXCEPTION 'expected non-null notes rejection';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM='expected non-null notes rejection' THEN RAISE; END IF;
    IF SQLERRM NOT LIKE '%cannot be null%' THEN RAISE; END IF;
  END;

  BEGIN
    PERFORM public.sem_apply_sync_operation(jsonb_build_object(
      'operation_id','bbbbbbbb-0000-4000-8000-000000000004',
      'record_id','bbbbbbbb-0000-4000-8000-000000000014',
      'record_type','sem_approval_items','operation_type','upsert','expected_revision',0,
      'payload',jsonb_build_object('title','Bad approval','scheduled_for','not-a-timestamp')
    ));
    RAISE EXCEPTION 'expected invalid scheduled_for rejection';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM='expected invalid scheduled_for rejection' THEN RAISE; END IF;
  END;
END;
$tests$;
RESET ROLE;

-- Simulate a separately reviewed legacy backfill in the disposable database.
INSERT INTO private.sem_sync_record_state(user_id,record_type,record_id,revision,deleted)
VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','sem_scripts','dddddddd-dddd-4ddd-8ddd-dddddddddddd',5,false);
SET ROLE authenticated;
DO $backfill_test$
DECLARE
  v_result jsonb;
BEGIN
  PERFORM set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false);
  v_result := public.sem_apply_sync_operation(jsonb_build_object(
    'operation_id','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',
    'record_id','dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    'record_type','sem_scripts','operation_type','upsert','expected_revision',5,
    'payload',jsonb_build_object('title','Backfilled record updated')
  ));
  IF (v_result->>'revision')::int <> 6 THEN
    RAISE EXCEPTION 'backfilled legacy record did not advance from revision 5';
  END IF;
END;
$backfill_test$;

-- Exercise update and delete branches for the remaining three record types.
DO $other_record_mutations$
DECLARE
  v_result jsonb;
BEGIN
  PERFORM set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false);

  v_result := public.sem_apply_sync_operation(jsonb_build_object(
    'operation_id','aaaaaaaa-0000-4000-8000-000000000004',
    'record_id','aaaaaaaa-0000-4000-8000-000000000011',
    'record_type','sem_content_plans','operation_type','upsert','expected_revision',1,
    'payload',jsonb_build_object('title','Weekly plan revised','platform',null,'language','English','planned_date','2026-12-06','status','scheduled','notes','revised')
  ));
  IF (v_result->>'revision')::int <> 2 THEN RAISE EXCEPTION 'content plan update did not advance revision'; END IF;

  v_result := public.sem_apply_sync_operation(jsonb_build_object(
    'operation_id','aaaaaaaa-0000-4000-8000-000000000005',
    'record_id','aaaaaaaa-0000-4000-8000-000000000012',
    'record_type','sem_media_assets','operation_type','upsert','expected_revision',1,
    'payload',jsonb_build_object('title','Lesson image revised','media_type','image','language','English','file_url',null,'notes','revised')
  ));
  IF (v_result->>'revision')::int <> 2 THEN RAISE EXCEPTION 'media asset update did not advance revision'; END IF;

  v_result := public.sem_apply_sync_operation(jsonb_build_object(
    'operation_id','aaaaaaaa-0000-4000-8000-000000000006',
    'record_id','aaaaaaaa-0000-4000-8000-000000000013',
    'record_type','sem_approval_items','operation_type','upsert','expected_revision',1,
    'payload',jsonb_build_object('title','Review lesson revised','content_type',null,'language','English','status','Approved','scheduled_for','2026-12-06T10:00:00Z','notes','approved')
  ));
  IF (v_result->>'revision')::int <> 2 THEN RAISE EXCEPTION 'approval item update did not advance revision'; END IF;

  v_result := public.sem_apply_sync_operation(jsonb_build_object(
    'operation_id','aaaaaaaa-0000-4000-8000-000000000007',
    'record_id','aaaaaaaa-0000-4000-8000-000000000011',
    'record_type','sem_content_plans','operation_type','delete','expected_revision',2,'payload',null
  ));
  IF (v_result->>'revision')::int <> 3 OR (v_result->>'deleted')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'content plan delete/tombstone failed';
  END IF;

  v_result := public.sem_apply_sync_operation(jsonb_build_object(
    'operation_id','aaaaaaaa-0000-4000-8000-000000000008',
    'record_id','aaaaaaaa-0000-4000-8000-000000000012',
    'record_type','sem_media_assets','operation_type','delete','expected_revision',2,'payload',null
  ));
  IF (v_result->>'revision')::int <> 3 OR (v_result->>'deleted')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'media asset delete/tombstone failed';
  END IF;

  v_result := public.sem_apply_sync_operation(jsonb_build_object(
    'operation_id','aaaaaaaa-0000-4000-8000-000000000009',
    'record_id','aaaaaaaa-0000-4000-8000-000000000013',
    'record_type','sem_approval_items','operation_type','delete','expected_revision',2,'payload',null
  ));
  IF (v_result->>'revision')::int <> 3 OR (v_result->>'deleted')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'approval item delete/tombstone failed';
  END IF;
END;
$other_record_mutations$;
RESET ROLE;

-- A stale offline upsert must not resurrect a record after its delete tombstone.
SET ROLE authenticated;
DO $anti_resurrection$
DECLARE
  v_result jsonb;
BEGIN
  PERFORM set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false);
  BEGIN
    v_result := public.sem_apply_sync_operation(jsonb_build_object(
      'operation_id','aaaaaaaa-0000-4000-8000-000000000010',
      'record_id','aaaaaaaa-0000-4000-8000-000000000011',
      'record_type','sem_content_plans','operation_type','upsert',
      'expected_revision',3,
      'payload',jsonb_build_object('title','Stale offline edit after delete','notes','must never restore')
    ));
    RAISE EXCEPTION 'stale offline upsert unexpectedly resurrected a tombstoned record';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM='stale offline upsert unexpectedly resurrected a tombstoned record' THEN RAISE; END IF;
    IF SQLERRM NOT LIKE '%record is tombstoned%' THEN RAISE; END IF;
  END;
END;
$anti_resurrection$;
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
  IF NOT has_schema_privilege('authenticated','private','USAGE') OR has_schema_privilege('anon','private','USAGE') THEN
    RAISE EXCEPTION 'private schema usage is not limited to the authenticated RPC caller';
  END IF;
  IF has_table_privilege('authenticated','public.sem_scripts','SELECT') OR
     has_table_privilege('authenticated','public.sem_scripts','INSERT') OR
     has_table_privilege('authenticated','public.sem_content_plans','UPDATE') OR
     has_table_privilege('authenticated','public.sem_media_assets','DELETE') OR
     has_table_privilege('authenticated','public.sem_approval_items','SELECT') OR
     has_table_privilege('anon','public.sem_scripts','SELECT') THEN
    RAISE EXCEPTION 'client roles have direct access to SEM record tables';
  END IF;
  IF NOT (SELECT bool_and(relrowsecurity) FROM pg_catalog.pg_class
          WHERE oid IN ('public.sem_scripts'::regclass,'public.sem_content_plans'::regclass,
                        'public.sem_media_assets'::regclass,'public.sem_approval_items'::regclass)) THEN
    RAISE EXCEPTION 'RLS is not enabled on every disposable SEM table';
  END IF;
  IF (SELECT rolsuper OR rolbypassrls OR rolcanlogin FROM pg_catalog.pg_roles WHERE rolname='sem_sync_owner') THEN
    RAISE EXCEPTION 'sync function owner must be non-login and must not bypass RLS';
  END IF;
  IF (SELECT count(*) FROM pg_catalog.pg_policies
      WHERE schemaname='public' AND tablename IN ('sem_scripts','sem_content_plans','sem_media_assets','sem_approval_items')
        AND policyname IN ('sem_scripts_sync_owner','sem_content_plans_sync_owner','sem_media_assets_sync_owner','sem_approval_items_sync_owner')) <> 4 THEN
    RAISE EXCEPTION 'owner-scoped RLS policies are missing from disposable SEM tables';
  END IF;
  IF NOT has_table_privilege('sem_sync_owner','public.sem_scripts','SELECT') OR
     NOT has_table_privilege('sem_sync_owner','public.sem_scripts','INSERT') OR
     NOT has_table_privilege('sem_sync_owner','public.sem_scripts','UPDATE') OR
     NOT has_table_privilege('sem_sync_owner','public.sem_scripts','DELETE') THEN
    RAISE EXCEPTION 'constrained function owner lacks intended table operations';
  END IF;
  IF (SELECT count(*) FROM pg_catalog.pg_policies
      WHERE schemaname='private' AND tablename IN ('sem_sync_record_state','sem_sync_operation_receipts')
        AND policyname IN ('sem_sync_state_owner','sem_sync_receipts_owner')) <> 2 THEN
    RAISE EXCEPTION 'private metadata owner-scoped RLS policies are missing';
  END IF;
  IF NOT (SELECT bool_and(relrowsecurity AND relforcerowsecurity) FROM pg_catalog.pg_class
          WHERE oid IN ('private.sem_sync_record_state'::regclass,'private.sem_sync_operation_receipts'::regclass)) THEN
    RAISE EXCEPTION 'private metadata tables must FORCE ROW LEVEL SECURITY';
  END IF;
  IF has_table_privilege('authenticated','private.sem_sync_record_state','SELECT') OR
     has_table_privilege('authenticated','private.sem_sync_operation_receipts','SELECT') OR
     has_table_privilege('anon','private.sem_sync_record_state','SELECT') OR
     has_table_privilege('anon','private.sem_sync_operation_receipts','SELECT') THEN
    RAISE EXCEPTION 'client roles can directly read private revision or receipt metadata';
  END IF;
  IF has_schema_privilege('sem_sync_owner','public','CREATE') THEN
    RAISE EXCEPTION 'function owner retained CREATE on public schema';
  END IF;
  IF has_function_privilege('authenticated','private.sem_validate_record_payload(text,jsonb)','EXECUTE') OR
     has_function_privilege('anon','private.sem_validate_record_payload(text,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'client roles can execute internal payload validator';
  END IF;
  IF NOT has_function_privilege('authenticated','private.sem_apply_sync_operation(jsonb)','EXECUTE') OR
     has_function_privilege('anon','private.sem_apply_sync_operation(jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'private sync implementation EXECUTE grants are incorrect';
  END IF;
  IF (SELECT prosecdef FROM pg_catalog.pg_proc WHERE oid='public.sem_apply_sync_operation(jsonb)'::regprocedure) THEN
    RAISE EXCEPTION 'public RPC wrapper must remain SECURITY INVOKER';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_catalog.pg_proc WHERE oid='private.sem_apply_sync_operation(jsonb)'::regprocedure) THEN
    RAISE EXCEPTION 'private implementation must run with its constrained owner';
  END IF;
  IF NOT (SELECT proconfig @> ARRAY['search_path=""']::text[] FROM pg_catalog.pg_proc WHERE oid='public.sem_apply_sync_operation(jsonb)'::regprocedure) OR
     NOT (SELECT proconfig @> ARRAY['search_path=""']::text[] FROM pg_catalog.pg_proc WHERE oid='private.sem_apply_sync_operation(jsonb)'::regprocedure) THEN
    RAISE EXCEPTION 'RPC search_path must be pinned to empty';
  END IF;
  IF NOT has_schema_privilege('sem_sync_owner','extensions','USAGE') OR
     has_schema_privilege('authenticated','extensions','USAGE') OR
     has_schema_privilege('anon','extensions','USAGE') THEN
    RAISE EXCEPTION 'extension schema usage is not restricted to the function owner';
  END IF;
  IF has_function_privilege('anon','extensions.digest(bytea,text)','EXECUTE') OR has_function_privilege('authenticated','extensions.digest(bytea,text)','EXECUTE') THEN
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
  IF EXISTS (SELECT 1 FROM public.sem_scripts WHERE user_id=v_a AND id=v_record) THEN
    RAISE EXCEPTION 'A deleted public script row still exists';
  END IF;
  IF (SELECT title FROM public.sem_scripts WHERE user_id=v_b AND id=v_record) <> 'B private' THEN
    RAISE EXCEPTION 'B public script row was not stored in B partition';
  END IF;
  IF (SELECT status FROM public.sem_scripts WHERE id=v_record AND user_id=v_b) <> 'Draft' THEN
    RAISE EXCEPTION 'sem_scripts database default was not applied';
  END IF;
  IF (SELECT planned_date FROM public.sem_content_plans WHERE id='aaaaaaaa-0000-4000-8000-000000000011') <> DATE '2026-12-05' THEN
    RAISE EXCEPTION 'content plan date was not stored as date';
  END IF;
  IF (SELECT scheduled_for FROM public.sem_approval_items WHERE id='aaaaaaaa-0000-4000-8000-000000000013') <> TIMESTAMPTZ '2026-12-05T10:00:00Z' THEN
    RAISE EXCEPTION 'approval scheduled_for was not stored as timestamptz';
  END IF;
  IF (SELECT title FROM public.sem_scripts WHERE id='dddddddd-dddd-4ddd-8ddd-dddddddddddd') <> 'Backfilled record updated' THEN
    RAISE EXCEPTION 'backfilled legacy row was not updated';
  END IF;
  IF EXISTS (SELECT 1 FROM public.sem_content_plans WHERE id='aaaaaaaa-0000-4000-8000-000000000011') OR
     EXISTS (SELECT 1 FROM public.sem_media_assets WHERE id='aaaaaaaa-0000-4000-8000-000000000012') OR
     EXISTS (SELECT 1 FROM public.sem_approval_items WHERE id='aaaaaaaa-0000-4000-8000-000000000013') THEN
    RAISE EXCEPTION 'a deleted SEM record remains in its public table';
  END IF;
  IF NOT (SELECT deleted AND revision=3 FROM private.sem_sync_record_state WHERE user_id=v_a AND record_type='sem_content_plans' AND record_id='aaaaaaaa-0000-4000-8000-000000000011') OR
     NOT (SELECT deleted AND revision=3 FROM private.sem_sync_record_state WHERE user_id=v_a AND record_type='sem_media_assets' AND record_id='aaaaaaaa-0000-4000-8000-000000000012') OR
     NOT (SELECT deleted AND revision=3 FROM private.sem_sync_record_state WHERE user_id=v_a AND record_type='sem_approval_items' AND record_id='aaaaaaaa-0000-4000-8000-000000000013') THEN
    RAISE EXCEPTION 'a non-script SEM tombstone is missing or has wrong revision';
  END IF;
  IF (SELECT count(*) FROM private.sem_sync_operation_receipts WHERE user_id=v_a) <> 13 THEN
    RAISE EXCEPTION 'failed operation unexpectedly left a receipt';
  END IF;
END;
$owner_checks$;

\echo 'PASS: owner derivation, idempotent replay, key-reuse rejection, CAS conflict, revision advance, tombstone, anti-resurrection, cross-account isolation, and anonymous RPC denial'
