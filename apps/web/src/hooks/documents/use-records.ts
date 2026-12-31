'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import type {
  CreateLegalHoldInput,
  CreateRetentionPolicyInput,
  DisposalActionInput,
  RecordsListQuery,
  ReleaseLegalHoldInput,
  UpdateRetentionPolicyInput,
} from '@v1-docstor/contracts';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import {
  archiveRetentionPolicy,
  cancelDocumentDisposal,
  createLegalHold,
  createRetentionPolicy,
  executeDocumentDisposal,
  fetchDisposalCertificates,
  fetchLegalHolds,
  fetchRecordsOverview,
  fetchRetentionPolicies,
  queueDocumentDisposal,
  releaseLegalHold,
  updateRetentionPolicy,
} from '@/lib/records-api-client';

export function useRecordsOverview(query: Partial<RecordsListQuery> = {}, enabled = true) {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['records-overview', tenantId, userProfileId, query],
    enabled: Boolean(tenantId && userProfileId && enabled),
    queryFn: async () => fetchRecordsOverview(await getAccessToken(), tenantId!, query),
  });
}

export function useRetentionPolicies(enabled = true) {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['retention-policies', tenantId, userProfileId],
    enabled: Boolean(tenantId && userProfileId && enabled),
    queryFn: async () => fetchRetentionPolicies(await getAccessToken(), tenantId!),
  });
}

export function useLegalHolds(enabled = true) {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['legal-holds', tenantId, userProfileId],
    enabled: Boolean(tenantId && userProfileId && enabled),
    queryFn: async () => fetchLegalHolds(await getAccessToken(), tenantId!),
  });
}

export function useDisposalCertificates(enabled = true) {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['disposal-certificates', tenantId, userProfileId],
    enabled: Boolean(tenantId && userProfileId && enabled),
    queryFn: async () => fetchDisposalCertificates(await getAccessToken(), tenantId!),
  });
}

export function useRecordsMutations() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const { tenantId, userProfileId, getAccessToken, handleApiError } = useTenantApi();

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['records-overview', tenantId, userProfileId] });
    void queryClient.invalidateQueries({
      queryKey: ['retention-policies', tenantId, userProfileId],
    });
    void queryClient.invalidateQueries({ queryKey: ['legal-holds', tenantId, userProfileId] });
    void queryClient.invalidateQueries({
      queryKey: ['disposal-certificates', tenantId, userProfileId],
    });
  };

  const createPolicy = useMutation({
    mutationFn: async (payload: CreateRetentionPolicyInput) =>
      createRetentionPolicy(await getAccessToken(), tenantId!, payload),
    onSuccess: () => {
      message.success('Retention policy created.');
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to create retention policy.'),
  });

  const updatePolicy = useMutation({
    mutationFn: async ({
      policyId,
      payload,
    }: {
      policyId: string;
      payload: UpdateRetentionPolicyInput;
    }) => updateRetentionPolicy(await getAccessToken(), tenantId!, policyId, payload),
    onSuccess: () => {
      message.success('Retention policy updated.');
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to update retention policy.'),
  });

  const archivePolicy = useMutation({
    mutationFn: async ({ policyId, payload }: { policyId: string; payload: DisposalActionInput }) =>
      archiveRetentionPolicy(await getAccessToken(), tenantId!, policyId, payload),
    onSuccess: () => {
      message.success('Retention policy archived.');
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to archive retention policy.'),
  });

  const applyHold = useMutation({
    mutationFn: async (payload: CreateLegalHoldInput) =>
      createLegalHold(await getAccessToken(), tenantId!, payload),
    onSuccess: () => {
      message.success('Legal hold applied.');
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to apply legal hold.'),
  });

  const releaseHold = useMutation({
    mutationFn: async ({ holdId, payload }: { holdId: string; payload: ReleaseLegalHoldInput }) =>
      releaseLegalHold(await getAccessToken(), tenantId!, holdId, payload),
    onSuccess: () => {
      message.success('Legal hold released.');
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to release legal hold.'),
  });

  const queueDisposal = useMutation({
    mutationFn: async ({
      documentId,
      payload,
    }: {
      documentId: string;
      payload: DisposalActionInput;
    }) => queueDocumentDisposal(await getAccessToken(), tenantId!, documentId, payload),
    onSuccess: () => {
      message.success('Document queued for controlled disposal.');
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to queue document for disposal.'),
  });

  const cancelDisposal = useMutation({
    mutationFn: async ({
      documentId,
      payload,
    }: {
      documentId: string;
      payload: DisposalActionInput;
    }) => cancelDocumentDisposal(await getAccessToken(), tenantId!, documentId, payload),
    onSuccess: () => {
      message.success('Disposal cancelled — record returned to archive.');
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to cancel disposal.'),
  });

  const executeDisposal = useMutation({
    mutationFn: async ({
      documentId,
      payload,
    }: {
      documentId: string;
      payload: DisposalActionInput;
    }) => executeDocumentDisposal(await getAccessToken(), tenantId!, documentId, payload),
    onSuccess: (cert) => {
      message.success(`Record disposed — Certificate ${cert.certificateNumber} issued.`);
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to execute disposal.'),
  });

  return {
    createPolicy,
    updatePolicy,
    archivePolicy,
    applyHold,
    releaseHold,
    queueDisposal,
    cancelDisposal,
    executeDisposal,
  };
}
