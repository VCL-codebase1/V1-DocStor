import type { Endpoint } from './types.js';

// Tenant permissions are evaluated in services, including company and department scope.
// These descriptions explain those checks and never grant access.
const guidance: Record<string, string> = {};
function describe(names: string, text: string) {
  for (const name of names.split(' ')) guidance[name] = text;
}
function permissions(names: string, codes: string) {
  describe(
    names,
    'Relevant scoped permissions include ' +
      codes
        .split(' ')
        .map((code) => '\x60' + code + '\x60')
        .join(' or ') +
      '.',
  );
}
describe(
  'getOverview getDashboardOverview',
  'Metrics depend on your scope. Reporting mode requires report:read. Document totals also respect clearance.',
);
describe(
  'getMyAccess',
  'Requires active workspace membership. Returns only your own roles and access.',
);
permissions('getSettings', 'tenant:read tenant:configure');
permissions('updateSettings getOnboarding dismiss', 'tenant:configure');
permissions('listAuditEvents', 'audit:read');
for (const [entity, plural] of [
  ['Company', 'Companies'],
  ['Department', 'Departments'],
  ['Branch', 'Branches'],
] as const) {
  const code = entity.toLowerCase();
  permissions(
    'list' + plural,
    'organisation:read organisation:manage ' +
      code +
      ':create ' +
      code +
      ':update ' +
      code +
      ':manage_lifecycle',
  );
  permissions(
    'get' + entity,
    'organisation:read organisation:manage ' + code + ':update ' + code + ':manage_lifecycle',
  );
  permissions('create' + entity, code + ':create organisation:manage');
  permissions('update' + entity, code + ':update organisation:manage');
  permissions(
    'suspend' + entity + ' reactivate' + entity + ' archive' + entity,
    code + ':manage_lifecycle organisation:manage',
  );
}
permissions(
  'listMemberships getMembership',
  'membership:read membership:manage membership:suspend membership:assign_scope',
);
permissions('updateMembership', 'membership:manage');
permissions(
  'suspendMembership reactivateMembership revokeMembership',
  'membership:suspend membership:manage',
);
permissions(
  'assignCompany assignDepartment revokeCompany revokeDepartment',
  'membership:assign_scope membership:manage',
);
permissions('listPermissions', 'rbac:read rbac:manage rbac:role_create rbac:role_assign');
permissions(
  'listRoles',
  'rbac:read rbac:manage rbac:role_create rbac:role_assign membership:invite',
);
permissions('getRole', 'rbac:read rbac:manage rbac:role_create rbac:role_update rbac:role_assign');
permissions('createRole duplicateRole', 'rbac:role_create rbac:manage');
permissions('updateRole archiveRole', 'rbac:role_update rbac:manage');
permissions('listRoleAssignments', 'rbac:read membership:read');
permissions('assignRole revokeRoleAssignment', 'rbac:role_assign rbac:manage');
permissions('checkTenantInvitationEmail', 'membership:invite membership:manage');
permissions('listInvitations', 'invitation:read invitation:manage membership:invite');
describe(
  'createInvitation',
  'Requires invitation authority (membership:invite or membership:manage) and delegation rights for the requested roles. Privileged invitations require fresh MFA.',
);
permissions('resendInvitation revokeInvitation', 'invitation:manage membership:invite');
permissions('listLibraries', 'library:read library:create');
permissions('getLibrary', 'library:read library:create library:update');
permissions('createLibrary', 'library:create');
permissions('updateLibrary', 'library:update');
permissions('archiveLibrary', 'library:archive');
permissions('listFolders', 'folder:read library:read');
for (const action of ['create', 'update', 'move', 'archive'])
  permissions(action + 'Folder', 'folder:' + action);
