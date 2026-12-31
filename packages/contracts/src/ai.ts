import { z } from 'zod';

export const AI_FEATURES = ['index', 'suggest_metadata', 'summary', 'diff', 'ask'] as const;
export type AiFeature = (typeof AI_FEATURES)[number];

export const AI_ARTIFACT_KINDS = ['summary', 'metadata_suggestion', 'revision_diff'] as const;
export type AiArtifactKind = (typeof AI_ARTIFACT_KINDS)[number];

export const AI_OUTCOMES = ['success', 'denied', 'failed', 'not_configured'] as const;
export type AiOutcome = (typeof AI_OUTCOMES)[number];

export const updateTenantAiSettingsSchema = z
  .object({
    aiEnabled: z.boolean().optional(),
    maxClassificationRank: z.number().int().min(1).max(5).optional(),
    autoIndexOnUpload: z.boolean().optional(),
    dailyRequestLimit: z.number().int().min(10).max(5000).optional(),
  })
  .strict();
export type UpdateTenantAiSettingsInput = z.infer<typeof updateTenantAiSettingsSchema>;

export const documentAiRequestSchema = z
  .object({
    versionId: z.string().uuid().optional(),
    forceRefresh: z.boolean().optional(),
  })
  .strict();
export type DocumentAiRequestInput = z.infer<typeof documentAiRequestSchema>;

export const documentDiffRequestSchema = z
  .object({
    baseVersionId: z.string().uuid(),
    targetVersionId: z.string().uuid(),
    forceRefresh: z.boolean().optional(),
  })
  .strict();
export type DocumentDiffRequestInput = z.infer<typeof documentDiffRequestSchema>;

export const askDocstorHistoryItemSchema = z
  .object({
    role: z.enum(['user', 'assistant']),
    content: z.string().trim().min(1).max(2000),
  })
  .strict();
export type AskDocstorHistoryItem = z.infer<typeof askDocstorHistoryItemSchema>;

export const askDocstorSchema = z
  .object({
    question: z.string().trim().min(2).max(600),
    companyId: z.string().uuid().nullable().optional(),
    maxSources: z.number().int().min(1).max(8).default(5),
    history: z.array(askDocstorHistoryItemSchema).max(10).optional(),
  })
  .strict();
export type AskDocstorInput = z.infer<typeof askDocstorSchema>;

export const reindexAiSchema = z
  .object({
    force: z.boolean().optional(),
  })
  .strict();
export type ReindexAiInput = z.infer<typeof reindexAiSchema>;

export interface AiReindexResponse {
  enqueuedCount: number;
  eligibleCount: number;
  alreadyIndexedCount: number;
}

export interface TenantAiSettingsItem {
  aiEnabled: boolean;
  maxClassificationRank: number;
  autoIndexOnUpload: boolean;
  dailyRequestLimit: number;
  providerConfigured: boolean;
  modelName: string;
  updatedAt: string | null;
}

export interface AiFeatureUsageItem {
  feature: AiFeature;
  requests: number;
  inputTokens: number;
  outputTokens: number;
}

export interface AiUsageSummary {
  providerConfigured: boolean;
  modelName: string;
  aiEnabled: boolean;
  dailyRequestLimit: number;
  requestsToday: number;
  requestsLast30Days: number;
  inputTokensLast30Days: number;
  outputTokensLast30Days: number;
  indexedDocumentsCount: number;
  eligibleDocumentsCount: number;
  byFeature: AiFeatureUsageItem[];
}

export interface AiMetadataSuggestion {
  description: string;
  keywords: string[];
  suggestedCategoryCode: string | null;
  suggestedCategoryId: string | null;
  detectedReviewDate: string | null;
  detectedExpiryDate: string | null;
  rationale: string;
  cached: boolean;
  modelName: string;
  generatedAt: string;
}

export interface AiDocumentSummary {
  overview: string;
  keyPoints: string[];
  importantDates: string[];
  obligations: string[];
  governanceNotes: string[];
  cached: boolean;
  modelName: string;
  generatedAt: string;
}

export interface AiRevisionDiff {
  summary: string;
  added: string[];
  removed: string[];
  amended: string[];
  impactLevel: 'low' | 'medium' | 'high';
  baseVersionLabel: string;
  targetVersionLabel: string;
  cached: boolean;
  modelName: string;
  generatedAt: string;
}

export interface AiAskCitation {
  documentId: string;
  reference: string;
  title: string;
  classificationLabel: string;
  excerpt: string;
}

export interface AiAskResponse {
  answer: string;
  grounded: boolean;
  citations: AiAskCitation[];
  modelName: string;
  answeredAt: string;
}
