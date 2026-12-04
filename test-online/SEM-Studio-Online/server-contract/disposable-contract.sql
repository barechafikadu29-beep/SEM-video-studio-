-- Disposable PostgreSQL proof of concept only. Never apply to linked/live Supabase.
-- Models the proposed owner-scoped revision, tombstone and idempotency contract.
CREATE ROLE sem_sync_owner NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE anon NOLOGIN;
CREATE SCHEMA auth;
CREATE SCHEMA private AUTHORIZATION sem_sync_owner;

CREATE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
GRANT USAGE ON SCHEMA auth TO sem_sync_owner;
GRANT EXECUTE ON FUNCTION auth.uid() TO sem_sync_owner;

CREATE TABLE private.sem_sync_record_state (
  user_id uuid NOT NULL,
  record_type text NOT NULL CHECK (record_type IN ('sem_scripts','sem_content_plans','sem_media_assets','sem_approval_items')),
  record_id uuid NOT NULL,
  revision bigint NOT NULL CHECK (revision >= 0),
  deleted boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (user_id, record_type, record_id)
);
CREATE TABLE private.sem_sync_records (
  user_id uuid NOT NULL,
  record_type text NOT NULL,
  record_id uuid NOT NULL,
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  PRIMARY KEY (user_id, record_type, record_id),
  FOREIGN KEY (user_id, record_type, record_id)
    REFERENCES private.sem_sync_record_state(user_id, record_type, record_id)
);
CREATE TABLE private.sem_sync_operation_receipts (
  user_id uuid NOT NULL,
  operation_id uuid NOT NULL,
  request_hash text NOT NULL,
  record_type text NOT NULL,
  record_id uuid NOT NULL,
  operation_type text NOT NULL CHECK (operation_type IN ('upsert','delete')),
  outcome text NOT NULL CHECK (outcome IN ('applied')),
  revision bigint NOT NULL,
  deleted boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (user_id, operation_id)
);
ALTER TABLE private.sem_sync_record_state OWNER TO sem_sync_owner;
ALTER TABLE private.sem_sync_records OWNER TO sem_sync_owner;
ALTER TABLE private.sem_sync_operation_receipts OWNER TO sem_sync_owner;
GRANT USAGE ON SCHEMA private TO sem_sync_owner;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA private TO sem_sync_owner;

