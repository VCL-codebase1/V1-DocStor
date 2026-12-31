-- Additive migration: backfill the foundational `executive_approver` role template
-- for existing tenants so Workspace Administrators can assign it when onboarding
-- executives (e.g., Group MD / CEO) and customise permissions per tenant.

INSERT INTO app.roles (
  tenant_id,
  code,
  name,
  description,
  is_system_template,
  allowed_scopes,
  status
)
SELECT
  t.id,
  'executive_approver',
  'Executive Approver',
  'Senior executive authority for group or company document oversight, review, approval and reporting.',
  true,
  ARRAY['tenant', 'company']::text[],
  'active'
FROM app.tenants t
ON CONFLICT (tenant_id, code) DO NOTHING;

INSERT INTO app.role_permissions (tenant_id, role_id, permission_code)
SELECT
  r.tenant_id,
  r.id,
  p.code
FROM app.roles r
INNER JOIN app.permissions p
  ON p.code = ANY(ARRAY[
    'tenant:read',
    'dashboard:read',
    'organisation:read',
    'membership:read',
    'library:read',
    'folder:read',
    'document:read',
    'document:create',
    'document:update',
    'document:upload',
    'document:preview',
    'document:download',
    'document:version_create',
    'document:approve',
    'document:audit_read',
    'governance:review',
    'task:read',
    'audit:read',
    'report:read'
  ]::text[])
WHERE r.code = 'executive_approver'
  AND r.is_system_template = true
ON CONFLICT (tenant_id, role_id, permission_code) DO NOTHING;
