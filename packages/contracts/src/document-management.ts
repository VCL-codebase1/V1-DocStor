import { z } from 'zod';

// =============================================================================
// Constants & Enums
// =============================================================================

export const DOCUMENT_OWNERSHIP_SCOPES = ['tenant', 'company'] as const;
export type DocumentOwnershipScope = (typeof DOCUMENT_OWNERSHIP_SCOPES)[number];

export const DOCUMENT_TYPES = ['controlled', 'general'] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const DOCUMENT_CONTAINER_STATUSES = ['active', 'archived'] as const;
export type DocumentContainerStatus = (typeof DOCUMENT_CONTAINER_STATUSES)[number];

export const DOCUMENT_LIFECYCLE_STATUSES = [
  'draft',
  'submitted',
  'under_review',
  'revision_required',
  'pending_approval',
  'rejected',
  'approved',
  'effective',
  'superseded',
  'withdrawn',
  'expired',
  'archived',
  'pending_disposal',
  'disposed',
] as const;
export type DocumentLifecycleStatus = (typeof DOCUMENT_LIFECYCLE_STATUSES)[number];

export const FILE_PROCESSING_STATUSES = [
  'pending',
  'uploaded',
  'validating',
  'scanning',
  'available',
  'quarantined',
  'failed',
] as const;
export type FileProcessingStatus = (typeof FILE_PROCESSING_STATUSES)[number];

export const FILE_SCAN_STATUSES = [
  'pending',
  'clean',
  'infected',
  'scanner_unavailable',
  'error',
  'synthetic_fixture_verified',
] as const;
export type FileScanStatus = (typeof FILE_SCAN_STATUSES)[number];

export const UPLOAD_SESSION_STATUSES = [
  'initiated',
  'uploaded',
  'processing',
  'completed',
  'cancelled',
  'expired',
  'failed',
] as const;
export type UploadSessionStatus = (typeof UPLOAD_SESSION_STATUSES)[number];

export const CLASSIFICATION_CODES = [
  'public',
  'internal',
  'restricted',
  'confidential',
  'highly_restricted',
] as const;
export type ClassificationCode = (typeof CLASSIFICATION_CODES)[number];

export const CLASSIFICATION_RANK_MAP: Record<ClassificationCode, number> = {
  public: 1,
  internal: 2,
  restricted: 3,
  confidential: 4,
  highly_restricted: 5,
};

export const NUMBERING_SEQUENCE_SCOPES = ['tenant', 'company', 'company_category'] as const;
export type NumberingSequenceScope = (typeof NUMBERING_SEQUENCE_SCOPES)[number];

export const CLEARANCE_SCOPE_TYPES = ['tenant', 'company', 'department'] as const;
export type ClearanceScopeType = (typeof CLEARANCE_SCOPE_TYPES)[number];

export const ALLOWED_DOCUMENT_EXTENSIONS = [
  'pdf',
  'docx',
  'xlsx',
  'pptx',
  'csv',
  'txt',
  'jpg',
  'jpeg',
  'png',
] as const;
export type AllowedDocumentExtension = (typeof ALLOWED_DOCUMENT_EXTENSIONS)[number];

export const ALLOWED_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/csv',
  'text/plain',
  'image/jpeg',
  'image/png',
] as const;

export const MAX_DOCUMENT_FILE_BYTES = 104_857_600; // 100 MB product target
export const DEFAULT_DEV_MAX_DOCUMENT_FILE_BYTES = 52_428_800; // 50 MB effective limit on Supabase Free dev tier

export const docPaginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(160).optional(),
});

export const docReasonSchema = z
  .object({
    reason: z.string().trim().min(3, 'Provide a clear reason (at least 3 characters).').max(500),
  })
  .strict();

export const normalisedCategoryCodeSchema = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .refine(
    (v) => /^[A-Z0-9][A-Z0-9_-]{1,15}$/.test(v),
    'Category code must be 2–16 uppercase alphanumeric characters.',
  );

// =============================================================================
// Document Libraries & Folders
// =============================================================================

export const libraryListQuerySchema = docPaginationSchema.extend({
  ownershipScope: z.enum(DOCUMENT_OWNERSHIP_SCOPES).optional(),
  companyId: z.string().uuid().optional(),
  status: z.enum(DOCUMENT_CONTAINER_STATUSES).optional(),
});
export type LibraryListQuery = z.infer<typeof libraryListQuerySchema>;

