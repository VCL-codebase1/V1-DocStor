import { sql } from 'drizzle-orm';
import type { DatabaseClient } from './client.js';
import {
  buildAuthorisedDocumentPredicate,
  type DocumentVisibilityContext,
} from './document-queries.js';
import { sqlUuidArray } from './tenant-admin-queries.js';

type Ownership = { ownership_scope: 'company' | 'tenant'; company_id: string | null };
type Source = Ownership & {
  id: string;
  department_id: string | null;
  library_id: string;
  folder_id: string | null;
  lifecycle_status: string;
  approval_locked?: boolean;
};
type Destination = Ownership & { library_name: string; folder_name: string | null };

export async function dbLockDocumentSelection(
  db: DatabaseClient,
  tenantId: string,
  visibility: DocumentVisibilityContext,
  ids: string[],
) {
  // Lock in a stable order. Match the exact update clearance even for explicit ranks below Internal.
  const result = await db.execute(sql`
 SELECT d.id,d.department_id,d.ownership_scope,d.company_id,d.library_id,d.folder_id,d.lifecycle_status,
 EXISTS(SELECT 1 FROM app.approval_requests ar WHERE ar.tenant_id=d.tenant_id AND ar.document_id=d.id AND ar.state IN ('pending_approval','under_review','approved')) AS approval_locked
 FROM app.documents d
 JOIN app.document_classifications cls ON cls.tenant_id=d.tenant_id AND cls.id=d.classification_id
 JOIN app.document_libraries src ON src.tenant_id=d.tenant_id AND src.id=d.library_id
   AND src.ownership_scope=d.ownership_scope AND src.company_id IS NOT DISTINCT FROM d.company_id
 WHERE d.tenant_id=${tenantId}::uuid AND d.id=ANY(${sqlUuidArray(ids)})
 AND ${buildAuthorisedDocumentPredicate(visibility, 'd', 'cls')}
 AND cls.security_rank <= (SELECT coalesce(max(c.security_rank),2)
 FROM app.membership_clearances mc JOIN app.document_classifications c
 ON c.tenant_id=mc.tenant_id AND c.id=mc.classification_id
 WHERE mc.tenant_id=d.tenant_id AND mc.membership_id=${visibility.membershipId}::uuid
 AND mc.status='active' AND (mc.expires_at IS NULL OR mc.expires_at>now())
 AND (mc.scope_type='tenant' OR (mc.scope_type='company' AND mc.company_id=d.company_id)
 OR (mc.scope_type='department' AND mc.department_id=d.department_id)))
 ORDER BY d.id FOR UPDATE OF d`);
  return result.rows as unknown as Source[];
}

export async function dbLockMoveTarget(
  db: DatabaseClient,
  tenantId: string,
  libraryId: string,
  folderId: string | null,
) {
  const result = await db.execute(sql`
 SELECT l.ownership_scope,l.company_id,l.name library_name,${folderId ? sql`f.name` : sql`NULL::text`} folder_name
 FROM app.document_libraries l
 ${
   folderId
     ? sql`JOIN app.folders f ON f.tenant_id=l.tenant_id AND f.library_id=l.id
 AND f.id=${folderId}::uuid AND f.status='active'`
     : sql``
 }
 WHERE l.tenant_id=${tenantId}::uuid AND l.id=${libraryId}::uuid AND l.status='active'
 FOR SHARE OF l${folderId ? sql`,f` : sql``}`);
  return result.rows[0] as Destination | undefined;
}

// Call after locking and authorising the entire selection in this transaction.
export async function dbApplyDocumentMove(
  db: DatabaseClient,
  input: {
    tenantId: string;
    actorUserId: string;
    correlationId?: string | null;
    ids: string[];
    libraryId: string;
    folderId: string | null;
    target: Destination;
  },
) {
  const result = await db.execute(sql`
 WITH moved AS (
 UPDATE app.documents d SET library_id=${input.libraryId}::uuid, folder_id=${input.folderId}::uuid,
 updated_by_user_id=${input.actorUserId}::uuid,updated_at=now(),version=d.version+1
 FROM app.documents prev JOIN app.document_libraries l ON l.tenant_id=prev.tenant_id AND l.id=prev.library_id
 LEFT JOIN app.folders f ON f.tenant_id=prev.tenant_id AND f.id=prev.folder_id
 WHERE d.tenant_id=${input.tenantId}::uuid AND d.id=ANY(${sqlUuidArray(input.ids)})
 AND prev.tenant_id=d.tenant_id AND prev.id=d.id
 AND d.ownership_scope=${input.target.ownership_scope} AND d.company_id IS NOT DISTINCT FROM ${input.target.company_id}::uuid
 RETURNING d.id,prev.library_id,prev.folder_id,l.name library_name,f.name folder_name)
 INSERT INTO audit.events(tenant_id,actor_user_id,actor_type,event_type,target_entity_type,target_entity_id,outcome,correlation_id,metadata)
 SELECT ${input.tenantId}::uuid,${input.actorUserId}::uuid,'user','document.moved','document',id::text,
 'success',${input.correlationId ?? null}::text,jsonb_build_object(
 'fromLibraryId',library_id,'fromFolderId',folder_id,'fromLibrary',library_name,'fromFolder',folder_name,
 'toLibraryId',${input.libraryId}::uuid,'toFolderId',${input.folderId}::uuid,
 'toLibrary',${input.target.library_name}::text,'toFolder',${input.target.folder_name}::text)
 FROM moved`);
  return result.rowCount;
}
