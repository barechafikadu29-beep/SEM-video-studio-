-- Disposable PostgreSQL proof of concept only. Never apply to linked/live Supabase.
-- Models the proposed owner-scoped revision, tombstone and idempotency contract.
CREATE ROLE sem_sync_owner NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE anon NOLOGIN;
CREATE SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
GRANT USAGE ON SCHEMA extensions TO sem_sync_owner;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
INSERT INTO auth.users(id) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
CREATE SCHEMA private AUTHORIZATION sem_sync_owner;

CREATE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
GRANT USAGE ON SCHEMA auth TO sem_sync_owner;
GRANT EXECUTE ON FUNCTION auth.uid() TO sem_sync_owner;

-- Exact disposable copies of the four currently audited public SEM tables.
CREATE TABLE public.sem_scripts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  title text NOT NULL,
  category text,
  language text NOT NULL DEFAULT 'English',
  format text NOT NULL DEFAULT '9:16',
  script_text text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft','Needs review','Approved')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.sem_content_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  title text NOT NULL,
  platform text,
  language text,
  planned_date date,
  status text NOT NULL DEFAULT 'Idea',
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.sem_media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  title text NOT NULL,
  media_type text,
  language text,
  file_url text,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.sem_approval_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  title text NOT NULL,
  content_type text,
  language text,
  status text NOT NULL DEFAULT 'Needs review' CHECK (status IN ('Needs review','Approved','Changes requested')),
  scheduled_for timestamptz,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

DO $rls$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['sem_scripts','sem_content_plans','sem_media_assets','sem_approval_items'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO sem_sync_owner USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id)',
      t || '_sync_owner', t
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO sem_sync_owner',t);
  END LOOP;
