// Synthetic inputs only. Replace identifiers with IDs from the caller's workspace.
const companyId = '11111111-1111-4111-8111-111111111111';
const departmentId = '22222222-2222-4222-8222-222222222222';
const membershipId = '33333333-3333-4333-8333-333333333333';
const roleId = '44444444-4444-4444-8444-444444444444';
const invitation = { email: 'alex@example.com', displayName: 'Alex Taylor' };
const reason = 'Approved following the quarterly access review.';
const organisation = {
  displayName: 'Demo Company',
  legalName: 'Demo Company Limited',
  countryCode: 'NG',
  timezone: 'Africa/Lagos',
};
const role = { name: 'Document reader', code: 'document_reader' };
export const examples: Record<string, Record<string, unknown>> = {
  approvalAuthoritySchema: {
    membershipId,
    level: 50,
    companyId,
    departmentId: null,
    categoryId: null,
    canPublish: true,
    oversight: false,
    active: true,
    reason,
  },
  approvalRuleSchema: {
    companyId: null,
    categoryId: null,
    mode: 'flexible',
    policy: 'strict',
    steps: [],
  },
  approvalSubmissionSchema: {
    versionId: roleId,
    ruleId: null,
    participants: [membershipId],
    message: 'Please review the proposed revision.',
    dueAt: null,
    effectiveAt: null,
  },
  approvalDecisionSchema: {
    requestId: roleId,
    turn: 1,
    action: 'approve',
    reason: 'Reviewed against the approved standard.',
  },
  forgotPasswordSchema: { email: invitation.email },
  acceptInvitationRequestSchema: {
    displayName: invitation.displayName,
    firstName: 'Alex',
    lastName: 'Taylor',
  },
  invitationEmailLookupSchema: { email: 'new.member@example.com' },
  workspaceSelectionSchema: {
    workspaceType: 'tenant',
    tenantId: '55555555-5555-4555-8555-555555555555',
  },
  createTenantSchema: { ...organisation, slug: 'demo-company', storageQuotaGb: 50 },
  updateTenantSchema: { displayName: 'Demo Operations' },
  inviteTenantAdminSchema: invitation,
  invitePlatformAdminSchema: invitation,
  lifecycleReasonSchema: { reason },
  updatePlatformSettingsSchema: { defaultTenantQuotaGb: 50 },
  updateTenantSettingsSchema: { defaultReviewCycleDays: 180 },
  createCompanySchema: { ...organisation, companyCode: 'DEMO01' },
  updateCompanySchema: { displayName: 'Demo Operations' },
  tenantLifecycleReasonSchema: { reason },
  createDepartmentSchema: { companyId, name: 'Quality Assurance', code: 'QA' },
  updateDepartmentSchema: { name: 'Quality Management' },
  createBranchSchema: { companyId, name: 'Lagos Office', code: 'LAG', timezone: 'Africa/Lagos' },
  updateBranchSchema: { name: 'Lagos Central' },
  updateMembershipSchema: { jobTitle: 'Quality Analyst' },
  assignCompanyMembershipSchema: { companyId, isPrimary: true },
  assignDepartmentMembershipSchema: { companyId, departmentId },
  createRoleSchema: { ...role, allowedScopes: ['company'], permissionCodes: ['document:read'] },
  updateRoleSchema: { description: 'Read documents within an assigned company.' },
  duplicateRoleSchema: { name: 'Project reader', code: 'project_reader' },
  assignRoleSchema: { roleId, scopeType: 'company', companyId },
  createTenantInvitationSchema: {
    ...invitation,
    companyAssignments: [{ companyId, isPrimary: true }],
    roleAssignments: [{ roleId, scopeType: 'company', companyId }],
  },
  createLibrarySchema: { ownershipScope: 'company', companyId, name: 'Operations' },
  updateLibrarySchema: { name: 'Company operations' },
  createFolderSchema: { name: 'Procedures' },
  updateFolderSchema: { name: 'Standard procedures' },
  moveFolderSchema: { targetParentFolderId: null },
  docReasonSchema: { reason },
  createDocumentCategorySchema: { name: 'Procedures', code: 'SOP' },
  updateDocumentCategorySchema: { name: 'Standard operating procedures' },
  updateDocumentNumberingSchema: { sequenceLength: 5 },
  registerDocumentSchema: {
    ownershipScope: 'company',
    companyId,
    libraryId: '66666666-6666-4666-8666-666666666666',
    categoryId: '77777777-7777-4777-8777-777777777777',
    classificationId: '88888888-8888-4888-8888-888888888888',
    ownerMembershipId: membershipId,
    title: 'Quality inspection procedure',
  },
  shareDocumentsSchema: {
    documentIds: ['55555555-5555-4555-8555-555555555555'],
    grant: {
      granteeMembershipId: membershipId,
      canReadMetadata: true,
      canPreview: false,
      canDownload: false,
    },
  },
  archiveDocumentsSchema: {
    documentIds: ['55555555-5555-4555-8555-555555555555'],
    reason: 'Replaced by the approved policy.',
  },
  moveDocumentsSchema: {
    documents: [
      {
        documentId: '55555555-5555-4555-8555-555555555555',
        libraryId: '66666666-6666-4666-8666-666666666666',
        folderId: null,
      },
    ],
    targetLibraryId: '77777777-7777-4777-8777-777777777777',
    targetFolderId: '88888888-8888-4888-8888-888888888888',
  },
  updateDocumentSchema: { title: 'Updated quality inspection procedure' },
  favouriteSchema: { favourite: true },
  createDocumentVersionSchema: { revisionReason: 'Revise inspection steps', majorIncrement: false },
  initiateUploadSchema: {
    documentId: '99999999-9999-4999-8999-999999999999',
    versionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    filename: 'inspection.pdf',
    mimeType: 'application/pdf',
    declaredSizeBytes: 24576,
  },
  createDocumentAccessGrantSchema: {
    granteeMembershipId: membershipId,
    canReadMetadata: true,
    canPreview: true,
    canDownload: false,
    reason,
  },
  createMembershipClearanceSchema: {
    membershipId,
    classificationCode: 'internal',
    scopeType: 'company',
    companyId,
    reason,
  },
  updateNotificationPreferencesSchema: {
    inAppEnabled: true,
    emailEnabled: true,
    pushEnabled: false,
  },
  registerPushSubscriptionSchema: {
    endpoint: 'https://fcm.googleapis.com/fcm/send/example-subscription-id',
    keys: {
      p256dh: 'BOr7rExamplePublicKeyValueForOpenApiSchema1234567890',
      auth: 'ExampleAuthSecret123',
    },
    userAgent: 'Example Browser',
  },
  unregisterPushSubscriptionSchema: {
    endpoint: 'https://fcm.googleapis.com/fcm/send/example-subscription-id',
  },
};