export const createLibrarySchema = z
  .object({
    ownershipScope: z.enum(DOCUMENT_OWNERSHIP_SCOPES),
    companyId: z.string().uuid().nullable().optional(),
    name: z.string().trim().min(2).max(140),
    description: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine(
    (v) =>
      (v.ownershipScope === 'tenant' && !v.companyId) ||
      (v.ownershipScope === 'company' && Boolean(v.companyId)),
    { message: 'Company-owned libraries require companyId; tenant-owned must omit it.' },
  );
export type CreateLibraryInput = z.infer<typeof createLibrarySchema>;

export const updateLibrarySchema = z
  .object({
    name: z.string().trim().min(2).max(140).optional(),
    description: z.string().trim().max(500).nullable().optional(),
  })
  .strict();
export type UpdateLibraryInput = z.infer<typeof updateLibrarySchema>;

export interface DocumentLibraryItem {
  id: string;
  tenantId: string;
  ownershipScope: DocumentOwnershipScope;
  companyId: string | null;
  companyName: string | null;
  name: string;
  description: string | null;
  status: DocumentContainerStatus;
  folderCount: number;
  documentCount: number;
  createdAt: string;
  updatedAt: string;
}

const queryFlag = z.union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')]);
export const folderListQuerySchema = z.object({
  parentFolderId: z.string().uuid().nullable().optional(),
  search: z.string().trim().max(120).optional(),
  includeArchived: queryFlag.default(false),
});
export type FolderListQuery = z.infer<typeof folderListQuerySchema>;

export const createFolderSchema = z
  .object({
    parentFolderId: z.string().uuid().nullable().optional(),
    name: z.string().trim().min(1).max(140),
    description: z.string().trim().max(500).optional(),
  })
  .strict();
export type CreateFolderInput = z.infer<typeof createFolderSchema>;

export const updateFolderSchema = z
  .object({
    name: z.string().trim().min(1).max(140).optional(),
    description: z.string().trim().max(500).nullable().optional(),
  })
  .strict();
export type UpdateFolderInput = z.infer<typeof updateFolderSchema>;

export const moveFolderSchema = z
  .object({
    targetParentFolderId: z.string().uuid().nullable(),
  })
  .strict();
export type MoveFolderInput = z.infer<typeof moveFolderSchema>;

export interface FolderItem {
  id: string;
  tenantId: string;
  libraryId: string;
  parentFolderId: string | null;
  name: string;
  description: string | null;
  status: DocumentContainerStatus;
  childFolderCount: number;
  documentCount: number;
  createdAt: string;
  updatedAt: string;
}

// =============================================================================
// Document Categories, Classifications & Numbering
// =============================================================================

export const createDocumentCategorySchema = z
  .object({
    code: normalisedCategoryCodeSchema,
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(400).optional(),
    defaultDocumentType: z.enum(DOCUMENT_TYPES).default('controlled'),
  })
  .strict();
export type CreateDocumentCategoryInput = z.infer<typeof createDocumentCategorySchema>;

export const updateDocumentCategorySchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(400).nullable().optional(),
    defaultDocumentType: z.enum(DOCUMENT_TYPES).optional(),
  })
  .strict();
export type UpdateDocumentCategoryInput = z.infer<typeof updateDocumentCategorySchema>;

export interface DocumentCategoryItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  defaultDocumentType: DocumentType;
  isSystemTemplate: boolean;
  status: DocumentContainerStatus;
  documentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentClassificationItem {
  id: string;
  code: ClassificationCode;
  label: string;
  securityRank: number;
  description: string;
  defaultAllowed: boolean;
}

export const updateDocumentNumberingSchema = z
  .object({
    patternTemplate: z
      .string()
      .trim()
      .min(3)
      .max(120)
      .refine(
        (v) => v.includes('{SEQUENCE}'),
        'Pattern template must include the {SEQUENCE} placeholder.',
      )
      .optional(),
    tenantPrefix: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .refine((v) => /^[A-Z0-9]{2,12}$/.test(v), 'Prefix must be 2–12 uppercase letters/digits.')
      .optional(),
    includeDepartmentComponent: z.boolean().optional(),
    sequenceLength: z.coerce.number().int().min(3).max(8).optional(),
    sequenceScope: z.enum(NUMBERING_SEQUENCE_SCOPES).optional(),
    allowManualLegacyReference: z.boolean().optional(),
  })
  .strict();
