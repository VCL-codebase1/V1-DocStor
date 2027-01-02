import { ForbiddenException } from '@nestjs/common';
import type { MyAccess } from '@v1-docstor/contracts';
import { sql, type DatabaseClient } from '@v1-docstor/database';
import type { TenantScopedAuthority } from './tenant-scope.service.js';

// One snapshot for the signed-in member. Company links, assignments and
// clearance grants have independent scopes and expiry rules.
export async function readMyAccess(
  db: DatabaseClient,
  auth: TenantScopedAuthority,
): Promise<MyAccess> {
  const result = await db.execute(sql`
 WITH member AS (
   SELECT id, tenant_id, job_title FROM app.tenant_memberships
   WHERE tenant_id=${auth.tenantId}::uuid AND id=${auth.membershipId}::uuid
     AND user_profile_id=${auth.actorUserId}::uuid AND status='active'
     AND (expires_at IS NULL OR expires_at>now())
 ), linked AS (
   SELECT cm.id, cm.company_id, cm.tenant_id, cm.is_primary, cm.job_title, c.display_name
   FROM member m JOIN app.company_memberships cm ON cm.tenant_id=m.tenant_id AND cm.tenant_membership_id=m.id
   JOIN app.companies c ON c.tenant_id=cm.tenant_id AND c.id=cm.company_id
   WHERE cm.status='active' AND c.status='active' AND (cm.expires_at IS NULL OR cm.expires_at>now())
 )
 SELECT m.job_title "jobTitle",
   (SELECT coalesce(jsonb_agg(jsonb_build_object(
     'name',l.display_name,'jobTitle',l.job_title,'primary',l.is_primary,
     'departments',ARRAY(SELECT d.name FROM app.department_memberships dm
       JOIN app.departments d ON d.tenant_id=dm.tenant_id AND d.id=dm.department_id AND d.company_id=l.company_id
       WHERE dm.tenant_id=l.tenant_id AND dm.company_membership_id=l.id AND dm.status='active' AND d.status='active'
       ORDER BY d.name)
   ) ORDER BY l.is_primary DESC,l.display_name),'[]') FROM linked l) companies,
   ARRAY(SELECT d.name FROM app.department_memberships dm
      JOIN app.departments d ON d.tenant_id=dm.tenant_id AND d.id=dm.department_id
      WHERE dm.tenant_id=m.tenant_id AND dm.tenant_membership_id=m.id AND dm.status='active'
        AND d.company_id IS NULL AND d.status='active' ORDER BY d.name) "groupDepartments",
   (SELECT coalesce(jsonb_agg(jsonb_build_object(
       'assignmentId',a.id,'name',r.name,'scope',a.scope_type,
       'company',c.display_name,'department',d.name,'expiresAt',a.expires_at,
       'permissions',(SELECT coalesce(jsonb_agg(jsonb_build_object(
          'code',p.code,'description',p.description,'available',p.module_available
       ) ORDER BY p.module,p.code),'[]')
       FROM app.role_permissions rp JOIN app.permissions p ON p.code=rp.permission_code AND p.status='active'
       WHERE rp.tenant_id=a.tenant_id AND rp.role_id=r.id)
     ) ORDER BY (a.scope_type='tenant') DESC,coalesce(l.is_primary,false) DESC,
       (a.scope_type='company') DESC,r.name,a.id),'[]')
    FROM app.role_assignments a
    JOIN app.roles r ON r.tenant_id=a.tenant_id AND r.id=a.role_id AND r.status='active'
    LEFT JOIN app.departments d ON d.tenant_id=a.tenant_id AND d.id=a.department_id
    LEFT JOIN app.companies c ON c.tenant_id=a.tenant_id AND c.id=coalesce(a.company_id,d.company_id)
    LEFT JOIN linked l ON l.company_id=c.id AND l.tenant_id=a.tenant_id
    WHERE a.tenant_id=m.tenant_id AND a.tenant_membership_id=m.id AND a.status='active'
      AND (a.expires_at IS NULL OR a.expires_at>now())) roles,
   (SELECT coalesce(jsonb_agg(jsonb_build_object(
     'company',c.display_name,'department',d.name,'label',cls.label,'rank',cls.security_rank,'expiresAt',mc.expires_at
    ) ORDER BY cls.security_rank DESC,c.display_name,d.name),'[]')
    FROM app.membership_clearances mc
    JOIN app.document_classifications cls ON cls.tenant_id=mc.tenant_id AND cls.id=mc.classification_id
    LEFT JOIN app.departments d ON d.tenant_id=mc.tenant_id AND d.id=mc.department_id
    LEFT JOIN app.companies c ON c.tenant_id=mc.tenant_id AND c.id=coalesce(mc.company_id,d.company_id)
    WHERE mc.tenant_id=m.tenant_id AND mc.membership_id=m.id AND mc.status='active'
      AND (mc.expires_at IS NULL OR mc.expires_at>now())) clearances,
   (SELECT jsonb_build_object('level',a.level,'company',c.display_name,'department',d.name,
     'category',cat.name,'canPublish',a.can_publish,'oversight',a.oversight)
    FROM app.approval_authorities a
    LEFT JOIN app.departments d ON d.tenant_id=a.tenant_id AND d.id=a.department_id
    LEFT JOIN app.companies c ON c.tenant_id=a.tenant_id AND c.id=coalesce(a.company_id,d.company_id)
    LEFT JOIN app.document_categories cat ON cat.tenant_id=a.tenant_id AND cat.id=a.category_id
    WHERE a.tenant_id=m.tenant_id AND a.membership_id=m.id AND a.active) authority
 FROM member m`);
  const snapshot = result.rows[0] as unknown as MyAccess | undefined;
  if (!snapshot) throw new ForbiddenException('Active workspace membership required.');
  return snapshot;
}
