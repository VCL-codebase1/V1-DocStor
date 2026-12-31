'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import type {
  AskDocstorInput,
  DocumentAiRequestInput,
  DocumentDiffRequestInput,
  ReindexAiInput,
  UpdateTenantAiSettingsInput,
} from '@v1-docstor/contracts';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import {
  askDocstor,
  fetchAiSettings,
  fetchAiUsage,
  generateDocumentDiff,
  generateDocumentSummary,
  reindexAiDocuments,
  suggestDocumentMetadata,
  updateAiSettings,
} from '@/lib/ai-api-client';

export function useAiSettings(enabled = true) {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['ai-settings', tenantId, userProfileId],
    enabled: Boolean(tenantId && userProfileId && enabled),
    queryFn: async () => fetchAiSettings(await getAccessToken(), tenantId!),
  });
}

export function useAiUsage(enabled = true) {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['ai-usage', tenantId, userProfileId],
    enabled: Boolean(tenantId && userProfileId && enabled),
    queryFn: async () => fetchAiUsage(await getAccessToken(), tenantId!),
  });
}

export function useAiMutations() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const { tenantId, userProfileId, getAccessToken, handleApiError } = useTenantApi();

  const invalidateSettings = () => {
    void queryClient.invalidateQueries({ queryKey: ['ai-settings', tenantId, userProfileId] });
    void queryClient.invalidateQueries({ queryKey: ['ai-usage', tenantId, userProfileId] });
  };

  const saveSettings = useMutation({
    mutationFn: async (payload: UpdateTenantAiSettingsInput) =>
      updateAiSettings(await getAccessToken(), tenantId!, payload),
    onSuccess: () => {
      message.success('AI governance settings updated.');
      invalidateSettings();
    },
    onError: (err) => handleApiError(err, 'Unable to update AI governance settings.'),
  });

  const suggestMetadata = useMutation({
    mutationFn: async ({
      documentId,
      payload,
    }: {
      documentId: string;
      payload?: DocumentAiRequestInput;
    }) => suggestDocumentMetadata(await getAccessToken(), tenantId!, documentId, payload),
    onSuccess: () => invalidateSettings(),
    onError: (err) => handleApiError(err, 'Unable to generate metadata suggestions.'),
  });

  const summarize = useMutation({
    mutationFn: async ({
      documentId,
      payload,
    }: {
      documentId: string;
      payload?: DocumentAiRequestInput;
    }) => generateDocumentSummary(await getAccessToken(), tenantId!, documentId, payload),
    onSuccess: () => invalidateSettings(),
    onError: (err) => handleApiError(err, 'Unable to generate executive summary.'),
  });

  const diffRevisions = useMutation({
    mutationFn: async ({
      documentId,
      payload,
    }: {
      documentId: string;
      payload: DocumentDiffRequestInput;
    }) => generateDocumentDiff(await getAccessToken(), tenantId!, documentId, payload),
    onSuccess: () => invalidateSettings(),
    onError: (err) => handleApiError(err, 'Unable to compare revisions.'),
  });

  const ask = useMutation({
    mutationFn: async (payload: AskDocstorInput) =>
      askDocstor(await getAccessToken(), tenantId!, payload),
    onSuccess: () => invalidateSettings(),
    onError: (err) => handleApiError(err, 'Unable to query Ask Docstor.'),
  });

  const reindex = useMutation({
    mutationFn: async (payload: ReindexAiInput = {}) =>
      reindexAiDocuments(await getAccessToken(), tenantId!, payload),
    onSuccess: (res) => {
      if (res.enqueuedCount > 0) {
        message.success(
          `Queued ${res.enqueuedCount} document(s) for AI indexing (${res.alreadyIndexedCount} already indexed).`,
        );
      } else {
        message.info(`All ${res.eligibleCount} eligible document(s) are already indexed.`);
      }
      invalidateSettings();
    },
    onError: (err) => handleApiError(err, 'Unable to queue document indexing.'),
  });

  return { saveSettings, suggestMetadata, summarize, diffRevisions, ask, reindex };
}