describe(
  'listCategories listClassifications getNumbering',
  'Available to active workspace members.',
);
permissions('createCategory updateCategory archiveCategory', 'document_category:manage');
permissions('updateNumbering', 'document_numbering:manage');
permissions('listDocuments getDocument listVersions setFavourite', 'document:read');
permissions(
  'listDocumentMemberOptions',
  'document:create document:update document:access_grant document:access_revoke document:clearance_manage document:clearance_read membership:read',
);
permissions('registerDocument', 'document:create');
permissions('updateDocument moveDocuments', 'document:update');
permissions('shareDocuments', 'document:access_grant');
permissions('archiveDocument archiveDocuments', 'document:archive');
permissions('createVersion', 'document:version_create');
permissions('listActivity', 'document:audit_read audit:read');
permissions('initiateUpload', 'document:upload');
describe('getUploadStatus', 'Requires the initiating account or document:read for this document.');
describe(
  'completeUpload cancelUpload',
  'Requires the initiating account or document:upload for this document.',
);
permissions('previewFile', 'document:preview');
permissions('authorizeDownload streamDownloadFile', 'document:download');
permissions('listGrants createGrant revokeGrant', 'document:access_grant document:access_revoke');
permissions('listClearances', 'document:clearance_read document:clearance_manage');
permissions('grantClearance revokeClearance', 'document:clearance_manage');

describe(
  'approvalConfiguration appointAuthority publishApprovalRule',
  'Requires workspace rbac:manage and tenant:configure. Administrators cannot appoint themselves.',
);
describe(
  'approvalInbox',
  'Requires task:read. Oversight is limited to appointed executives with document access.',
);
describe(
  'approvalPanel submitApproval decideApproval',
  'Requires document access and clearance. Submission requires document:update. Approval requires scoped document:approve and explicit authority.',
);
describe(
  'listNotifications markNotificationRead markAllNotificationsRead getNotificationPreferences updateNotificationPreferences registerPushSubscription unregisterPushSubscription',
  'Available to active workspace members for their own notifications, preferences and device push subscriptions.',
);
describe(
  'listReviewExpiry getDocumentReview updateDocumentReviewSchedule completeDocumentReview escalateDocumentReview',
  'Requires document:read and clearance. Updating schedules or escalating requires governance:review or document ownership. Completing a review also allows the assigned reviewer.',
);
describe(
  'listRecordsOverview listRetentionPolicies createRetentionPolicy updateRetentionPolicy archiveRetentionPolicy listLegalHolds createLegalHold releaseLegalHold queueDocumentDisposal cancelDocumentDisposal executeDocumentDisposal listDisposalCertificates',
  'Requires scoped record:manage permission. Document operations also enforce document:read and clearance. Applying/releasing legal holds and executing final disposal require fresh MFA verification.',
);
describe(
  'getAiSettings',
  'Available to active workspace members so AI UI controls reflect workspace opt-in and provider status.',
);
describe(
  'updateAiSettings getAiUsage reindexAiDocuments',
  'Requires tenant:configure (or audit:read for usage). Updating AI governance settings requires tenant:configure and fresh MFA verification. Backfill reindexing requires tenant:configure.',
);
describe(
  'suggestDocumentMetadata generateDocumentSummary generateDocumentDiff askDocstor',
  'Requires workspace AI opt-in, GEMINI_API_KEY configuration, document:read and document:preview within scope, clearance and classification within the workspace AI ceiling. Provider requests use store=false.',
);
export function scopeOf(id: string, op: Endpoint) {
  if (op.public) return 'public';
  if (op.platform) return 'platform';
  return /^(Auth|Me)Controller_/.test(id) ? 'account' : 'tenant';
}
export function accessNotes(id: string, op: Endpoint) {
  const scope = scopeOf(id, op);
  const fresh = op.stepUp ? ' Fresh MFA verification (AAL2) is required.' : '';
  if (scope === 'public') return 'Public endpoint. No bearer token required.';
  if (scope === 'account') return 'Use your Supabase access token. No tenant header required.';
  if (scope === 'platform')
    return 'Requires platform_super_admin, AAL2 and ' + op.platform!.join(', ') + '.' + fresh;
  const action = id.slice(id.indexOf('_') + 1);
  if (!guidance[action]) throw new Error('Missing tenant access guidance for ' + id);
  const clearance = /^(Documents|DocumentAccess|UploadsFiles)Controller_/.test(id)
    ? ' Document access is subject to clearance.'
    : '';
  return (
    guidance[action] +
    clearance +
    (fresh || ' Workspace policy and privileged permissions may require MFA.')
  );
}
