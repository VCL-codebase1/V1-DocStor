import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import type {
  DocumentAccessGrantItem,
  DocumentCategoryItem,
  DocumentClassificationItem,
  DocumentFileSummary,
  DocumentLibraryItem,
  DocumentNumberingConfigItem,
  DocumentSummaryItem,
  FileProcessingStatus,
  FileScanStatus,
  FolderItem,
  MembershipClearanceItem,
} from '@v1-docstor/contracts';
import type {
  DbDocumentAccessGrantRow,
  DbDocumentCategoryRow,
  DbDocumentClassificationRow,
  DbDocumentFileRow,
  DbDocumentNumberingConfigRow,
  DbDocumentRow,
  DbFolderRow,
  DbLibraryRow,
  DbMembershipClearanceRow,
} from '@v1-docstor/database';

export function translateDocumentDbError(error: unknown, fallback: string): never {
  const err = error as {
    code?: string;
    message?: string;
    cause?: { code?: string; message?: string };
  };
  const code = err?.code ?? err?.cause?.code;
  const combined = `${err?.message ?? ''} ${err?.cause?.message ?? ''}`;

  if (combined.includes('STORAGE_QUOTA_EXCEEDED')) {
    throw new PayloadTooLargeException({
      code: 'STORAGE_QUOTA_EXCEEDED',
      message:
        'This upload exceeds the tenant storage quota allocation (including active reservations).',
    });
  }
  if (combined.includes('folder hierarchy cycle detected')) {
    throw new ConflictException({
      code: 'HIERARCHY_CYCLE_DETECTED',
      message: 'That move would create a circular folder hierarchy.',
    });
  }
  if (code === '23505') {
    throw new ConflictException({
      code: 'DUPLICATE_RECORD',
      message: 'A record with that unique code, reference or version number already exists.',
    });
  }
  if (code === '23503') {
    throw new BadRequestException({
      code: 'INVALID_REFERENCE',
      message:
        'Referenced library, folder, company, department, category or membership is invalid for this tenant.',
    });
  }
  if (code === '42501') {
    throw new ForbiddenException({
      code: 'INSUFFICIENT_PERMISSION',
      message: 'You are not authorised to perform this document operation.',
    });
  }
  if (code === 'P0002') {
    throw new NotFoundException({ code: 'NOT_FOUND', message: fallback });
  }
  if (code === '22023' || code === '23514') {
    throw new BadRequestException({ code: 'VALIDATION_FAILED', message: fallback });
  }
  throw error;
}

