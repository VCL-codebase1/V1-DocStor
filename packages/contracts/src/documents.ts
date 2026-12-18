import { z } from 'zod';

export const documentStatusSchema = z.enum(['draft', 'in_review', 'effective', 'archived']);
export type DocumentStatus = z.infer<typeof documentStatusSchema>;

export const documentClassificationSchema = z.enum([
  'public',
  'internal',
  'confidential',
  'restricted',
]);
export type DocumentClassification = z.infer<typeof documentClassificationSchema>;

export const documentRecordSchema = z.object({
  id: z.string().uuid(),
  reference: z.string(),
  title: z.string(),
  category: z.string(),
  company: z.string(),
  department: z.string(),
  revision: z.string(),
  classification: documentClassificationSchema,
  status: documentStatusSchema,
  lastUpdated: z.string().datetime(),
});
export type DocumentRecord = z.infer<typeof documentRecordSchema>;

export const documentActivitySchema = z.object({
  id: z.string().uuid(),
  documentReference: z.string(),
  documentTitle: z.string(),
  action: z.string(),
  actorLabel: z.string(),
  company: z.string(),
  occurredAt: z.string().datetime(),
});
export type DocumentActivity = z.infer<typeof documentActivitySchema>;

export const categoryBreakdownSchema = z.object({
  category: z.string(),
  count: z.number().int().nonnegative(),
  percentage: z.number().min(0).max(100),
});
export type CategoryBreakdown = z.infer<typeof categoryBreakdownSchema>;

export const dashboardSummarySchema = z.object({
  totalDocuments: z.number().int().nonnegative(),
  draftDocuments: z.number().int().nonnegative(),
  effectiveDocuments: z.number().int().nonnegative(),
  companiesCount: z.number().int().nonnegative(),
  storageUsedMb: z.number().nonnegative(),
  storageQuotaMb: z.number().positive(),
  recentActivity: z.array(documentActivitySchema),
  documentsByCategory: z.array(categoryBreakdownSchema),
});
export type DashboardSummary = z.infer<typeof dashboardSummarySchema>;
