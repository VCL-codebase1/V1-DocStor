'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import type {
  CompleteReviewInput,
  EscalateReviewInput,
  ReviewExpiryListQuery,
  UpdateReviewScheduleInput,
} from '@v1-docstor/contracts';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import {
  completeDocumentReview,
  escalateDocumentReview,
  fetchDocumentReview,
  fetchReviewExpiryList,
  updateDocumentReviewSchedule,
} from '@/lib/review-expiry-api-client';

export function useReviewExpiryList(query: Partial<ReviewExpiryListQuery> = {}, enabled = true) {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['review-expiry', tenantId, userProfileId, query],
    enabled: Boolean(tenantId && userProfileId && enabled),
    queryFn: async () => fetchReviewExpiryList(await getAccessToken(), tenantId!, query),
  });
}

export function useDocumentReview(documentId: string, enabled = true) {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['document-review', tenantId, userProfileId, documentId],
    enabled: Boolean(tenantId && userProfileId && documentId && enabled),
    queryFn: async () => fetchDocumentReview(await getAccessToken(), tenantId!, documentId),
  });
}

export function useReviewExpiryMutations(documentId?: string) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const { tenantId, userProfileId, getAccessToken, handleApiError } = useTenantApi();

  const invalidate = (docId?: string) => {
    void queryClient.invalidateQueries({ queryKey: ['review-expiry', tenantId, userProfileId] });
    const targetId = docId ?? documentId;
    if (targetId) {
      void queryClient.invalidateQueries({
        queryKey: ['document-review', tenantId, userProfileId, targetId],
      });
      void queryClient.invalidateQueries({ queryKey: ['document-detail', tenantId, targetId] });
    }
  };

  const updateSchedule = useMutation({
    mutationFn: async ({ docId, payload }: { docId: string; payload: UpdateReviewScheduleInput }) =>
      updateDocumentReviewSchedule(await getAccessToken(), tenantId!, docId, payload),
    onSuccess: (_, vars) => {
      message.success('Review & expiry schedule updated.');
      invalidate(vars.docId);
    },
    onError: (err) => handleApiError(err, 'Unable to update review schedule.'),
  });

  const completeReview = useMutation({
    mutationFn: async ({ docId, payload }: { docId: string; payload: CompleteReviewInput }) =>
      completeDocumentReview(await getAccessToken(), tenantId!, docId, payload),
    onSuccess: (_, vars) => {
      message.success('Periodic review recorded.');
      invalidate(vars.docId);
    },
    onError: (err) => handleApiError(err, 'Unable to complete periodic review.'),
  });

  const escalateReview = useMutation({
    mutationFn: async ({ docId, payload }: { docId: string; payload: EscalateReviewInput }) =>
      escalateDocumentReview(await getAccessToken(), tenantId!, docId, payload),
    onSuccess: (_, vars) => {
      message.success('Overdue review escalated.');
      invalidate(vars.docId);
    },
    onError: (err) => handleApiError(err, 'Unable to escalate review.'),
  });

  return { updateSchedule, completeReview, escalateReview };
}
