import { ConflictException } from '@nestjs/common';
import { sql, type DatabaseClient } from '@v1-docstor/database';
import { enqueueApprovalNotification } from '../../notifications/notification-dispatch.js';
import { cancelStaleReminders } from '../review-expiry/review-reminders.js';

export async function setRevisionState(
  db: DatabaseClient,
  t: string,
  doc: string,
  versionId: string,
  state: string,
) {
  await db.execute(
    sql`UPDATE app.document_versions SET status=${state} WHERE tenant_id=${t} AND document_id=${doc} AND id=${versionId}`,
  );
  await db.execute(sql`UPDATE app.documents SET lifecycle_status=CASE WHEN effective_version_id IS NULL THEN ${state} ELSE 'effective' END,
 version=version+1,updated_at=now() WHERE tenant_id=${t} AND id=${doc}`);
}

export async function publish(
  db: DatabaseClient,
  t: string,
  documentId: string,
  requestId: string,
) {
  const locked = await db.execute(
    sql`SELECT effective_version_id FROM app.documents WHERE tenant_id=${t} AND id=${documentId} FOR UPDATE`,
  );
  const current = await db.execute(sql`SELECT q.version_id,q.turn,q.assignee_id,q.submitter_id,
 (d.lifecycle_status NOT IN ('archived','withdrawn','expired') AND (d.expiry_date IS NULL OR d.expiry_date>now())
 AND v.status='approved' AND EXISTS(SELECT 1 FROM app.document_files f WHERE f.tenant_id=q.tenant_id AND f.version_id=v.id)
 AND NOT EXISTS(SELECT 1 FROM app.document_files f WHERE f.tenant_id=q.tenant_id AND f.version_id=v.id AND (NOT f.is_promoted OR f.scan_status<>'clean' OR f.processing_status<>'available'))
 AND EXISTS(SELECT 1 FROM app.approval_candidates(q.tenant_id,d.id) c WHERE c.member_id=q.assignee_id AND c.can_publish
 AND (q.mode<>'mandatory' OR (q.route->q.position_index->>'roleId')::uuid=ANY(c.role_ids))
 AND (CASE WHEN q.self_approval THEN c.level=100 ELSE c.level>greatest(
 coalesce((q.route->q.position_index->>'forwardedByLevel')::int,0),
 coalesce((SELECT x.level FROM app.approval_authorities x WHERE x.tenant_id=q.tenant_id AND x.membership_id=q.submitter_id AND x.active),0)) END))
 AND (NOT q.self_approval OR q.rule_id=(SELECT r.id FROM app.approval_rules r WHERE r.tenant_id=q.tenant_id AND r.active
 AND (r.company_id IS NULL OR r.company_id=d.company_id) AND (r.category_id IS NULL OR r.category_id=d.category_id)
 ORDER BY (r.category_id IS NOT NULL) DESC,(r.company_id IS NOT NULL) DESC LIMIT 1))
 ) eligible
 FROM app.approval_requests q JOIN app.documents d ON d.tenant_id=q.tenant_id AND d.id=q.document_id
 JOIN app.document_versions v ON v.tenant_id=q.tenant_id AND v.id=q.version_id
 WHERE q.tenant_id=${t} AND q.id=${requestId} AND q.document_id=${documentId} AND q.state='approved'
 AND (q.effective_at IS NULL OR q.effective_at<=now()) FOR UPDATE OF q`);
  const row = current.rows[0];
  if (!row) return;
  if (!row.eligible)
    throw new ConflictException(
      'Revision or authority is no longer eligible for publication. Withdraw and resubmit.',
    );
  const old = locked.rows[0]?.effective_version_id;
  if (old) {
    await db.execute(
      sql`UPDATE app.document_versions SET status='superseded' WHERE tenant_id=${t} AND id=${old}`,
    );
    await db.execute(
      sql`UPDATE app.approval_requests SET state='superseded' WHERE tenant_id=${t} AND version_id=${old} AND state='effective'`,
    );
    await cancelStaleReminders(db, t, documentId, 'version_superseded');
  }
  await db.execute(
    sql`UPDATE app.document_versions SET status='effective' WHERE tenant_id=${t} AND id=${row.version_id}`,
  );
  await db.execute(
    sql`UPDATE app.approval_requests SET state='effective', turn=turn+1 WHERE tenant_id=${t} AND id=${requestId}`,
  );
  await db.execute(
    sql`UPDATE app.documents SET lifecycle_status='effective',effective_version_id=${row.version_id},updated_at=now(),version=version+1 WHERE tenant_id=${t} AND id=${documentId}`,
  );
  await db.execute(
    sql`INSERT INTO app.approval_events(tenant_id,request_id,turn,action,reason) VALUES(${t},${requestId},${row.turn},'published','')`,
  );
  await db.execute(sql`INSERT INTO audit.events (tenant_id,actor_type,event_type,target_entity_type,target_entity_id,outcome,metadata)
 VALUES(${t},'system','document.approval.published','document',${documentId},'success',jsonb_build_object('requestId',${requestId}::uuid,'versionId',${row.version_id}::uuid))`);
  await enqueueApprovalNotification(db, {
    tenantId: t,
    recipientMembershipId: typeof row.submitter_id === 'string' ? row.submitter_id : null,
    eventType: 'approval.published',
    documentId,
    approvalRequestId: requestId,
    dedupeKey: `req:${requestId}:published`,
  });
}
