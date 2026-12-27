import type {
  AiAskResponse,
  AiDocumentSummary,
  AiMetadataSuggestion,
  AiReindexResponse,
  AiRevisionDiff,
  AiUsageSummary,
  AskDocstorInput,
  DocumentAiRequestInput,
  DocumentDiffRequestInput,
  ReindexAiInput,
  TenantAiSettingsItem,
  UpdateTenantAiSettingsInput,
} from '@v1-docstor/contracts';
import { apiFetch } from '@/lib/api-client';

export function fetchAiSettings(token: string, tenantId: string) {
  return apiFetch<TenantAiSettingsItem>('/ai/settings', token, { tenantId });
}

export function updateAiSettings(
  token: string,
  tenantId: string,
  payload: UpdateTenantAiSettingsInput,
) {
  return apiFetch<TenantAiSettingsItem>('/ai/settings', token, {
    tenantId,
    method: 'PATCH',
    body: payload,
  });
}

export function fetchAiUsage(token: string, tenantId: string) {
  return apiFetch<AiUsageSummary>('/ai/usage', token, { tenantId });
}

export function suggestDocumentMetadata(
  token: string,
  tenantId: string,
  documentId: string,
  payload: DocumentAiRequestInput = {},
) {
  return apiFetch<AiMetadataSuggestion>(`/ai/documents/${documentId}/suggest-metadata`, token, {
    tenantId,
    method: 'POST',
    body: payload,
  });
}

export function generateDocumentSummary(
  token: string,
  tenantId: string,
  documentId: string,
  payload: DocumentAiRequestInput = {},
) {
  return apiFetch<AiDocumentSummary>(`/ai/documents/${documentId}/summary`, token, {
    tenantId,
    method: 'POST',
    body: payload,
  });
}

export function generateDocumentDiff(
  token: string,
  tenantId: string,
  documentId: string,
  payload: DocumentDiffRequestInput,
) {
  return apiFetch<AiRevisionDiff>(`/ai/documents/${documentId}/diff`, token, {
    tenantId,
    method: 'POST',
    body: payload,
  });
}

export function askDocstor(token: string, tenantId: string, payload: AskDocstorInput) {
  return apiFetch<AiAskResponse>('/ai/ask', token, {
    tenantId,
    method: 'POST',
    body: payload,
  });
}

export function reindexAiDocuments(token: string, tenantId: string, payload: ReindexAiInput = {}) {
  return apiFetch<AiReindexResponse>('/ai/reindex', token, {
    tenantId,
    method: 'POST',
    body: payload,
  });
}
