CREATE TABLE IF NOT EXISTS "app"."privileged_sessions" (
	"session_key" text PRIMARY KEY NOT NULL,
	"user_profile_id" uuid NOT NULL,
	"auth_session_id" text NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "privileged_sessions_key_len_chk" CHECK (length(btrim("app"."privileged_sessions"."session_key")) BETWEEN 1 AND 255),
	CONSTRAINT "privileged_sessions_auth_id_len_chk" CHECK (length(btrim("app"."privileged_sessions"."auth_session_id")) BETWEEN 1 AND 255),
	CONSTRAINT "privileged_sessions_last_after_first_chk" CHECK ("app"."privileged_sessions"."last_seen_at" >= "app"."privileged_sessions"."first_seen_at")
);
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'privileged_sessions_user_profile_id_user_profiles_id_fk'
  ) THEN
    ALTER TABLE "app"."privileged_sessions"
      ADD CONSTRAINT "privileged_sessions_user_profile_id_user_profiles_id_fk"
      FOREIGN KEY ("user_profile_id")
      REFERENCES "app"."user_profiles"("id")
      ON DELETE restrict
      ON UPDATE no action;
  END IF;
END
$$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "privileged_sessions_user_last_seen_idx"
  ON "app"."privileged_sessions" USING btree ("user_profile_id", "last_seen_at");
--> statement-breakpoint

ALTER TABLE app.privileged_sessions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.privileged_sessions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'v1_docstor_migrator') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_policies
      WHERE schemaname = 'app'
        AND tablename = 'privileged_sessions'
        AND policyname = 'privileged_sessions_migrator_all'
    ) THEN
      CREATE POLICY privileged_sessions_migrator_all ON app.privileged_sessions
        FOR ALL TO v1_docstor_migrator USING (true) WITH CHECK (true);
    END IF;
  END IF;
END
$$;
--> statement-breakpoint

REVOKE ALL ON TABLE app.privileged_sessions FROM PUBLIC;
--> statement-breakpoint

DO $$
DECLARE
  restricted_role text;
