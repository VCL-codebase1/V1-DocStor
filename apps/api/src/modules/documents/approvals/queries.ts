import { ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  buildAuthorisedDocumentPredicate,
  dbGetDocumentById,
  sql,
  type DatabaseClient,
} from '@v1-docstor/database';
import type {
  ApprovalRule,
  ApprovalTask,
  ApprovalInbox,
  ApprovalRecord,
  Participant,
} from '@v1-docstor/contracts';
import type { TenantScopedAuthority } from '../../tenant-admin/tenant-scope.service.js';
import type { DocumentAccessService } from '../document-access.service.js';
import { fallbackRule } from './configuration.js';
import type { OpenRequest, Routing } from './routing.js';

export const taskSql = sql`SELECT q.id,q.document_id "documentId",q.version_id "versionId",d.title,d.reference,
 'v'||v.major_version||'.'||v.minor_version AS version,q.assignee_id "assigneeId",au.display_name assignee,
 q.submitter_id "submitterId",su.display_name submitter,q.state,q.mode,q.policy,q.route,q.position_index AS position,
 q.route->q.position_index->>'kind' kind,q.turn,q.rule_id "ruleId",q.due_at "dueAt",q.effective_at "effectiveAt",q.message,q.self_approval "selfApproval"
 FROM app.approval_requests q
 JOIN app.documents d ON d.tenant_id=q.tenant_id AND d.id=q.document_id
 JOIN app.document_classifications cls ON cls.tenant_id=d.tenant_id AND cls.id=d.classification_id
 JOIN app.document_versions v ON v.tenant_id=q.tenant_id AND v.document_id=d.id AND v.id=q.version_id
 JOIN app.tenant_memberships am ON am.tenant_id=q.tenant_id AND am.id=q.assignee_id
 JOIN app.user_profiles au ON au.id=am.user_profile_id
 JOIN app.tenant_memberships sm ON sm.tenant_id=q.tenant_id AND sm.id=q.submitter_id
 JOIN app.user_profiles su ON su.id=sm.user_profile_id`;
export type TaskRow = ApprovalTask & OpenRequest;
export function taskView(row: TaskRow): ApprovalTask {
  const {
    id,
    documentId,
    versionId,
    title,
    reference,
    version,
    assigneeId,
    assignee,
    submitterId,
    submitter,
    state,
    mode,
    kind,
    turn,
    dueAt,
    effectiveAt,
    message,
    selfApproval,
  } = row;
  return {
    id,
    documentId,
    versionId,
    title,
    reference,
    version,
    assigneeId,
    assignee,
    submitterId,
    submitter,
    state,
    mode,
    kind,
    turn,
    dueAt: dueAt ? new Date(dueAt).toISOString() : null,
    effectiveAt: effectiveAt ? new Date(effectiveAt).toISOString() : null,
    message,
    selfApproval,
  };
}
export async function inbox(
  db: DatabaseClient,
  a: TenantScopedAuthority,
  access: DocumentAccessService,
): Promise<ApprovalInbox> {
  if (!a.scoped.allPermissions.includes('task:read'))
    throw new ForbiddenException('Task access required.');
  const { visibility } = await access.buildVisibilityContext(db, a);
  const m = a.membershipId;
  const result = await db.execute(sql`SELECT tasks.*,coalesce(c.oversight,false) oversight FROM (
 ${taskSql} WHERE q.tenant_id=${a.tenantId} AND (q.state IN ('under_review','pending_approval','approved') OR (q.submitter_id=${m} AND q.state IN ('revision_required','rejected') AND NOT EXISTS (
 SELECT 1 FROM app.approval_requests newer WHERE newer.tenant_id=q.tenant_id AND newer.document_id=q.document_id AND newer.created_at>q.created_at)) OR (q.self_approval AND q.state IN ('effective','superseded')))
 AND (q.submitter_id=${m} OR q.assignee_id=${m}
 OR (q.self_approval AND ${a.scoped.tenantPermissions.includes('audit:read')})
 OR EXISTS(SELECT 1 FROM app.approval_authorities x WHERE x.tenant_id=${a.tenantId} AND x.membership_id=${m} AND x.active AND x.oversight))
 AND ${buildAuthorisedDocumentPredicate(visibility)}
 ) tasks LEFT JOIN LATERAL app.approval_candidates(${a.tenantId},tasks."documentId") c ON c.member_id=${m}
 WHERE tasks."submitterId"=${m} OR c.oversight OR (tasks."selfApproval" AND tasks.state IN ('approved','effective','superseded') AND ${a.scoped.tenantPermissions.includes('audit:read')}) OR (tasks."assigneeId"=${m} AND c.member_id IS NOT NULL)
 ORDER BY tasks."dueAt" NULLS LAST,tasks.reference`);
  const rows = result.rows as unknown as (TaskRow & { oversight: boolean })[];
  const active = rows.filter((r) =>
    ['under_review', 'pending_approval', 'approved'].includes(r.state),
  );
  return {
    assigned: active.filter((r) => r.assigneeId === m && r.state !== 'approved').map(taskView),
    sent: rows
      .filter((r) => r.submitterId === m && !['effective', 'superseded'].includes(r.state))
      .map(taskView),
    oversight: active.filter((r) => r.oversight).map(taskView),
    executiveDecisions: rows
      .filter(
        (r) =>
          r.selfApproval &&
          ['approved', 'effective', 'superseded'].includes(r.state) &&
          (r.oversight || a.scoped.allPermissions.includes('audit:read')),
      )
      .map(taskView),
  };
}

interface ContextRow {
  versionId: string;
  version: string;
  status: string;
  ready: boolean;
  visible: boolean;
  expired: boolean;
  authors: string[];
  people: (Participant & { oversight: boolean })[];
  rule: ApprovalRule | null;
  submitterLevel: number;
}