export function mapLibraryRow(r: DbLibraryRow): DocumentLibraryItem {
  return {
    id: r.id,
    tenantId: r.tenant_id,
    ownershipScope: r.ownership_scope,
    companyId: r.company_id,
    companyName: r.company_name,
    name: r.name,
    description: r.description,
    status: r.status,
    folderCount: Number(r.folder_count),
    documentCount: Number(r.document_count),
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

export function mapFolderRow(r: DbFolderRow): FolderItem {
  return {
    id: r.id,
    tenantId: r.tenant_id,
    libraryId: r.library_id,
    parentFolderId: r.parent_folder_id,
    name: r.name,
    description: r.description,
    status: r.status,
    childFolderCount: Number(r.child_folder_count),
    documentCount: Number(r.document_count),
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

export function mapCategoryRow(r: DbDocumentCategoryRow): DocumentCategoryItem {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    description: r.description,
    defaultDocumentType: r.default_document_type,
    isSystemTemplate: r.is_system_template,
    status: r.status,
    documentCount: Number(r.document_count),
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

export function mapClassificationRow(r: DbDocumentClassificationRow): DocumentClassificationItem {
  return {
    id: r.id,
    code: r.code,
    label: r.label,
    securityRank: Number(r.security_rank),
    description: r.description,
    defaultAllowed: Boolean(r.default_allowed),
  };
}

export function mapNumberingRow(r: DbDocumentNumberingConfigRow): DocumentNumberingConfigItem {
  const seq = String(1).padStart(Number(r.sequence_length), '0');
  const example = r.pattern_template
    .replace('{PREFIX}', r.tenant_prefix)
    .replace('{COMPANY}', 'CO')
    .replace('{DEPARTMENT}', r.include_department_component ? 'DEPT' : '')
    .replace('{CATEGORY}', 'SOP')
    .replace('{SEQUENCE}', seq)
    .replace(/--+/g, '-')
    .replace(/^-|-$/g, '');
  return {
    id: r.id,
    tenantId: r.tenant_id,
    patternTemplate: r.pattern_template,
    tenantPrefix: r.tenant_prefix,
    includeDepartmentComponent: Boolean(r.include_department_component),
    sequenceLength: Number(r.sequence_length),
    sequenceScope: r.sequence_scope,
    allowManualLegacyReference: Boolean(r.allow_manual_legacy_reference),
    exampleReference: example,
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

export function mapDocumentFileRow(r: DbDocumentFileRow): DocumentFileSummary {
  return {
    id: r.id,
    versionId: r.version_id,
    originalFilename: r.original_filename,
    fileExtension: r.file_extension,
    declaredMimeType: r.declared_mime_type,
    detectedMimeType: r.detected_mime_type,
    declaredSizeBytes: String(r.declared_size_bytes),
    actualSizeBytes: r.actual_size_bytes !== null ? String(r.actual_size_bytes) : null,
    sha256Checksum: r.sha256_checksum,
    processingStatus: r.processing_status as FileProcessingStatus,
    scanStatus: r.scan_status as FileScanStatus,
    scanEngine: r.scan_engine,
    scanMessage: r.scan_message,
    isPromoted: Boolean(r.is_promoted),
    uploadedAt: r.uploaded_at ? new Date(r.uploaded_at).toISOString() : null,
    processedAt: r.processed_at ? new Date(r.processed_at).toISOString() : null,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

export function mapDocumentRow(r: DbDocumentRow): DocumentSummaryItem {
  const versionLabel =
    r.latest_major_version !== null && r.latest_minor_version !== null
      ? `v${r.latest_major_version}.${r.latest_minor_version}`
      : null;
  return {
    favourite: r.favourite,
    id: r.id,
    reference: r.reference,
    title: r.title,
    description: r.description,
    ownershipScope: r.ownership_scope,
    documentType: r.document_type,
    lifecycleStatus: r.lifecycle_status as DocumentSummaryItem['lifecycleStatus'],
    companyId: r.company_id,
    companyName: r.company_name,
    departmentId: r.department_id,
    departmentName: r.department_name,
    branchId: r.branch_id,
    branchName: r.branch_name,
    libraryId: r.library_id,
    libraryName: r.library_name,
    folderId: r.folder_id,
    folderName: r.folder_name,
    categoryId: r.category_id,
    categoryCode: r.category_code,
    categoryName: r.category_name,
    classificationId: r.classification_id,
    classificationCode: r.classification_code,
    classificationLabel: r.classification_label,
    classificationRank: Number(r.classification_rank),
    ownerMembershipId: r.owner_membership_id,
    ownerDisplayName: r.owner_display_name,
    latestVersionId: r.latest_version_id,
    latestVersionLabel: versionLabel,
    latestFileId: r.latest_file_id,
    latestFileExtension: r.latest_file_extension,
    latestFileProcessingStatus: r.latest_file_processing_status as FileProcessingStatus | null,
    latestFileScanStatus: r.latest_file_scan_status as FileScanStatus | null,
    keywords: r.keywords ?? [],
    reviewDate: r.review_date ? new Date(r.review_date).toISOString() : null,
    expiryDate: r.expiry_date ? new Date(r.expiry_date).toISOString() : null,
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

export function mapAccessGrantRow(r: DbDocumentAccessGrantRow): DocumentAccessGrantItem {
  const isExpired = r.expires_at ? new Date(r.expires_at).getTime() <= Date.now() : false;
  return {
    id: r.id,
    documentId: r.document_id,
    granteeMembershipId: r.grantee_membership_id,
    granteeDisplayName: r.grantee_display_name,
    granteeEmail: r.grantee_email,
    canReadMetadata: Boolean(r.can_read_metadata),
    canPreview: Boolean(r.can_preview),
    canDownload: Boolean(r.can_download),
    reason: r.reason,
    status: r.status === 'revoked' ? 'revoked' : isExpired ? 'expired' : 'active',
    grantedByDisplayName: r.granted_by_display_name,
    grantedAt: new Date(r.granted_at).toISOString(),
    expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
    revokedByDisplayName: r.revoked_by_display_name,
    revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : null,
    revocationReason: r.revocation_reason,
  };
}

export function mapClearanceRow(r: DbMembershipClearanceRow): MembershipClearanceItem {
  const isExpired = r.expires_at ? new Date(r.expires_at).getTime() <= Date.now() : false;
  return {
    id: r.id,
    membershipId: r.membership_id,
    memberDisplayName: r.member_display_name,
    memberEmail: r.member_email,
    classificationCode: r.classification_code,
    classificationLabel: r.classification_label,
    securityRank: Number(r.security_rank),
    scopeType: r.scope_type,
    companyId: r.company_id,
    companyName: r.company_name,
    departmentId: r.department_id,
    departmentName: r.department_name,
    status: r.status === 'revoked' ? 'revoked' : isExpired ? 'expired' : 'active',
    reason: r.reason,
    grantedByDisplayName: r.granted_by_display_name,
    grantedAt: new Date(r.granted_at).toISOString(),
    expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
    revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : null,
    revocationReason: r.revocation_reason,
  };
}