export type UpdateDocumentNumberingInput = z.infer<typeof updateDocumentNumberingSchema>;

export interface DocumentNumberingConfigItem {
  id: string;
  tenantId: string;
  patternTemplate: string;
  tenantPrefix: string;
  includeDepartmentComponent: boolean;
  sequenceLength: number;
  sequenceScope: NumberingSequenceScope;
  allowManualLegacyReference: boolean;
  exampleReference: string;
  updatedAt: string;
}

// =============================================================================
// Documents & Versions
// =============================================================================

export const documentListQuerySchema = docPaginationSchema.extend({
  reference: z.string().trim().max(120).optional(),
  departmentId: z.string().uuid().optional(),
  ownerMembershipId: z.string().uuid().optional(),
  companyName: z.string().trim().max(120).optional(),
  departmentName: z.string().trim().max(120).optional(),
  ownerName: z.string().trim().max(120).optional(),
  documentType: z.enum(DOCUMENT_TYPES).optional(),
  createdFrom: z.string().date().optional(),
  createdTo: z.string().date().optional(),
  modifiedFrom: z.string().date().optional(),
  modifiedTo: z.string().date().optional(),
  personal: z.enum(['favourites', 'recent', 'owned']).optional(),
  sort: z.enum(['title', 'reference', 'registered', 'modified', 'relevance']).optional(),
  report: queryFlag.optional(),
  libraryId: z.string().uuid().optional(),
  folderId: z.string().uuid().optional(),
  rootOnly: queryFlag.optional(),
  companyId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  classificationId: z.string().uuid().optional(),
  lifecycleStatus: z.enum(DOCUMENT_LIFECYCLE_STATUSES).optional(),
  processingStatus: z.enum(FILE_PROCESSING_STATUSES).optional(),
  includeArchived: queryFlag.default(false),
});
export type DocumentListQuery = z.infer<typeof documentListQuerySchema>;

export const registerDocumentSchema = z
  .object({
    ownershipScope: z.enum(DOCUMENT_OWNERSHIP_SCOPES),
    companyId: z.string().uuid().nullable().optional(),
    departmentId: z.string().uuid().nullable().optional(),
    branchId: z.string().uuid().nullable().optional(),
    libraryId: z.string().uuid(),
    folderId: z.string().uuid().nullable().optional(),
    categoryId: z.string().uuid(),
    classificationId: z.string().uuid(),
    ownerMembershipId: z.string().uuid(),
    title: z.string().trim().min(2).max(200),
    description: z.string().trim().max(2000).optional(),
    documentType: z.enum(DOCUMENT_TYPES).default('controlled'),
    keywords: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
    legacyReference: z.string().trim().min(2).max(80).optional(),
    reviewDate: z.string().datetime().nullable().optional(),
    expiryDate: z.string().datetime().nullable().optional(),
    revisionReason: z.string().trim().min(2).max(500).default('Initial document registration'),
  })
  .strict()
  .refine(
    (v) =>
      (v.ownershipScope === 'tenant' && !v.companyId && !v.branchId) ||
      (v.ownershipScope === 'company' && Boolean(v.companyId)),
    { message: 'Company-owned documents require companyId; tenant-owned must omit it.' },
  );
export type RegisterDocumentInput = z.infer<typeof registerDocumentSchema>;

const locationId = z.string().uuid().toLowerCase();
export const moveDocumentsSchema = z
  .object({
    documents: z
      .array(
        z
          .object({
            documentId: locationId,
            libraryId: locationId,
            folderId: locationId.nullable(),
          })
          .strict(),
      )
      .min(1)
      .max(100)
      .refine(
        (items) => new Set(items.map((item) => item.documentId)).size === items.length,
        'Select each document only once.',
      ),
    targetLibraryId: locationId,
    targetFolderId: locationId.nullable(),
  })
  .strict();
export type MoveDocumentsInput = z.infer<typeof moveDocumentsSchema>;