export async function context(
  db: DatabaseClient,
  a: TenantScopedAuthority,
  access: DocumentAccessService,
  id: string,
  lock = false,
) {
  const t = a.tenantId;
  if (lock)
    await db.execute(
      sql`SELECT id FROM app.documents WHERE tenant_id=${t} AND id=${id} FOR UPDATE`,
    );
  const doc = await dbGetDocumentById(db, t, id);
  if (!doc || doc.document_type !== 'controlled')
    throw new NotFoundException('Controlled document not found.');
  const allowed = await access.assertDocumentAccess(db, a, doc, 'read', a.membershipId);
  const current = await db.execute(
    sql`${taskSql} WHERE q.tenant_id=${t} AND q.document_id=${id} AND q.state IN ('under_review','pending_approval','approved')`,
  );
  const task = current.rows[0] as TaskRow | undefined;
  const submitterId = task?.submitterId ?? a.membershipId;
  const result =
    await db.execute(sql`SELECT v.id "versionId",v.status,'v'||v.major_version||'.'||v.minor_version version,
 d.expiry_date<=now() expired, app.can_see_working_copy(d.tenant_id,d.id,${a.membershipId},v.id) visible,
 (SELECT count(*)>0 AND bool_and(f.processing_status='available' AND f.scan_status='clean' AND f.is_promoted)
 FROM app.document_files f WHERE f.tenant_id=d.tenant_id AND f.version_id=v.id) ready,
 ARRAY(SELECT m.id FROM app.tenant_memberships m WHERE m.tenant_id=d.tenant_id AND (m.user_profile_id=v.created_by_user_id OR m.id=d.owner_membership_id OR m.user_profile_id=d.created_by_user_id OR EXISTS(
 SELECT 1 FROM app.document_files f WHERE f.tenant_id=d.tenant_id AND f.version_id=v.id AND f.uploaded_by_user_id=m.user_profile_id))) authors,
 (SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.member_id,'name',c.display_name,'level',c.level,'roleIds',c.role_ids,'canPublish',c.can_publish,'oversight',c.oversight) ORDER BY c.level,c.display_name),'[]') FROM app.approval_candidates(d.tenant_id,d.id) c) people,
 coalesce((SELECT x.level FROM app.approval_authorities x WHERE x.tenant_id=d.tenant_id AND x.membership_id=${submitterId} AND x.active),0) "submitterLevel",
 (SELECT jsonb_build_object('id',r.id,'companyId',r.company_id,'categoryId',r.category_id,'mode',r.mode,'policy',r.policy,'steps',r.steps)
 FROM app.approval_rules r WHERE r.tenant_id=d.tenant_id AND r.active AND (r.company_id IS NULL OR r.company_id=d.company_id)
 AND (r.category_id IS NULL OR r.category_id=d.category_id)
 ORDER BY (r.category_id IS NOT NULL) DESC,(r.company_id IS NOT NULL) DESC LIMIT 1) AS rule
 FROM app.documents d JOIN app.document_versions v ON v.tenant_id=d.tenant_id AND v.document_id=d.id
 WHERE d.tenant_id=${t} AND d.id=${id} ORDER BY v.major_version DESC,v.minor_version DESC LIMIT 1`);
  const info = result.rows[0] as unknown as ContextRow | undefined;
  if (!info) throw new NotFoundException('Revision not found.');
  const rule = info.rule ?? fallbackRule;
  const ctx: Routing = {
    rule,
    people: info.people,
    submitterLevel: info.submitterLevel,
    authors: info.authors,
    submitterId,
  };
  const me = info.people.find((p) => p.id === a.membershipId);
  const canIntervene = Boolean(me?.oversight) || a.scoped.tenantPermissions.includes('rbac:manage');
  const editor = info.visible && (await allowed('update')).allowed;
  const participant =
    editor ||
    canIntervene ||
    (a.scoped.tenantPermissions.includes('audit:read') && info.visible) ||
    task?.submitterId === a.membershipId ||
    (me && task?.assigneeId === a.membershipId);
  if (!participant)
    throw new ForbiddenException('Approval details are restricted to workflow participants.');
  const blocker = task
    ? 'A submission is already open.'
    : !editor
      ? 'Document update permission is required.'
      : info.status !== 'draft'
        ? 'Create a new draft revision to submit again.'
        : info.expired
          ? 'This document has expired.'
          : !info.ready
            ? 'All files must be available and scanned clean.'
            : null;
  return { doc, ctx, task, info, blocker, canIntervene };
}

export async function history(db: DatabaseClient, t: string, id: string) {
  const r =
    await db.execute(sql`SELECT e.action,coalesce(u.display_name,'Docstor') actor,e.reason,e.created_at AS at,
 'v'||v.major_version||'.'||v.minor_version AS version,to_user.display_name AS recipient
 FROM app.approval_events e JOIN app.approval_requests q ON q.tenant_id=e.tenant_id AND q.id=e.request_id
 JOIN app.document_versions v ON v.tenant_id=q.tenant_id AND v.id=q.version_id
 LEFT JOIN app.tenant_memberships m ON m.tenant_id=e.tenant_id AND m.id=e.actor_id
 LEFT JOIN app.user_profiles u ON u.id=m.user_profile_id
 LEFT JOIN app.tenant_memberships dest ON dest.tenant_id=e.tenant_id AND dest.id=e.recipient_id
 LEFT JOIN app.user_profiles to_user ON to_user.id=dest.user_profile_id
 WHERE e.tenant_id=${t} AND q.document_id=${id} ORDER BY e.created_at DESC`);
  return r.rows as unknown as ApprovalRecord[];
}