BEGIN
  FOREACH restricted_role IN ARRAY ARRAY['anon', 'authenticated', 'authenticator', 'v1_docstor_app'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = restricted_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE app.privileged_sessions FROM %I', restricted_role);
    END IF;
  END LOOP;
END
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.touch_privileged_session(
  p_actor_user_id uuid,
  p_session_key text,
  p_auth_session_id text,
  p_idle_minutes integer,
  p_max_session_hours integer,
  p_claim_origin_at timestamptz DEFAULT NULL
)
RETURNS TABLE (
  allowed boolean,
  denial_reason text,
  first_seen_at timestamptz,
  last_seen_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, app
AS $$
#variable_conflict use_column
DECLARE
  v_now timestamptz := now();
  v_row app.privileged_sessions%ROWTYPE;
  v_origin timestamptz;
BEGIN
  PERFORM app._assert_platform_super_admin(p_actor_user_id);

  IF p_session_key IS NULL OR length(btrim(p_session_key)) < 1 OR length(btrim(p_session_key)) > 255 THEN
    RAISE EXCEPTION 'Invalid session key' USING ERRCODE = '22023';
  END IF;

  IF p_auth_session_id IS NULL OR length(btrim(p_auth_session_id)) < 1 OR length(btrim(p_auth_session_id)) > 255 THEN
    RAISE EXCEPTION 'Invalid auth session identifier' USING ERRCODE = '22023';
  END IF;

  IF p_idle_minutes IS NULL OR p_idle_minutes < 1 OR p_idle_minutes > 1440 THEN
    RAISE EXCEPTION 'Invalid privileged idle timeout minutes' USING ERRCODE = '22023';
  END IF;

  IF p_max_session_hours IS NULL OR p_max_session_hours < 1 OR p_max_session_hours > 72 THEN
    RAISE EXCEPTION 'Invalid privileged max session hours' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row
  FROM app.privileged_sessions ps
  WHERE ps.session_key = p_session_key
  FOR UPDATE;

  IF NOT FOUND THEN
    IF p_claim_origin_at IS NOT NULL AND (v_now - p_claim_origin_at) > make_interval(hours => p_max_session_hours) THEN
      RETURN QUERY SELECT false, 'max_age_expired'::text, p_claim_origin_at, v_now;
      RETURN;
    END IF;

    INSERT INTO app.privileged_sessions (
      session_key,
      user_profile_id,
      auth_session_id,
      first_seen_at,
      last_seen_at,
      revoked_at,
      created_at,
      updated_at
    )
    VALUES (
      p_session_key,
      p_actor_user_id,
      p_auth_session_id,
      v_now,
      v_now,
      NULL,
      v_now,
      v_now
    )
    ON CONFLICT (session_key) DO NOTHING;

    IF FOUND THEN
      RETURN QUERY SELECT true, NULL::text, v_now, v_now;
      RETURN;
    END IF;

    SELECT * INTO v_row
    FROM app.privileged_sessions ps
    WHERE ps.session_key = p_session_key
    FOR UPDATE;
  END IF;

  IF v_row.user_profile_id <> p_actor_user_id THEN
    RAISE EXCEPTION 'Privileged session key belongs to another identity'
      USING ERRCODE = '42501';
  END IF;

  IF v_row.revoked_at IS NOT NULL THEN
    RETURN QUERY SELECT false, 'revoked'::text, v_row.first_seen_at, v_row.last_seen_at;
    RETURN;
  END IF;

  IF (v_now - v_row.last_seen_at) > make_interval(mins => p_idle_minutes) THEN
    UPDATE app.privileged_sessions ps
    SET revoked_at = v_now, updated_at = v_now
    WHERE ps.session_key = p_session_key;

    RETURN QUERY SELECT false, 'idle_expired'::text, v_row.first_seen_at, v_row.last_seen_at;
    RETURN;
  END IF;

  v_origin := LEAST(v_row.first_seen_at, COALESCE(p_claim_origin_at, v_row.first_seen_at));
  IF (v_now - v_origin) > make_interval(hours => p_max_session_hours) THEN
    UPDATE app.privileged_sessions ps
    SET revoked_at = v_now, updated_at = v_now
    WHERE ps.session_key = p_session_key;

    RETURN QUERY SELECT false, 'max_age_expired'::text, v_row.first_seen_at, v_row.last_seen_at;
    RETURN;
  END IF;

  UPDATE app.privileged_sessions ps
  SET last_seen_at = v_now, updated_at = v_now
  WHERE ps.session_key = p_session_key;

  RETURN QUERY SELECT true, NULL::text, v_row.first_seen_at, v_now;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.revoke_privileged_session(
  p_actor_user_id uuid,
  p_session_key text,
  p_auth_session_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, app
AS $$
#variable_conflict use_column
DECLARE
  v_now timestamptz := now();
  v_existing_owner uuid;
BEGIN
  PERFORM app._assert_platform_super_admin(p_actor_user_id);

  IF p_session_key IS NULL OR length(btrim(p_session_key)) < 1 OR length(btrim(p_session_key)) > 255 THEN
    RAISE EXCEPTION 'Invalid session key' USING ERRCODE = '22023';
  END IF;

  IF p_auth_session_id IS NULL OR length(btrim(p_auth_session_id)) < 1 OR length(btrim(p_auth_session_id)) > 255 THEN
    RAISE EXCEPTION 'Invalid auth session identifier' USING ERRCODE = '22023';
  END IF;

  SELECT ps.user_profile_id INTO v_existing_owner
  FROM app.privileged_sessions ps
  WHERE ps.session_key = p_session_key
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing_owner <> p_actor_user_id THEN
      RAISE EXCEPTION 'Privileged session key belongs to another identity'
        USING ERRCODE = '42501';
    END IF;

    UPDATE app.privileged_sessions ps
    SET
      revoked_at = COALESCE(ps.revoked_at, v_now),
      updated_at = v_now
    WHERE ps.session_key = p_session_key;
    RETURN;
  END IF;

  INSERT INTO app.privileged_sessions (
    session_key,
    user_profile_id,
    auth_session_id,
    first_seen_at,
    last_seen_at,
    revoked_at,
    created_at,
    updated_at
  )
  VALUES (
    p_session_key,
    p_actor_user_id,
    p_auth_session_id,
    v_now,
    v_now,
    v_now,
    v_now,
    v_now
  )
  ON CONFLICT (session_key) DO UPDATE
    SET
      revoked_at = COALESCE(app.privileged_sessions.revoked_at, v_now),
      updated_at = v_now
    WHERE app.privileged_sessions.user_profile_id = p_actor_user_id;
END;
$$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION app.touch_privileged_session(uuid, text, text, integer, integer, timestamptz) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.revoke_privileged_session(uuid, text, text) FROM PUBLIC;
--> statement-breakpoint

DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated', 'authenticator'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format(
        'REVOKE ALL ON FUNCTION app.touch_privileged_session(uuid, text, text, integer, integer, timestamptz) FROM %I',
        api_role
      );
      EXECUTE format(
        'REVOKE ALL ON FUNCTION app.revoke_privileged_session(uuid, text, text) FROM %I',
        api_role
      );
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'v1_docstor_app') THEN
    GRANT EXECUTE ON FUNCTION app.touch_privileged_session(uuid, text, text, integer, integer, timestamptz) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.revoke_privileged_session(uuid, text, text) TO v1_docstor_app;
  END IF;
END
$$;