export const updateDocumentSchema = z
  .object({
    title: z.string().trim().min(2).max(200).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    documentType: z.enum(DOCUMENT_TYPES).optional(),
    folderId: z.string().uuid().nullable().optional(),
    categoryId: z.string().uuid().optional(),
    classificationId: z.string().uuid().optional(),
    classificationReason: z.string().trim().min(3).max(500).optional(),
    ownerMembershipId: z.string().uuid().optional(),
    departmentId: z.string().uuid().nullable().optional(),
    branchId: z.string().uuid().nullable().optional(),
    keywords: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
    reviewDate: z.string().datetime().nullable().optional(),
    expiryDate: z.string().datetime().nullable().optional(),
  })
  .strict();
export type UpdateDocumentInput = z.infer<typeof updateDocumentSchema>;

export const createDocumentVersionSchema = z
  .object({
    majorIncrement: z.boolean().default(false),
    revisionReason: z.string().trim().min(3).max(500),
  })
  .strict();
export type CreateDocumentVersionInput = z.infer<typeof createDocumentVersionSchema>;

export interface DocumentFileSummary {
  id: string;
  versionId: string;
  originalFilename: string;
  fileExtension: string;
  declaredMimeType: string;
  detectedMimeType: string | null;
  declaredSizeBytes: string;
  actualSizeBytes: string | null;
  sha256Checksum: string | null;
  processingStatus: FileProcessingStatus;
  scanStatus: FileScanStatus;
  scanEngine: string | null;
  scanMessage: string | null;
  isPromoted: boolean;
  uploadedAt: string | null;
  processedAt: string | null;
  createdAt: string;
}

export interface DocumentVersionItem {
  id: string;
  documentId: string;
  majorVersion: number;
  minorVersion: number;
  versionLabel: string;
  revisionReason: string;
  status: DocumentLifecycleStatus;
  createdByDisplayName: string;
  createdAt: string;
  files: DocumentFileSummary[];
}

