'use client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import type {
  ApprovalPanel,
  ApprovalConfiguration,
  ApprovalInbox,
  ApprovalSubmission,
  ApprovalDecision,
  AuthorityInput,
  ApprovalRuleInput,
} from '@v1-docstor/contracts';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { apiFetch } from '@/lib/api-client';
import { refreshDocumentViews } from './refresh-document-views';

function useApprovalQuery<T>(path: string, enabled = true) {
  const api = useTenantApi();
  return useQuery({
    queryKey: ['approvals', api.tenantId, api.userProfileId, path],
    enabled: Boolean(enabled && api.tenantId),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    queryFn: async () => apiFetch<T>(path, await api.getAccessToken(), { tenantId: api.tenantId! }),
  });
}
export function useApprovalTasks(enabled = true) {
  return useApprovalQuery<ApprovalInbox>('/approvals/tasks', enabled);
}
export function useApprovalSettings() {
  return useApprovalQuery<ApprovalConfiguration>('/approvals/configuration');
}
export function useDocumentApproval(id: string) {
  return useApprovalQuery<ApprovalPanel>('/documents/' + id + '/approval');
}

type Change =
  | { action: 'submit'; data: ApprovalSubmission }
  | { action: 'decision'; data: ApprovalDecision }
  | { action: 'authorities'; data: AuthorityInput }
  | { action: 'rules'; data: ApprovalRuleInput };
export function useApprovalChange(documentId?: string) {
  const { message } = App.useApp();
  const api = useTenantApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ action, data }: Change) => {
      const root = documentId ? '/documents/' + documentId + '/approval/' : '/approvals/';
      return apiFetch<{ id: string }>(root + action, await api.getAccessToken(), {
        tenantId: api.tenantId!,
        method: 'POST',
        body: data,
      });
    },
    onSuccess: (_, change) => {
      message.success(
        change.action === 'submit'
          ? 'Revision submitted.'
          : change.action === 'decision'
            ? 'Decision recorded.'
            : 'Approval settings saved.',
      );
      void client.invalidateQueries({
        queryKey: [
          'approvals',
          api.tenantId,
          api.userProfileId,
          ...(documentId ? ['/approvals/tasks'] : []),
        ],
      });
      if (documentId)
        refreshDocumentViews(client, api.tenantId, api.userProfileId, {
          kind: 'document',
          id: documentId,
        });
      void client.invalidateQueries({
        queryKey: ['tenant', api.tenantId, api.userProfileId, 'audit'],
      });
    },
    onError: (error) => api.handleApiError(error, 'Unable to save this approval action.'),
  });
}
