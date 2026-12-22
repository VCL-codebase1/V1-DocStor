import { sql } from 'drizzle-orm';
import type { DatabaseClient } from './client.js';
import { sqlUuidArray } from './tenant-admin-queries.js';

type Batch = {
  tenantId: string;
  actorUserId: string;
  correlationId: string;
  documentIds: string[];
};

// Run only after locking and authorising the complete selection in this transaction.
export async function dbArchiveSelection(db: DatabaseClient, input: Batch & { reason: string }) {
  const result = await db.execute(sql`
 WITH archived AS (
   UPDATE app.documents d SET lifecycle_status='archived',version=d.version+1,
     updated_by_user_id=${input.actorUserId}::uuid,updated_at=now()
   FROM app.documents previous
   WHERE d.tenant_id=${input.tenantId}::uuid AND d.id=ANY(${sqlUuidArray(input.documentIds)})
     AND previous.tenant_id=d.tenant_id AND previous.id=d.id AND d.lifecycle_status<>'archived'
   RETURNING d.id,previous.lifecycle_status
 )
 INSERT INTO audit.events(tenant_id,actor_user_id,actor_type,event_type,target_entity_type,target_entity_id,outcome,correlation_id,metadata)
 SELECT ${input.tenantId}::uuid,${input.actorUserId}::uuid,'user','document.archived','document',id::text,
 'success',${input.correlationId}::text,jsonb_build_object('reason',${input.reason}::text,'previous_status',lifecycle_status)
 FROM archived`);
  return result.rowCount;
}

export async function dbShareSelection(
  db: DatabaseClient,
  input: Batch & {
    grant: {
      granteeMembershipId: string;
      canReadMetadata: boolean;
      canPreview: boolean;
      canDownload: boolean;
      reason?: string;
      expiresAt?: string | null;
    };
  },
) {
  const { grant } = input;
  const result = await db.execute(sql`
 WITH recipient AS (
 SELECT tm.id FROM app.tenant_memberships tm JOIN app.user_profiles u ON u.id=tm.user_profile_id
 WHERE tm.tenant_id=${input.tenantId}::uuid AND tm.id=${grant.granteeMembershipId}::uuid
 AND tm.user_profile_id<>${input.actorUserId}::uuid AND tm.status='active' AND u.status='active'
 FOR SHARE OF tm
 ), granted AS (
 INSERT INTO app.document_access_grants(tenant_id, document_id, grantee_membership_id,
 can_read_metadata,can_preview,can_download,reason,granted_by_user_id,expires_at)
 SELECT d.tenant_id,d.id,recipient.id,${grant.canReadMetadata}::boolean,${grant.canPreview}::boolean,
 ${grant.canDownload}::boolean,${grant.reason ?? null}::text,${input.actorUserId}::uuid,${grant.expiresAt ?? null}::timestamptz
 FROM app.documents d CROSS JOIN recipient
 WHERE d.tenant_id=${input.tenantId}::uuid AND d.id=ANY(${sqlUuidArray(input.documentIds)})
 AND d.lifecycle_status<>'archived'
 RETURNING id,document_id,grantee_membership_id,can_read_metadata,can_preview,can_download
 )
 INSERT INTO audit.events(tenant_id,actor_user_id,actor_type,event_type,target_entity_type,target_entity_id,outcome,correlation_id,metadata)
 SELECT ${input.tenantId}::uuid,${input.actorUserId}::uuid,'user','document.access_grant.created','document',document_id::text,
 'success',${input.correlationId}::text,jsonb_build_object('grant_id',id,'grantee_membership_id',grantee_membership_id,
 'can_read_metadata',can_read_metadata,'can_preview',can_preview,'can_download',can_download)
 FROM granted`);
  return result.rowCount;
}