END;
$rls$;
REVOKE ALL ON FUNCTION extensions.digest(bytea,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION extensions.digest(bytea,text) TO sem_sync_owner;

CREATE TABLE private.sem_sync_record_state (
  user_id uuid NOT NULL REFERENCES auth.users(id),
  record_type text NOT NULL CHECK (record_type IN ('sem_scripts','sem_content_plans','sem_media_assets','sem_approval_items')),
  record_id uuid NOT NULL,
  revision bigint NOT NULL CHECK (revision >= 0),
  deleted boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (user_id, record_type, record_id)
);
CREATE TABLE private.sem_sync_operation_receipts (
  user_id uuid NOT NULL REFERENCES auth.users(id),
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
ALTER TABLE private.sem_sync_operation_receipts OWNER TO sem_sync_owner;

-- Force owner-scoped RLS even for the non-login table/function owner.
ALTER TABLE private.sem_sync_record_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.sem_sync_record_state FORCE ROW LEVEL SECURITY;
CREATE POLICY sem_sync_state_owner ON private.sem_sync_record_state
  FOR ALL TO sem_sync_owner
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

ALTER TABLE private.sem_sync_operation_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.sem_sync_operation_receipts FORCE ROW LEVEL SECURITY;
CREATE POLICY sem_sync_receipts_owner ON private.sem_sync_operation_receipts
  FOR ALL TO sem_sync_owner
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);
GRANT USAGE ON SCHEMA private TO sem_sync_owner;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA private TO sem_sync_owner;

CREATE FUNCTION private.sem_validate_record_payload(p_record_type text, p_payload jsonb)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $validate$
DECLARE
  v_key text;
  v_allowed text[];
  v_nullable text[];
  v_value jsonb;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'record payload must be a JSON object';
  END IF;
  CASE p_record_type
    WHEN 'sem_scripts' THEN
      v_allowed := ARRAY['title','category','language','format','script_text','status'];
      v_nullable := ARRAY['category'];
    WHEN 'sem_content_plans' THEN
      v_allowed := ARRAY['title','platform','language','planned_date','status','notes'];
      v_nullable := ARRAY['platform','language','planned_date'];
    WHEN 'sem_media_assets' THEN
      v_allowed := ARRAY['title','media_type','language','file_url','notes'];
      v_nullable := ARRAY['media_type','language','file_url'];
    WHEN 'sem_approval_items' THEN
      v_allowed := ARRAY['title','content_type','language','status','scheduled_for','notes'];
      v_nullable := ARRAY['content_type','language','scheduled_for'];
    ELSE
      RAISE EXCEPTION 'unsupported record_type';
  END CASE;

  FOR v_key IN SELECT jsonb_object_keys(p_payload) LOOP
    IF NOT (v_key = ANY(v_allowed)) THEN
      RAISE EXCEPTION 'unsupported field "%" for record type "%"',v_key,p_record_type;
    END IF;
    v_value := p_payload->v_key;
    IF jsonb_typeof(v_value) = 'null' THEN
      IF NOT (v_key = ANY(v_nullable)) THEN
        RAISE EXCEPTION 'field "%" cannot be null',v_key;
      END IF;
      CONTINUE;
    END IF;
    IF jsonb_typeof(v_value) IS DISTINCT FROM 'string' THEN
      RAISE EXCEPTION 'field "%" must be a string or an allowed null',v_key;
    END IF;
  END LOOP;

  IF nullif(btrim(p_payload->>'title'),'') IS NULL THEN
    RAISE EXCEPTION 'title is required and must be non-empty';
  END IF;

  IF p_record_type='sem_scripts' AND p_payload ? 'status' AND
     p_payload->>'status' NOT IN ('Draft','Needs review','Approved') THEN
    RAISE EXCEPTION 'invalid sem_scripts status';
  END IF;
  IF p_record_type='sem_approval_items' AND p_payload ? 'status' AND
     p_payload->>'status' NOT IN ('Needs review','Approved','Changes requested') THEN
    RAISE EXCEPTION 'invalid sem_approval_items status';
  END IF;
  IF p_record_type='sem_content_plans' AND p_payload ? 'planned_date' AND
     jsonb_typeof(p_payload->'planned_date') <> 'null' THEN
    PERFORM (p_payload->>'planned_date')::date;
  END IF;
  IF p_record_type='sem_approval_items' AND p_payload ? 'scheduled_for' AND
     jsonb_typeof(p_payload->'scheduled_for') <> 'null' THEN
    PERFORM (p_payload->>'scheduled_for')::timestamptz;
  END IF;
END;
$validate$;
ALTER FUNCTION private.sem_validate_record_payload(text,jsonb) OWNER TO sem_sync_owner;
REVOKE ALL ON FUNCTION private.sem_validate_record_payload(text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.sem_validate_record_payload(text,jsonb) TO sem_sync_owner;

CREATE FUNCTION private.sem_apply_sync_operation(p_operation jsonb)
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
  v_affected integer;
  v_has_state boolean;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'authentication required' USING ERRCODE='28000'; END IF;
  IF p_operation IS NULL OR jsonb_typeof(p_operation) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'operation must be an object'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_object_keys(p_operation) AS supplied(key)
    WHERE supplied.key NOT IN ('operation_id','record_id','record_type','operation_type','expected_revision','payload','account_id','user_id')
  ) THEN
    RAISE EXCEPTION 'operation contains an unsupported field';
  END IF;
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
  IF v_kind='upsert' THEN PERFORM private.sem_validate_record_payload(v_type,v_payload); END IF;
  IF v_kind='upsert' AND octet_length(v_payload::text) > 2097152 THEN RAISE EXCEPTION 'payload exceeds 2 MiB'; END IF;
  IF v_kind='delete' AND v_payload IS NOT NULL THEN RAISE EXCEPTION 'delete payload must be null or absent'; END IF;

  -- jsonb text is canonical with respect to object key order. Client owner fields,
  -- if supplied, are fingerprinted but never used to select the owner.
  v_hash := pg_catalog.encode(extensions.digest(pg_catalog.convert_to(p_operation::text,'UTF8'),'sha256'),'hex');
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

  SELECT EXISTS (
    SELECT 1 FROM private.sem_sync_record_state
    WHERE user_id=v_user AND record_type=v_type AND record_id=v_record
  ) INTO v_has_state;
  IF NOT v_has_state THEN
    CASE v_type
      WHEN 'sem_scripts' THEN
        IF EXISTS (SELECT 1 FROM public.sem_scripts WHERE id=v_record AND user_id=v_user) THEN RAISE EXCEPTION 'legacy record requires revision backfill'; END IF;
      WHEN 'sem_content_plans' THEN
        IF EXISTS (SELECT 1 FROM public.sem_content_plans WHERE id=v_record AND user_id=v_user) THEN RAISE EXCEPTION 'legacy record requires revision backfill'; END IF;
      WHEN 'sem_media_assets' THEN
        IF EXISTS (SELECT 1 FROM public.sem_media_assets WHERE id=v_record AND user_id=v_user) THEN RAISE EXCEPTION 'legacy record requires revision backfill'; END IF;
      WHEN 'sem_approval_items' THEN
        IF EXISTS (SELECT 1 FROM public.sem_approval_items WHERE id=v_record AND user_id=v_user) THEN RAISE EXCEPTION 'legacy record requires revision backfill'; END IF;
    END CASE;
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
    CASE v_type
      WHEN 'sem_scripts' THEN
        INSERT INTO public.sem_scripts(id,user_id,title,category,language,format,script_text,status)
        VALUES(v_record,v_user,v_payload->>'title',v_payload->>'category',
          coalesce(v_payload->>'language','English'),coalesce(v_payload->>'format','9:16'),
          coalesce(v_payload->>'script_text',''),coalesce(v_payload->>'status','Draft'))
        ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,category=EXCLUDED.category,
          language=EXCLUDED.language,format=EXCLUDED.format,script_text=EXCLUDED.script_text,
          status=EXCLUDED.status,updated_at=clock_timestamp()
        WHERE public.sem_scripts.user_id=EXCLUDED.user_id;
      WHEN 'sem_content_plans' THEN
        INSERT INTO public.sem_content_plans(id,user_id,title,platform,language,planned_date,status,notes)
        VALUES(v_record,v_user,v_payload->>'title',v_payload->>'platform',v_payload->>'language',
          (v_payload->>'planned_date')::date,coalesce(v_payload->>'status','Idea'),coalesce(v_payload->>'notes',''))
        ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,platform=EXCLUDED.platform,
          language=EXCLUDED.language,planned_date=EXCLUDED.planned_date,status=EXCLUDED.status,notes=EXCLUDED.notes
        WHERE public.sem_content_plans.user_id=EXCLUDED.user_id;
      WHEN 'sem_media_assets' THEN
        INSERT INTO public.sem_media_assets(id,user_id,title,media_type,language,file_url,notes)
        VALUES(v_record,v_user,v_payload->>'title',v_payload->>'media_type',v_payload->>'language',
          v_payload->>'file_url',coalesce(v_payload->>'notes',''))
        ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,media_type=EXCLUDED.media_type,
          language=EXCLUDED.language,file_url=EXCLUDED.file_url,notes=EXCLUDED.notes
        WHERE public.sem_media_assets.user_id=EXCLUDED.user_id;
      WHEN 'sem_approval_items' THEN
        INSERT INTO public.sem_approval_items(id,user_id,title,content_type,language,status,scheduled_for,notes)
        VALUES(v_record,v_user,v_payload->>'title',v_payload->>'content_type',v_payload->>'language',
          coalesce(v_payload->>'status','Needs review'),(v_payload->>'scheduled_for')::timestamptz,
          coalesce(v_payload->>'notes',''))
        ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,content_type=EXCLUDED.content_type,
          language=EXCLUDED.language,status=EXCLUDED.status,scheduled_for=EXCLUDED.scheduled_for,notes=EXCLUDED.notes
        WHERE public.sem_approval_items.user_id=EXCLUDED.user_id;
    END CASE;
  ELSE
    CASE v_type
      WHEN 'sem_scripts' THEN DELETE FROM public.sem_scripts WHERE id=v_record AND user_id=v_user;
      WHEN 'sem_content_plans' THEN DELETE FROM public.sem_content_plans WHERE id=v_record AND user_id=v_user;
      WHEN 'sem_media_assets' THEN DELETE FROM public.sem_media_assets WHERE id=v_record AND user_id=v_user;
      WHEN 'sem_approval_items' THEN DELETE FROM public.sem_approval_items WHERE id=v_record AND user_id=v_user;
    END CASE;
  END IF;
  GET DIAGNOSTICS v_affected = ROW_COUNT;
  IF v_affected <> 1 THEN RAISE EXCEPTION 'record not found or not owned'; END IF;

  UPDATE private.sem_sync_operation_receipts SET revision=v_revision,deleted=v_deleted
    WHERE user_id=v_user AND operation_id=v_operation;
  RETURN jsonb_build_object(
    'operation_id',v_operation,'account_id',v_user,'record_id',v_record,
    'record_type',v_type,'outcome','applied','revision',v_revision,'deleted',v_deleted
  );
END;
$fn$;
ALTER FUNCTION private.sem_apply_sync_operation(jsonb) OWNER TO sem_sync_owner;
REVOKE ALL ON FUNCTION private.sem_apply_sync_operation(jsonb) FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.sem_apply_sync_operation(jsonb) TO authenticated;

-- PostgREST exposes only the narrow invoker wrapper in public. The privileged
-- implementation remains in the unexposed private schema.
CREATE FUNCTION public.sem_apply_sync_operation(p_operation jsonb)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $wrapper$
  SELECT private.sem_apply_sync_operation(p_operation);
$wrapper$;
REVOKE ALL ON FUNCTION public.sem_apply_sync_operation(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sem_apply_sync_operation(jsonb) TO authenticated;
GRANT USAGE ON SCHEMA public TO authenticated;
