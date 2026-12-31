import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  dbRecordTenantAuditEvent,
  sql,
  sqlUuidArray,
  type DatabaseClient,
} from '@v1-docstor/database';
import type {
  ApprovalConfiguration,
  ApprovalRuleInput,
  AuthorityInput,
  ApprovalRule,
} from '@v1-docstor/contracts';
import type { TenantScopedAuthority } from '../../tenant-admin/tenant-scope.service.js';

export function requireAdmin(auth: TenantScopedAuthority) {
  if (
    !auth.scoped.tenantPermissions.includes('rbac:manage') ||
    !auth.scoped.tenantPermissions.includes('tenant:configure')
  )
    throw new ForbiddenException('Workspace role and settings management are required.');
}
export async function config(
  db: DatabaseClient,
  a: TenantScopedAuthority,
): Promise<ApprovalConfiguration> {
  requireAdmin(a);
  const t = a.tenantId;
  const res = await db.execute(sql`
 SELECT
 (SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',r.name) ORDER BY r.name),'[]') FROM app.roles r WHERE r.tenant_id=${t} AND r.status='active') roles,
 (SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'name',p.display_name) ORDER BY p.display_name),'[]') FROM app.tenant_memberships m JOIN app.user_profiles p ON p.id=m.user_profile_id WHERE m.tenant_id=${t} AND m.status='active' AND p.status='active' AND (m.expires_at IS NULL OR m.expires_at>now())) members,
 (SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'mode',r.mode,'policy',r.policy,'companyId',r.company_id,'categoryId',r.category_id,'steps',r.steps)),'[]') FROM app.approval_rules r WHERE r.tenant_id=${t} AND r.active) rules,
 (SELECT coalesce(jsonb_agg(jsonb_build_object('membershipId',m.id,'name',p.display_name,'level',x.level,'companyId',x.company_id,'departmentId',x.department_id,'categoryId',x.category_id,'canPublish',x.can_publish,'oversight',x.oversight,'active',x.active) ORDER BY x.level DESC,p.display_name),'[]')
 FROM app.approval_authorities x JOIN app.tenant_memberships m ON m.tenant_id=x.tenant_id AND m.id=x.membership_id JOIN app.user_profiles p ON p.id=m.user_profile_id WHERE x.tenant_id=${t}) authorities`);
  return res.rows[0] as unknown as ApprovalConfiguration;
}

export async function changeConfig(
  db: DatabaseClient,
  a: TenantScopedAuthority,
  input: ApprovalRuleInput | AuthorityInput,
) {
  requireAdmin(a);
  const t = a.tenantId;
  await db.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${t}::text, 814))`);
  const valid = await db.execute(sql`SELECT 1 WHERE
 (${input.companyId}::uuid IS NULL OR EXISTS (SELECT FROM app.companies WHERE tenant_id=${t} AND id=${input.companyId} AND status='active'))
 AND (${input.categoryId}::uuid IS NULL OR EXISTS (SELECT FROM app.document_categories WHERE tenant_id=${t} AND id=${input.categoryId} AND status='active'))`);
  if (!valid.rows.length)
    throw new BadRequestException('Choose an active company and category within this workspace.');
  let id: string;
  if ('membershipId' in input) {
    if (input.membershipId === a.membershipId)
      throw new ForbiddenException('Another administrator must manage your authority.');
    const m =
      await db.execute(sql`SELECT m.id FROM app.tenant_memberships m JOIN app.user_profiles u ON u.id=m.user_profile_id WHERE m.tenant_id=${t} AND m.id=${input.membershipId}
 AND (NOT ${input.active} OR (m.status='active' AND u.status='active' AND (m.expires_at IS NULL OR m.expires_at>now())))
 AND (${input.departmentId}::uuid IS NULL OR EXISTS (SELECT FROM app.departments d WHERE d.tenant_id=m.tenant_id AND d.id=${input.departmentId} AND d.status='active' AND d.company_id IS NOT DISTINCT FROM ${input.companyId}::uuid))`);
    if (!m.rows.length) throw new BadRequestException('Invalid member or department scope.');
    const saved =
      await db.execute(sql`INSERT INTO app.approval_authorities (tenant_id,membership_id,level,company_id,department_id,category_id,can_publish,oversight,active)
 VALUES (${t},${input.membershipId},${input.level},${input.companyId},${input.departmentId},${input.categoryId},${input.canPublish},${input.oversight},${input.active})
 ON CONFLICT(tenant_id,membership_id) DO UPDATE SET level=excluded.level,company_id=excluded.company_id,department_id=excluded.department_id,category_id=excluded.category_id,can_publish=excluded.can_publish,oversight=excluded.oversight,active=excluded.active RETURNING id`);
    id = String(saved.rows[0]!.id);
  } else {
    const ids = [...new Set(input.steps.map((s) => s.roleId))];
    if (ids.length) {
      const roles = await db.execute(
        sql`SELECT id FROM app.roles WHERE tenant_id=${t} AND status='active' AND id=ANY(${sqlUuidArray(ids)})`,
      );
      if (ids.length !== roles.rows.length)
        throw new BadRequestException('Select active roles in this workspace.');
    }
    if (
      input.policy !== 'strict' &&
      (
        await db.execute(
          sql`SELECT 1 FROM app.approval_authorities WHERE tenant_id=${t} AND membership_id=${a.membershipId} AND level=100 AND active`,
        )
      ).rows.length
    )
      throw new ForbiddenException(
        'An independent administrator must enable an executive exception.',
      );
    await db.execute(
      sql`UPDATE app.approval_rules SET active=false WHERE tenant_id=${t} AND active AND company_id IS NOT DISTINCT FROM ${input.companyId}::uuid AND category_id IS NOT DISTINCT FROM ${input.categoryId}::uuid`,
    );
    const saved =
      await db.execute(sql`INSERT INTO app.approval_rules(tenant_id,company_id,category_id,mode,policy,steps)
 VALUES(${t},${input.companyId},${input.categoryId},${input.mode},${input.policy},${JSON.stringify(input.steps)}::jsonb) RETURNING id`);
    id = String(saved.rows[0]!.id);
  }
  const authority = 'membershipId' in input;
  await dbRecordTenantAuditEvent(db, {
    tenantId: t,
    actorUserId: a.actorUserId,
    correlationId: a.correlationId,
    targetEntityId: id,
    targetEntityType: authority ? 'approval_authority' : 'approval_rule',
    eventType: authority ? 'approval.authority.updated' : 'approval.rule.published',
    outcome: 'success',
    metadata: { ...input },
  });
  return { id };
}

export const fallbackRule: ApprovalRule = {
  id: null,
  companyId: null,
  categoryId: null,
  mode: 'flexible',
  policy: 'strict',
  steps: [],
};