export interface DocumentSummaryItem {
  canMove?: boolean;
  canShare?: boolean;
  canArchive?: boolean;
  canDownload?: boolean;
  favourite?: boolean;
  id: string;
  reference: string;
  title: string;
  description: string | null;
  ownershipScope: DocumentOwnershipScope;
  documentType: DocumentType;
  lifecycleStatus: DocumentLifecycleStatus;
  companyId: string | null;
  companyName: string | null;
  departmentId: string | null;
  departmentName: string | null;
  branchId: string | null;
  branchName: string | null;
  libraryId: string;
  libraryName: string;
  folderId: string | null;
  folderName: string | null;
  categoryId: string;
  categoryCode: string;
  categoryName: string;
  classificationId: string;
  classificationCode: ClassificationCode;
  classificationLabel: string;
  classificationRank: number;
  ownerMembershipId: string;
  ownerDisplayName: string;
  latestVersionId: string | null;
  latestVersionLabel: string | null;
  latestFileId: string | null;
  latestFileExtension: string | null;
  latestFileProcessingStatus: FileProcessingStatus | null;
  latestFileScanStatus: FileScanStatus | null;
  keywords: string[];
  reviewDate: string | null;
  expiryDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentCapabilities {
  canUpdate: boolean;
  canUpload: boolean;
  canPreview: boolean;
  canDownload: boolean;
  canCreateVersion: boolean;
  canManageAccess: boolean;
  canManageClassification: boolean;
  canArchive: boolean;
  canViewAudit: boolean;
}

export interface DocumentDetailItem extends DocumentSummaryItem {
  isLegacyReference: boolean;
  createdByDisplayName: string;
  versions: DocumentVersionItem[];
  capabilities: DocumentCapabilities;
}

// =============================================================================
// Uploads, Preview & Download
// =============================================================================

export const initiateUploadSchema = z
  .object({
    documentId: z.string().uuid(),
    versionId: z.string().uuid(),
    filename: z.string().trim().min(1).max(255),
    mimeType: z.string().trim().min(3).max(160),
    declaredSizeBytes: z.coerce.number().int().min(1).max(MAX_DOCUMENT_FILE_BYTES),
  })
  .strict();
export type InitiateUploadInput = z.infer<typeof initiateUploadSchema>;

export interface InitiateUploadResponse {
  uploadSessionId: string;
  fileId: string;
  documentId: string;
  versionId: string;
  bucket: string;
  signedUploadUrl: string;
  uploadToken: string | null;
  objectPath: string;
  expiresAt: string;
  maxBytes: number;
  processingStatus: FileProcessingStatus;
}

export interface UploadSessionStatusResponse {
  uploadSessionId: string;
  fileId: string;
  documentId: string;
  versionId: string;
  sessionStatus: UploadSessionStatus;
  processingStatus: FileProcessingStatus;
  scanStatus: FileScanStatus;
  scanEngine: string | null;
  scanMessage: string | null;
  declaredSizeBytes: string;
  actualSizeBytes: string | null;
  sha256Checksum: string | null;
  expiresAt: string;
  completedAt: string | null;
  failureReason: string | null;
}

export interface FileDownloadCapabilityResponse {
  fileId: string;
  documentId: string;
  filename: string;
  contentType: string;
  sizeBytes: string;
  deliveryMode: 'signed_url' | 'stream_required';
  downloadUrl: string | null;
  expiresInSeconds: number | null;
  revocationNotice: string;
}

// =============================================================================
// Explicit Document Access Grants & Confidentiality Clearances
// =============================================================================

export const createDocumentAccessGrantSchema = z
  .object({
    granteeMembershipId: z.string().uuid(),
    canReadMetadata: z.boolean().default(true),
    canPreview: z.boolean().default(false),
    canDownload: z.boolean().default(false),
    reason: z.string().trim().min(3).max(400).optional(),
    expiresAt: z.string().datetime().nullable().optional(),
  })
  .strict()
  .refine((v) => v.canReadMetadata || v.canPreview || v.canDownload, {
    message: 'Grant at least one access action (read metadata, preview or download).',
  });
export type CreateDocumentAccessGrantInput = z.infer<typeof createDocumentAccessGrantSchema>;

const selectedDocumentIds = z
  .array(z.string().uuid().toLowerCase())
  .min(1)
  .max(100)
  .refine((ids) => new Set(ids).size === ids.length, 'Select each document only once.');
export const archiveDocumentsSchema = docReasonSchema.extend({ documentIds: selectedDocumentIds });
export const shareDocumentsSchema = z
  .object({ documentIds: selectedDocumentIds, grant: createDocumentAccessGrantSchema })
  .strict();
export type ArchiveDocumentsInput = z.infer<typeof archiveDocumentsSchema>;
export type ShareDocumentsInput = z.infer<typeof shareDocumentsSchema>;

export interface DocumentAccessGrantItem {
  id: string;
  documentId: string;
  granteeMembershipId: string;
  granteeDisplayName: string;
  granteeEmail: string | null;
  canReadMetadata: boolean;
  canPreview: boolean;
  canDownload: boolean;
  reason: string | null;
  status: 'active' | 'revoked' | 'expired';
  grantedByDisplayName: string;
  grantedAt: string;
  expiresAt: string | null;
  revokedByDisplayName: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
}

export const createMembershipClearanceSchema = z
  .object({
    membershipId: z.string().uuid(),
    classificationCode: z.enum(CLASSIFICATION_CODES),
    scopeType: z.enum(CLEARANCE_SCOPE_TYPES),
    companyId: z.string().uuid().nullable().optional(),
    departmentId: z.string().uuid().nullable().optional(),
    reason: z.string().trim().min(3).max(500),
    expiresAt: z.string().datetime().nullable().optional(),
  })
  .strict()
  .refine(
    (v) =>
      (v.scopeType === 'tenant' && !v.companyId && !v.departmentId) ||
      (v.scopeType === 'company' && Boolean(v.companyId) && !v.departmentId) ||
      (v.scopeType === 'department' && v.companyId !== undefined && Boolean(v.departmentId)),
    { message: 'Clearance scope identifiers must match scopeType.' },
  );
export type CreateMembershipClearanceInput = z.infer<typeof createMembershipClearanceSchema>;

export interface MembershipClearanceItem {
  id: string;
  membershipId: string;
  memberDisplayName: string;
  memberEmail: string | null;
  classificationCode: ClassificationCode;
  classificationLabel: string;
  securityRank: number;
  scopeType: ClearanceScopeType;
  companyId: string | null;
  companyName: string | null;
  departmentId: string | null;
  departmentName: string | null;
  status: 'active' | 'revoked' | 'expired';
  reason: string | null;
  grantedByDisplayName: string;
  grantedAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
}

/**
 * Minimal active member projection used by document owner / access grant / clearance pickers
 * so non-admin roles with document permissions do not require membership:read access.
 */
export interface DocumentMemberOption {
  id: string;
  displayName: string;
  jobTitle: string | null;
  status: 'active';
}
