CREATE TABLE app.approval_authorities (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES app.tenants(id),
 membership_id uuid NOT NULL,company_id uuid,department_id uuid,category_id uuid,
 level integer NOT NULL CHECK(level BETWEEN 1 AND 100),can_publish boolean NOT NULL,oversight boolean NOT NULL,
 active boolean NOT NULL, UNIQUE(tenant_id,membership_id),
 CHECK ((level<100 AND NOT oversight) OR (level=100 AND company_id IS NULL AND department_id IS NULL AND category_id IS NULL AND can_publish)),
 FOREIGN KEY(tenant_id,membership_id) REFERENCES app.tenant_memberships(tenant_id,id),
 FOREIGN KEY(tenant_id,company_id) REFERENCES app.companies(tenant_id,id),
 FOREIGN KEY(tenant_id,department_id) REFERENCES app.departments(tenant_id,id),
 FOREIGN KEY(tenant_id,category_id) REFERENCES app.document_categories(tenant_id,id)
);
--> statement-breakpoint
CREATE TABLE app.approval_rules (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES app.tenants(id),
 company_id uuid,category_id uuid,mode text NOT NULL CHECK(mode IN ('direct','flexible','mandatory')),
 policy text NOT NULL DEFAULT 'strict' CHECK(policy IN ('strict','executive','independent')),
 steps jsonb NOT NULL,active boolean NOT NULL DEFAULT true, UNIQUE(tenant_id,id),
 CHECK(jsonb_typeof(steps)='array' AND (mode<>'mandatory' OR (policy='strict' AND jsonb_array_length(steps)>0))),
 FOREIGN KEY(tenant_id,company_id) REFERENCES app.companies(tenant_id,id),
 FOREIGN KEY(tenant_id,category_id) REFERENCES app.document_categories(tenant_id,id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX approval_rule_active ON app.approval_rules (tenant_id,company_id,category_id) NULLS NOT DISTINCT WHERE active;
--> statement-breakpoint
CREATE TABLE app.approval_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES app.tenants(id),
 document_id uuid NOT NULL,version_id uuid NOT NULL,rule_id uuid,submitter_id uuid NOT NULL,assignee_id uuid NOT NULL,
 state text NOT NULL CHECK(state IN ('under_review','pending_approval','approved','effective','revision_required','rejected','withdrawn','superseded')),
 mode text NOT NULL CHECK(mode IN ('direct','flexible','mandatory')),policy text NOT NULL CHECK(policy IN ('strict','executive','independent')),
 route jsonb NOT NULL CHECK(jsonb_typeof(route)='array' AND jsonb_array_length(route)>0),
 position_index integer NOT NULL DEFAULT 0,turn integer NOT NULL DEFAULT 1, self_approval boolean NOT NULL DEFAULT false,
 message text NOT NULL, due_at timestamptz,effective_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(NOT self_approval OR (policy<>'strict' AND mode<>'mandatory')),
 UNIQUE(tenant_id,id), UNIQUE(tenant_id,document_id,version_id),
 FOREIGN KEY(tenant_id,document_id,version_id) REFERENCES app.document_versions(tenant_id,document_id,id),
 FOREIGN KEY(tenant_id,rule_id) REFERENCES app.approval_rules(tenant_id,id),
 FOREIGN KEY(tenant_id,submitter_id) REFERENCES app.tenant_memberships(tenant_id,id),
 FOREIGN KEY(tenant_id,assignee_id) REFERENCES app.tenant_memberships(tenant_id,id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX approval_one_live ON app.approval_requests(tenant_id,document_id) WHERE state IN ('under_review','pending_approval','approved');
--> statement-breakpoint
CREATE INDEX approval_due ON app.approval_requests(effective_at,tenant_id) WHERE state='approved';
--> statement-breakpoint
CREATE INDEX approval_tasks ON app.approval_requests(tenant_id,assignee_id,state);
--> statement-breakpoint
CREATE TABLE app.approval_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL REFERENCES app.tenants(id),
 request_id uuid NOT NULL, turn integer NOT NULL,actor_id uuid,recipient_id uuid,
 action text NOT NULL, reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(tenant_id,request_id,turn),
 FOREIGN KEY(tenant_id,request_id) REFERENCES app.approval_requests(tenant_id,id),
 FOREIGN KEY(tenant_id,actor_id) REFERENCES app.tenant_memberships(tenant_id,id),
 FOREIGN KEY(tenant_id,recipient_id) REFERENCES app.tenant_memberships(tenant_id,id)
);
--> statement-breakpoint
DO $$
DECLARE n text;
BEGIN
 FOREACH n IN ARRAY ARRAY['approval_authorities','approval_rules','approval_requests','approval_events'] LOOP
 EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY',n);
 EXECUTE format('CREATE POLICY tenant_only ON app.%I USING (tenant_id=app.current_tenant_id()) WITH CHECK (tenant_id=app.current_tenant_id())',n);
 EXECUTE format('REVOKE ALL ON app.%I FROM PUBLIC, anon, authenticated, v1_docstor_app',n);
 EXECUTE format('GRANT SELECT, INSERT ON app.%I TO v1_docstor_app',n);
 END LOOP;
END $$;
--> statement-breakpoint
GRANT UPDATE ON app.approval_authorities,app.approval_requests TO v1_docstor_app;
--> statement-breakpoint
GRANT UPDATE(active) ON app.approval_rules TO v1_docstor_app;
--> statement-breakpoint
UPDATE app.permissions SET module_available=true,description=CASE code WHEN 'task:read' THEN 'View assigned approval tasks and decisions.' ELSE 'Approve controlled revisions within an explicit approval appointment.' END WHERE code IN ('document:approve','task:read');
--> statement-breakpoint
CREATE FUNCTION app.approval_candidates(t uuid,doc uuid)
RETURNS TABLE(member_id uuid,display_name text,level int,can_publish boolean,role_ids uuid[],oversight boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,app AS $$
SELECT a.membership_id,u.display_name,a.level,a.can_publish AND bool_or(p.code='document:approve'),array_agg(DISTINCT r.id),a.oversight
FROM app.approval_authorities a
JOIN app.documents d ON d.tenant_id=a.tenant_id AND d.id=doc
JOIN app.document_classifications dc ON dc.tenant_id=t AND dc.id=d.classification_id
JOIN app.tenant_memberships tm ON tm.tenant_id=t AND tm.id=a.membership_id AND tm.status='active' AND (tm.expires_at IS NULL OR tm.expires_at>now())
JOIN app.user_profiles u ON u.id=tm.user_profile_id AND u.status='active'
JOIN app.role_assignments ra ON ra.tenant_id=t AND ra.tenant_membership_id=tm.id AND ra.status='active' AND (ra.expires_at IS NULL OR ra.expires_at>now())
JOIN app.roles r ON r.tenant_id=t AND r.id=ra.role_id AND r.status='active'
JOIN app.role_permissions rp ON rp.tenant_id=t AND rp.role_id=r.id
JOIN app.permissions p ON p.code=rp.permission_code AND p.status='active'
WHERE a.tenant_id=t AND t=app.current_tenant_id() AND a.active
AND (a.company_id IS NULL OR a.company_id=d.company_id)
AND (a.department_id IS NULL OR a.department_id=d.department_id)
AND (a.category_id IS NULL OR a.category_id=d.category_id)
AND (d.company_id IS NULL OR EXISTS(SELECT 1 FROM app.companies c WHERE c.tenant_id=t AND c.id=d.company_id AND c.status='active'))
AND (d.department_id IS NULL OR EXISTS(SELECT 1 FROM app.departments dep WHERE dep.tenant_id=t AND dep.id=d.department_id AND dep.status='active'))
AND (ra.scope_type='tenant' OR (ra.scope_type='company' AND ra.company_id=d.company_id) OR (ra.scope_type='department' AND ra.department_id=d.department_id))
AND dc.security_rank<=coalesce((SELECT max(cl.security_rank) FROM app.membership_clearances mc JOIN app.document_classifications cl ON cl.tenant_id=t AND cl.id=mc.classification_id
 WHERE mc.tenant_id=t AND mc.membership_id=tm.id AND mc.status='active' AND (mc.expires_at IS NULL OR mc.expires_at>now())
 AND (mc.scope_type='tenant' OR (mc.scope_type='company' AND mc.company_id=d.company_id) OR (mc.scope_type='department' AND mc.department_id=d.department_id))),2)
GROUP BY a.membership_id,u.display_name,a.level,a.can_publish,a.oversight
HAVING bool_or(p.code='document:read') AND bool_or(p.code='task:read') AND bool_or(p.code='document:preview')
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.approval_candidates(uuid,uuid) FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.approval_candidates(uuid,uuid) TO v1_docstor_app;
--> statement-breakpoint
CREATE FUNCTION app.can_see_working_copy(t uuid,doc uuid,m uuid,ver uuid DEFAULT NULL) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,app AS $$
SELECT t=app.current_tenant_id() AND (
 NOT EXISTS(SELECT 1 FROM app.approval_requests q WHERE q.tenant_id=t AND q.document_id=doc)
 OR EXISTS(SELECT 1 FROM app.tenant_memberships tm JOIN app.documents d ON d.tenant_id=t AND d.id=doc
 WHERE tm.tenant_id=t AND tm.id=m AND (d.owner_membership_id=m OR d.created_by_user_id=tm.user_profile_id OR EXISTS(
 SELECT 1 FROM app.document_versions v WHERE v.tenant_id=t AND v.document_id=doc AND v.created_by_user_id=tm.user_profile_id AND (ver IS NULL OR v.id=ver))))
 OR EXISTS(SELECT 1 FROM app.approval_requests q WHERE q.tenant_id=t AND q.document_id=doc AND (ver IS NULL OR q.version_id=ver) AND (q.state IN ('pending_approval','approved','under_review') OR q.submitter_id=m) AND
 (q.submitter_id=m OR q.assignee_id=m AND EXISTS(SELECT 1 FROM app.approval_candidates(t,doc) c WHERE c.member_id=m)))
 OR EXISTS(SELECT 1 FROM app.approval_authorities a WHERE a.tenant_id=t AND a.membership_id=m AND a.active AND a.oversight)
)
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.can_see_working_copy(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.can_see_working_copy(uuid,uuid,uuid,uuid) TO v1_docstor_app;
--> statement-breakpoint
CREATE FUNCTION app.guard_approval_content() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
DECLARE doc uuid;
BEGIN
 IF TG_TABLE_NAME='documents' THEN
   doc:=NEW.id;
   IF NEW.lifecycle_status<>'archived' AND ROW(OLD.category_id,OLD.title,OLD.description,OLD.owner_membership_id,OLD.classification_id,OLD.keywords,OLD.review_date,OLD.expiry_date)
     IS NOT DISTINCT FROM ROW(NEW.category_id,NEW.title,NEW.description,NEW.owner_membership_id,NEW.classification_id,NEW.keywords,NEW.review_date,NEW.expiry_date) THEN RETURN NEW; END IF;
 ELSE
   doc:=NEW.document_id;
   PERFORM 1 FROM app.documents WHERE tenant_id=NEW.tenant_id AND id=doc FOR UPDATE;
   IF TG_TABLE_NAME='document_files' THEN
     IF NOT EXISTS(SELECT 1 FROM app.document_versions WHERE tenant_id=NEW.tenant_id AND document_id=doc AND id=NEW.version_id AND status='draft') THEN
       RAISE EXCEPTION 'Revision is locked' USING ERRCODE='23514';
     END IF;
   END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM app.approval_requests WHERE tenant_id=NEW.tenant_id AND document_id=doc AND state IN ('under_review','pending_approval','approved')) THEN
   RAISE EXCEPTION 'Resolve the open approval first' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.guard_approval_content() FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
CREATE TRIGGER approval_lock_document BEFORE UPDATE ON app.documents FOR EACH ROW EXECUTE FUNCTION app.guard_approval_content();
--> statement-breakpoint
CREATE TRIGGER approval_lock_versions BEFORE INSERT ON app.document_versions FOR EACH ROW EXECUTE FUNCTION app.guard_approval_content();
--> statement-breakpoint
CREATE TRIGGER approval_lock_files BEFORE INSERT ON app.document_files FOR EACH ROW EXECUTE FUNCTION app.guard_approval_content();
