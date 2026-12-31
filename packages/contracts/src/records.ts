import { z } from 'zod';

export const RETENTION_TRIGGERS = ['created', 'effective', 'expired', 'archived'] as const;
export type RetentionTrigger = (typeof RETENTION_TRIGGERS)[number];

export const DISPOSITION_ACTIONS = ['review_before_disposal', 'permanent_archive'] as const;
export type DispositionAction = (typeof DISPOSITION_ACTIONS)[number];

export const LEGAL_HOLD_SCOPES = ['tenant', 'company', 'document'] as const;
export type LegalHoldScope = (typeof LEGAL_HOLD_SCOPES)[number];

export const RECORDS_TABS = [
  'all',
  'archived',
  'eligible_for_disposal',
  'pending_disposal',
  'on_hold',
  'disposed',
] as const;
export type RecordsTab = (typeof RECORDS_TABS)[number];

export const recordsListQuerySchema = z.object({
  tab: z.enum(RECORDS_TABS).default('all'),
  companyId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type RecordsListQuery = z.infer<typeof recordsListQuerySchema>;

export const createRetentionPolicySchema = z
  .object({
    name: z.string().trim().min(2).max(160),
    description: z.string().trim().max(1000).nullable().optional(),
    companyId: z.string().uuid().nullable().optional(),
    categoryId: z.string().uuid().nullable().optional(),
    retentionYears: z.number().int().min(0).max(100).default(7),
    retentionMonths: z.number().int().min(0).max(11).default(0),
    triggerEvent: z.enum(RETENTION_TRIGGERS).default('archived'),
    dispositionAction: z.enum(DISPOSITION_ACTIONS).default('review_before_disposal'),
  })
  .strict()
  .refine(
    (v) =>
      v.dispositionAction === 'permanent_archive' || v.retentionYears > 0 || v.retentionMonths > 0,
    { message: 'Set a retention duration of at least 1 month or choose permanent archive.' },
  );
export type CreateRetentionPolicyInput = z.infer<typeof createRetentionPolicySchema>;

export const updateRetentionPolicySchema = z
  .object({
    name: z.string().trim().min(2).max(160).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    retentionYears: z.number().int().min(0).max(100).optional(),
    retentionMonths: z.number().int().min(0).max(11).optional(),
    triggerEvent: z.enum(RETENTION_TRIGGERS).optional(),
    dispositionAction: z.enum(DISPOSITION_ACTIONS).optional(),
  })
  .strict();
export type UpdateRetentionPolicyInput = z.infer<typeof updateRetentionPolicySchema>;

export const createLegalHoldSchema = z
  .object({
    title: z.string().trim().min(3).max(200),
    referenceCode: z
      .string()
      .trim()
      .min(2)
      .max(60)
      .regex(/^[A-Za-z0-9\-_/]+$/, 'Use letters, numbers, hyphens, underscores, or slashes.'),
    reason: z.string().trim().min(6).max(2000),
    scopeType: z.enum(LEGAL_HOLD_SCOPES),
    companyId: z.string().uuid().nullable().optional(),
    documentId: z.string().uuid().nullable().optional(),
  })
  .strict()
  .refine(
    (v) =>
      (v.scopeType === 'tenant' && !v.companyId && !v.documentId) ||
      (v.scopeType === 'company' && Boolean(v.companyId) && !v.documentId) ||
      (v.scopeType === 'document' && Boolean(v.documentId)),
    { message: 'Provide a matching target for the selected legal hold scope.' },
  );
export type CreateLegalHoldInput = z.infer<typeof createLegalHoldSchema>;

export const releaseLegalHoldSchema = z
  .object({
    releaseReason: z.string().trim().min(6).max(2000),
  })
  .strict();
export type ReleaseLegalHoldInput = z.infer<typeof releaseLegalHoldSchema>;

export const disposalActionSchema = z
  .object({
    reason: z.string().trim().min(6).max(1000),
  })
  .strict();
export type DisposalActionInput = z.infer<typeof disposalActionSchema>;

export interface RetentionPolicyItem {
  id: string;
  name: string;
  description: string | null;
  companyId: string | null;
  companyName: string | null;
  categoryId: string | null;
  categoryCode: string | null;
  categoryName: string | null;
  retentionYears: number;
  retentionMonths: number;
  triggerEvent: RetentionTrigger;
  dispositionAction: DispositionAction;
  status: 'active' | 'archived';
  createdAt: string;
  updatedAt: string;
}

export interface LegalHoldItem {
  id: string;
  title: string;
  referenceCode: string;
  reason: string;
  scopeType: LegalHoldScope;
  companyId: string | null;
  companyName: string | null;
  documentId: string | null;
  documentReference: string | null;
  documentTitle: string | null;
  status: 'active' | 'released';
  placedByDisplayName: string;
  placedAt: string;
  releasedByDisplayName: string | null;
  releasedAt: string | null;
  releaseReason: string | null;
}

export interface DisposalCertificateFileSnapshot {
  fileId: string;
  originalFilename: string;
  sha256Checksum: string | null;
  sizeBytes: number;
}

export interface DisposalCertificateItem {
  id: string;
  certificateNumber: string;
  documentId: string;
  documentReference: string;
  documentTitle: string;
  companyId: string | null;
  companyName: string | null;
  policyName: string | null;
  disposedByDisplayName: string;
  disposalReason: string;
  filesDeletedCount: number;
  bytesFreed: number;
  fileChecksums: DisposalCertificateFileSnapshot[];
  disposedAt: string;
}

export interface RecordsDocumentItem {
  documentId: string;
  reference: string;
  title: string;
  lifecycleStatus: string;
  ownershipScope: 'tenant' | 'company';
  companyId: string | null;
  companyName: string | null;
  categoryCode: string;
  categoryName: string;
  classificationCode: string;
  classificationLabel: string;
  ownerDisplayName: string;
  policyId: string | null;
  policyName: string | null;
  retentionLabel: string;
  dispositionAction: DispositionAction | null;
  retentionEligibleDate: string | null;
  daysUntilEligible: number | null;
  isEligibleForDisposal: boolean;
  activeHoldCount: number;
  activeHoldLabels: string[];
  totalFileBytes: number;
  fileCount: number;
  canQueueDisposal: boolean;
  canCancelDisposal: boolean;
  canExecuteDisposal: boolean;
  canApplyHold: boolean;
}

export interface RecordsSummary {
  archivedCount: number;
  eligibleForDisposalCount: number;
  pendingDisposalCount: number;
  onHoldCount: number;
  disposedCount: number;
  activePoliciesCount: number;
  activeHoldsCount: number;
}

export interface RecordsOverviewResponse {
  timezone: string;
  todayLocalDate: string;
  summary: RecordsSummary;
  items: RecordsDocumentItem[];
  total: number;
  page: number;
  pageSize: number;
}