CREATE FUNCTION public.sem_apply_sync_operation(p_operation jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_user uuid := auth.uid();
  v_operation uuid;
  v_record uuid;
  v_type text;
  v_kind text;
  v_expected bigint;
  v_expected_numeric numeric;
  v_payload jsonb;
  v_hash text;
  v_receipt private.sem_sync_operation_receipts%ROWTYPE;
  v_state private.sem_sync_record_state%ROWTYPE;
  v_revision bigint;
  v_deleted boolean;
  v_inserted integer;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='28000'; END IF;
  IF p_operation IS NULL OR jsonb_typeof(p_operation) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'operation must be an object'; END IF;
  IF jsonb_typeof(p_operation->'operation_id') IS DISTINCT FROM 'string' OR
     jsonb_typeof(p_operation->'record_id') IS DISTINCT FROM 'string' THEN
    RAISE EXCEPTION 'operation_id and record_id must be UUID strings';
  END IF;
  IF jsonb_typeof(p_operation->'record_type') IS DISTINCT FROM 'string' OR
     jsonb_typeof(p_operation->'operation_type') IS DISTINCT FROM 'string' THEN
    RAISE EXCEPTION 'record_type and operation_type must be strings';
  END IF;
  v_operation := (p_operation->>'operation_id')::uuid;
  v_record := (p_operation->>'record_id')::uuid;
  IF jsonb_typeof(p_operation->'expected_revision') IS DISTINCT FROM 'number' THEN
    RAISE EXCEPTION 'expected_revision must be a non-negative integer';
  END IF;
  v_expected_numeric := (p_operation->>'expected_revision')::numeric;
  IF v_expected_numeric < 0 OR trunc(v_expected_numeric) <> v_expected_numeric OR
     v_expected_numeric > 9223372036854775807 THEN
    RAISE EXCEPTION 'expected_revision must be a non-negative integer';
  END IF;
  v_type := p_operation->>'record_type';
  v_kind := p_operation->>'operation_type';
  v_expected := v_expected_numeric::bigint;
  v_payload := nullif(p_operation->'payload','null'::jsonb);
  IF v_operation IS NULL OR v_record IS NULL THEN RAISE EXCEPTION 'operation_id and record_id are required'; END IF;
  IF v_type IS NULL OR v_type NOT IN ('sem_scripts','sem_content_plans','sem_media_assets','sem_approval_items') THEN RAISE EXCEPTION 'unsupported record_type'; END IF;
  IF v_kind IS NULL OR v_kind NOT IN ('upsert','delete') THEN RAISE EXCEPTION 'unsupported operation_type'; END IF;
  IF v_expected IS NULL OR v_expected < 0 THEN RAISE EXCEPTION 'expected_revision must be non-negative'; END IF;
  IF v_kind='upsert' AND (v_payload IS NULL OR jsonb_typeof(v_payload)<>'object') THEN RAISE EXCEPTION 'upsert payload must be an object'; END IF;
  IF v_kind='upsert' AND octet_length(v_payload::text) > 2097152 THEN RAISE EXCEPTION 'payload exceeds 2 MiB'; END IF;
  IF v_kind='delete' AND v_payload IS NOT NULL THEN RAISE EXCEPTION 'delete payload must be null or absent'; END IF;

  -- jsonb text is canonical with respect to object key order. Client owner fields,
  -- if supplied, are fingerprinted but never used to select the owner.
  v_hash := md5(p_operation::text);
  INSERT INTO private.sem_sync_operation_receipts
    (user_id,operation_id,request_hash,record_type,record_id,operation_type,outcome,revision,deleted)
  VALUES (v_user,v_operation,v_hash,v_type,v_record,v_kind,'applied',0,false)
  ON CONFLICT (user_id,operation_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted=0 THEN
    SELECT * INTO v_receipt FROM private.sem_sync_operation_receipts
      WHERE user_id=v_user AND operation_id=v_operation FOR UPDATE;
    IF v_receipt.request_hash <> v_hash THEN
      RAISE EXCEPTION 'idempotency key reused with different request';
    END IF;
    RETURN jsonb_build_object(
      'operation_id',v_operation,'account_id',v_user,'record_id',v_receipt.record_id,
      'record_type',v_receipt.record_type,'outcome','replayed',
      'revision',v_receipt.revision,'deleted',v_receipt.deleted
    );
  END IF;

  INSERT INTO private.sem_sync_record_state(user_id,record_type,record_id,revision,deleted)
    VALUES (v_user,v_type,v_record,0,false)
    ON CONFLICT (user_id,record_type,record_id) DO NOTHING;
  SELECT * INTO v_state FROM private.sem_sync_record_state
    WHERE user_id=v_user AND record_type=v_type AND record_id=v_record FOR UPDATE;
  IF v_state.revision <> v_expected THEN
    RAISE EXCEPTION 'revision conflict: expected %, current %',v_expected,v_state.revision USING ERRCODE='40001';
  END IF;
  IF v_state.deleted THEN RAISE EXCEPTION 'record is tombstoned'; END IF;

  v_revision := v_state.revision + 1;
  v_deleted := (v_kind='delete');
  UPDATE private.sem_sync_record_state SET revision=v_revision,deleted=v_deleted,updated_at=clock_timestamp()
    WHERE user_id=v_user AND record_type=v_type AND record_id=v_record;
  IF v_kind='upsert' THEN
    INSERT INTO private.sem_sync_records(user_id,record_type,record_id,payload)
      VALUES(v_user,v_type,v_record,v_payload)
      ON CONFLICT(user_id,record_type,record_id) DO UPDATE SET payload=EXCLUDED.payload;
  ELSE
    DELETE FROM private.sem_sync_records
      WHERE user_id=v_user AND record_type=v_type AND record_id=v_record;
  END IF;

  UPDATE private.sem_sync_operation_receipts SET revision=v_revision,deleted=v_deleted
    WHERE user_id=v_user AND operation_id=v_operation;
  RETURN jsonb_build_object(
    'operation_id',v_operation,'account_id',v_user,'record_id',v_record,
    'record_type',v_type,'outcome','applied','revision',v_revision,'deleted',v_deleted
  );
END;
$fn$;
GRANT CREATE ON SCHEMA public TO sem_sync_owner;
ALTER FUNCTION public.sem_apply_sync_operation(jsonb) OWNER TO sem_sync_owner;
REVOKE CREATE ON SCHEMA public FROM sem_sync_owner;
REVOKE ALL ON FUNCTION public.sem_apply_sync_operation(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sem_apply_sync_operation(jsonb) TO authenticated;
GRANT USAGE ON SCHEMA public TO authenticated;
 THEN
    RAISE EXCEPTION 'expected_revision must be a non-negative integer';
  END IF;
  v_operation := (p_operation->>'operation_id')::uuid;
  v_record := (p_operation->>'record_id')::uuid;
  v_type := p_operation->>'record_type';
  v_kind := p_operation->>'operation_type';
  v_expected := (p_operation->>'expected_revision')::bigint;
  v_payload := nullif(p_operation->'payload','null'::jsonb);
  IF v_operation IS NULL OR v_record IS NULL THEN RAISE EXCEPTION 'operation_id and record_id are required'; END IF;
  IF v_type IS NULL OR v_type NOT IN ('sem_scripts','sem_content_plans','sem_media_assets','sem_approval_items') THEN RAISE EXCEPTION 'unsupported record_type'; END IF;
  IF v_kind IS NULL OR v_kind NOT IN ('upsert','delete') THEN RAISE EXCEPTION 'unsupported operation_type'; END IF;
  IF v_expected IS NULL OR v_expected < 0 THEN RAISE EXCEPTION 'expected_revision must be non-negative'; END IF;
  IF v_kind='upsert' AND (v_payload IS NULL OR jsonb_typeof(v_payload)<>'object') THEN RAISE EXCEPTION 'upsert payload must be an object'; END IF;
  IF v_kind='delete' AND v_payload IS NOT NULL THEN RAISE EXCEPTION 'delete payload must be null or absent'; END IF;

  -- jsonb text is canonical with respect to object key order. Client owner fields,
  -- if supplied, are fingerprinted but never used to select the owner.
  v_hash := md5(p_operation::text);
  INSERT INTO private.sem_sync_operation_receipts
    (user_id,operation_id,request_hash,record_type,record_id,operation_type,outcome,revision,deleted)
  VALUES (v_user,v_operation,v_hash,v_type,v_record,v_kind,'applied',0,false)
  ON CONFLICT (user_id,operation_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted=0 THEN
    SELECT * INTO v_receipt FROM private.sem_sync_operation_receipts
      WHERE user_id=v_user AND operation_id=v_operation FOR UPDATE;
    IF v_receipt.request_hash <> v_hash THEN
      RAISE EXCEPTION 'idempotency key reused with different request';
    END IF;
    RETURN jsonb_build_object(
      'operation_id',v_operation,'account_id',v_user,'record_id',v_receipt.record_id,
      'record_type',v_receipt.record_type,'outcome','replayed',
      'revision',v_receipt.revision,'deleted',v_receipt.deleted
    );
  END IF;

  INSERT INTO private.sem_sync_record_state(user_id,record_type,record_id,revision,deleted)
    VALUES (v_user,v_type,v_record,0,false)
    ON CONFLICT (user_id,record_type,record_id) DO NOTHING;
  SELECT * INTO v_state FROM private.sem_sync_record_state
    WHERE user_id=v_user AND record_type=v_type AND record_id=v_record FOR UPDATE;
  IF v_state.revision <> v_expected THEN
    RAISE EXCEPTION 'revision conflict: expected %, current %',v_expected,v_state.revision USING ERRCODE='40001';
  END IF;
  IF v_state.deleted THEN RAISE EXCEPTION 'record is tombstoned'; END IF;

  v_revision := v_state.revision + 1;
  v_deleted := (v_kind='delete');
  UPDATE private.sem_sync_record_state SET revision=v_revision,deleted=v_deleted,updated_at=clock_timestamp()
    WHERE user_id=v_user AND record_type=v_type AND record_id=v_record;
  IF v_kind='upsert' THEN
    INSERT INTO private.sem_sync_records(user_id,record_type,record_id,payload)
      VALUES(v_user,v_type,v_record,v_payload)
      ON CONFLICT(user_id,record_type,record_id) DO UPDATE SET payload=EXCLUDED.payload;
  ELSE
    DELETE FROM private.sem_sync_records
      WHERE user_id=v_user AND record_type=v_type AND record_id=v_record;
  END IF;

  UPDATE private.sem_sync_operation_receipts SET revision=v_revision,deleted=v_deleted
    WHERE user_id=v_user AND operation_id=v_operation;
  RETURN jsonb_build_object(
    'operation_id',v_operation,'account_id',v_user,'record_id',v_record,
    'record_type',v_type,'outcome','applied','revision',v_revision,'deleted',v_deleted
  );
END;
$fn$;
GRANT CREATE ON SCHEMA public TO sem_sync_owner;
ALTER FUNCTION public.sem_apply_sync_operation(jsonb) OWNER TO sem_sync_owner;
REVOKE CREATE ON SCHEMA public FROM sem_sync_owner;
REVOKE ALL ON FUNCTION public.sem_apply_sync_operation(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sem_apply_sync_operation(jsonb) TO authenticated;
GRANT USAGE ON SCHEMA public TO authenticated;
