-- Cross-workspace checks return a single boolean. The application role cannot read
-- Auth users, other tenants' invitations or the internal exclusion parameters.
CREATE FUNCTION app.invitation_email_free_internal(p_email text, p_table text, p_id uuid)
RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog
AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM auth.users u
    WHERE lower(btrim(u.email)) = p_email
      AND (
        p_id IS NULL OR u.email_confirmed_at IS NOT NULL OR u.last_sign_in_at IS NOT NULL
        OR EXISTS (SELECT 1 FROM app.user_profiles up WHERE up.auth_user_id = u.id)
      )
  ) AND NOT EXISTS (
    SELECT 1 FROM app.invitations i
    WHERE i.email_normalized = p_email
      AND (i.status = 'accepted' OR (i.status = 'pending' AND i.expires_at > now()))
      AND (p_table IS DISTINCT FROM 'invitations' OR i.id IS DISTINCT FROM p_id)
  ) AND NOT EXISTS (
    SELECT 1 FROM app.platform_invitations i
    WHERE i.email_normalized = p_email
      AND (i.status = 'accepted' OR (i.status = 'pending' AND i.expires_at > now()))
      AND (p_table IS DISTINCT FROM 'platform_invitations' OR i.id IS DISTINCT FROM p_id)
  );
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.invitation_email_free_internal(text,text,uuid) FROM PUBLIC, anon, authenticated, v1_docstor_app;
--> statement-breakpoint
CREATE FUNCTION app.invitation_email_available(p_email text)
RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog
AS $$
  SELECT coalesce(length(btrim(p_email)) BETWEEN 3 AND 254
    AND app.invitation_email_free_internal(lower(btrim(p_email)), NULL, NULL), false);
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.invitation_email_available(text) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.invitation_email_available(text) TO v1_docstor_app;
--> statement-breakpoint
CREATE FUNCTION app.guard_invitation_email()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
AS $$
DECLARE
  v_email text := lower(btrim(NEW.email_normalized));
  v_resend_id uuid;
BEGIN
  IF NEW.status NOT IN ('pending', 'accepted') THEN RETURN NEW; END IF;
  -- Serialize writers across the two invitation tables, including simultaneous
  -- submissions from different tenants. Recheck after acquiring the lock.
  PERFORM pg_advisory_xact_lock(hashtextextended('docstor-invitation:' || v_email, 0));
  IF NEW.status = 'accepted' THEN
    -- Legacy outstanding invitations cannot be used to attach an existing profile.
    IF EXISTS (SELECT 1 FROM app.user_profiles up
               WHERE up.id = NEW.accepted_by_user_id AND up.created_at < NEW.created_at) THEN
      RAISE EXCEPTION 'INVITATION_EMAIL_UNAVAILABLE' USING ERRCODE = '23505';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.email_normalized = v_email
      AND OLD.status IN ('pending','expired') THEN
    -- A resend may have its own unconfirmed Supabase invitation identity.
    v_resend_id := OLD.id;
  END IF;
  IF NOT app.invitation_email_free_internal(v_email, TG_TABLE_NAME, v_resend_id) THEN
    RAISE EXCEPTION 'INVITATION_EMAIL_UNAVAILABLE' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.guard_invitation_email() FROM PUBLIC, anon, authenticated, v1_docstor_app;
--> statement-breakpoint
CREATE TRIGGER guard_tenant_invitation_email
BEFORE INSERT OR UPDATE OF email_normalized, status, token_hash, expires_at ON app.invitations
FOR EACH ROW EXECUTE FUNCTION app.guard_invitation_email();
--> statement-breakpoint
CREATE TRIGGER guard_platform_invitation_email
BEFORE INSERT OR UPDATE OF email_normalized, status, token_hash, expires_at ON app.platform_invitations
FOR EACH ROW EXECUTE FUNCTION app.guard_invitation_email();
