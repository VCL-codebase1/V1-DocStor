import { z } from 'zod';

export const REVIEW_OUTCOMES = [
  'confirmed_current',
  'revision_initiated',
  'marked_for_retirement',
] as const;
export type ReviewOutcome = (typeof REVIEW_OUTCOMES)[number];

export const REVIEW_STATUS_BUCKETS = ['overdue', 'due_soon', 'scheduled', 'none'] as const;
export type ReviewStatusBucket = (typeof REVIEW_STATUS_BUCKETS)[number];

export const EXPIRY_STATUS_BUCKETS = ['expired', 'expiring_soon', 'valid', 'none'] as const;
export type ExpiryStatusBucket = (typeof EXPIRY_STATUS_BUCKETS)[number];

export const REVIEW_EXPIRY_TABS = [
  'all',
  'overdue_reviews',
  'upcoming_reviews',
  'expiring_soon',
  'expired',
  'assigned_to_me',
] as const;
export type ReviewExpiryTab = (typeof REVIEW_EXPIRY_TABS)[number];

export const REVIEW_LOG_ACTIONS = [
  'review_completed',
  'schedule_updated',
  'reviewer_assigned',
  'escalated',
  'expired_marked',
] as const;
export type ReviewLogAction = (typeof REVIEW_LOG_ACTIONS)[number];

export const reviewExpiryListQuerySchema = z.object({
  tab: z.enum(REVIEW_EXPIRY_TABS).default('all'),
  companyId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
  windowDays: z.coerce.number().int().min(1).max(180).default(30),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ReviewExpiryListQuery = z.infer<typeof reviewExpiryListQuerySchema>;

export const updateReviewScheduleSchema = z
  .object({
    reviewDate: z.string().datetime({ offset: true }).nullable().optional(),
    expiryDate: z.string().datetime({ offset: true }).nullable().optional(),
    reviewerMembershipId: z.string().uuid().nullable().optional(),
    escalationMembershipId: z.string().uuid().nullable().optional(),
    reviewCycleDays: z.number().int().min(1).max(3650).nullable().optional(),
    reminderDaysBefore: z.array(z.number().int().min(0).max(365)).max(10).optional(),
    escalationGraceDays: z.number().int().min(0).max(365).optional(),
    remindersEnabled: z.boolean().optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
  })
  .strict();
export type UpdateReviewScheduleInput = z.infer<typeof updateReviewScheduleSchema>;

export const completeReviewSchema = z
  .object({
    outcome: z.enum(REVIEW_OUTCOMES),
    notes: z.string().trim().min(4).max(1000),
    nextReviewDate: z.string().datetime({ offset: true }).nullable().optional(),
    useDefaultCycle: z.boolean().default(true),
  })
  .strict();
export type CompleteReviewInput = z.infer<typeof completeReviewSchema>;

export const escalateReviewSchema = z
  .object({
    targetMembershipId: z.string().uuid().nullable().optional(),
    reason: z.string().trim().min(4).max(1000),
  })
  .strict();
export type EscalateReviewInput = z.infer<typeof escalateReviewSchema>;

export interface ReviewExpirySummary {
  overdueReviews: number;
  upcomingReviews: number;
  expiringSoon: number;
  expiredDocuments: number;
  assignedToMe: number;
}

export interface ReviewExpiryListItem {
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
  ownerMembershipId: string;
  ownerDisplayName: string;
  reviewerMembershipId: string | null;
  reviewerDisplayName: string | null;
  escalationMembershipId: string | null;
  escalationDisplayName: string | null;
  reviewDate: string | null;
  expiryDate: string | null;
  reviewLocalDate: string | null;
  expiryLocalDate: string | null;
  reviewStatus: ReviewStatusBucket;
  expiryStatus: ExpiryStatusBucket;
  daysUntilReview: number | null;
  daysUntilExpiry: number | null;
  remindersEnabled: boolean;
  reminderDaysBefore: number[];
  escalationGraceDays: number;
  reviewCycleDays: number | null;
  lastReviewedAt: string | null;
  lastReviewOutcome: ReviewOutcome | null;
  lastEscalatedAt: string | null;
  approvalLocked: boolean;
  canManage: boolean;
  canCompleteReview: boolean;
  canEscalate: boolean;
}

export interface ReviewExpiryListResponse {
  timezone: string;
  todayLocalDate: string;
  windowDays: number;
  defaultReviewCycleDays: number;
  summary: ReviewExpirySummary;
  items: ReviewExpiryListItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface DocumentReviewLogItem {
  id: string;
  action: ReviewLogAction;
  outcome: ReviewOutcome | null;
  actorDisplayName: string | null;
  targetDisplayName: string | null;
  previousReviewDate: string | null;
  nextReviewDate: string | null;
  notes: string | null;
  createdAt: string;
}

export interface DocumentReviewDetail {
  timezone: string;
  todayLocalDate: string;
  defaultReviewCycleDays: number;
  documentId: string;
  reference: string;
  title: string;
  lifecycleStatus: string;
  approvalLocked: boolean;
  reviewDate: string | null;
  expiryDate: string | null;
  reviewLocalDate: string | null;
  expiryLocalDate: string | null;
  reviewStatus: ReviewStatusBucket;
  expiryStatus: ExpiryStatusBucket;
  daysUntilReview: number | null;
  daysUntilExpiry: number | null;
  reviewerMembershipId: string | null;
  reviewerDisplayName: string | null;
  escalationMembershipId: string | null;
  escalationDisplayName: string | null;
  reviewCycleDays: number | null;
  reminderDaysBefore: number[];
  escalationGraceDays: number;
  remindersEnabled: boolean;
  scheduleGeneration: number;
  lastReviewedAt: string | null;
  lastReviewedByDisplayName: string | null;
  lastReviewOutcome: ReviewOutcome | null;
  lastReviewNotes: string | null;
  lastEscalatedAt: string | null;
  canManage: boolean;
  canCompleteReview: boolean;
  canEscalate: boolean;
  logs: DocumentReviewLogItem[];
}
