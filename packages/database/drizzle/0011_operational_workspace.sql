CREATE TABLE app.workspace_setup (
 tenant_id uuid PRIMARY KEY REFERENCES app.tenants(id),
 completed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 checklist_version integer NOT NULL CHECK (checklist_version > 0),
 snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot)='object')
);
--> statement-breakpoint
CREATE TABLE app.workspace_setup_dismissals (
 tenant_id uuid NOT NULL REFERENCES app.workspace_setup(tenant_id),
 membership_id uuid NOT NULL,
 dismissed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (tenant_id,membership_id),
 FOREIGN KEY (tenant_id,membership_id) REFERENCES app.tenant_memberships(tenant_id,id)
);
--> statement-breakpoint
CREATE TABLE app.personal_documents (
 tenant_id uuid NOT NULL,
 membership_id uuid NOT NULL,
 document_id uuid NOT NULL,
 favourite boolean NOT NULL DEFAULT false,
 accessed_at timestamptz,
 PRIMARY KEY (tenant_id,membership_id,document_id),
 FOREIGN KEY (tenant_id,membership_id) REFERENCES app.tenant_memberships(tenant_id,id),
 FOREIGN KEY (tenant_id,document_id) REFERENCES app.documents(tenant_id,id)
);
CREATE INDEX personal_recent ON app.personal_documents(tenant_id,membership_id,accessed_at DESC) WHERE accessed_at IS NOT NULL;
CREATE INDEX personal_stars ON app.personal_documents(tenant_id,membership_id,document_id) WHERE favourite;
--> statement-breakpoint
ALTER TABLE app.workspace_setup ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.workspace_setup FORCE ROW LEVEL SECURITY;
CREATE POLICY setup_tenant ON app.workspace_setup USING (tenant_id=app.current_tenant_id());

ALTER TABLE app.workspace_setup_dismissals ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.workspace_setup_dismissals FORCE ROW LEVEL SECURITY;
CREATE POLICY own_membership ON app.workspace_setup_dismissals USING (
 tenant_id=app.current_tenant_id() AND EXISTS (
 SELECT 1 FROM app.tenant_memberships tm WHERE tm.tenant_id=workspace_setup_dismissals.tenant_id
 AND tm.id=workspace_setup_dismissals.membership_id AND tm.status='active' AND tm.user_profile_id=app.current_user_id()
 ));

ALTER TABLE app.personal_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.personal_documents FORCE ROW LEVEL SECURITY;
CREATE POLICY own_membership ON app.personal_documents USING (
 tenant_id=app.current_tenant_id() AND EXISTS (
 SELECT 1 FROM app.tenant_memberships tm WHERE tm.tenant_id=personal_documents.tenant_id
 AND tm.id=personal_documents.membership_id AND tm.status='active' AND tm.user_profile_id=app.current_user_id()
 ));

REVOKE ALL ON app.workspace_setup,app.workspace_setup_dismissals,app.personal_documents FROM PUBLIC, v1_docstor_app;
GRANT SELECT,INSERT ON app.workspace_setup,app.workspace_setup_dismissals,app.personal_documents TO v1_docstor_app;
GRANT UPDATE (favourite,accessed_at) ON app.personal_documents TO v1_docstor_app;
--> statement-breakpoint
CREATE FUNCTION app.document_search_vector(text,text,text,text[]) RETURNS tsvector
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path=pg_catalog AS $$
 SELECT setweight(to_tsvector('simple',coalesce($1,'') || ' ' || coalesce($2,'')), 'A')
 || setweight(to_tsvector('simple',coalesce(array_to_string($4,' '),'')), 'B')
 || setweight(to_tsvector('simple',coalesce($3,'')), 'C')
$$;
REVOKE ALL ON FUNCTION app.document_search_vector(text,text,text,text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.document_search_vector(text,text,text,text[]) TO v1_docstor_app;
CREATE INDEX documents_metadata_gin ON app.documents USING gin(app.document_search_vector(reference,title,description,keywords));
CREATE INDEX documents_reference_prefix ON app.documents(tenant_id,lower(reference) text_pattern_ops);
CREATE INDEX categories_metadata_gin ON app.document_categories USING gin(to_tsvector('simple',code || ' ' || name));
--> statement-breakpoint
UPDATE app.permissions SET module_available=true, description='View operational reports within existing resource permissions.' WHERE code='report:read';
INSERT INTO app.role_permissions(tenant_id,role_id,permission_code)
SELECT tenant_id,id,'report:read' FROM app.roles WHERE is_system_template AND code='tenant_admin' ON CONFLICT DO NOTHING;
