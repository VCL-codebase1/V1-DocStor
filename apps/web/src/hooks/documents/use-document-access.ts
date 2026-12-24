'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateDocumentAccessGrantInput,
  CreateMembershipClearanceInput,
} from '@v1-docstor/contracts';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import {
  createDocumentGrant,
  fetchDocumentClearances,
  fetchDocumentGrants,
  grantMembershipClearance,
  revokeDocumentGrant,
  revokeMembershipClearance,
} from '@/lib/document-api-client';

export function useDocumentGrants(documentId: string, enabled = true) {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['documents', tenantId, userProfileId, 'grants', documentId],
    enabled: Boolean(tenantId && documentId && enabled),
    queryFn: async () => fetchDocumentGrants(await getAccessToken(), tenantId!, documentId),
  });
}

export function useDocumentGrantMutations(documentId: string) {
  const { tenantId, getAccessToken } = useTenantApi();
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ['documents', tenantId] });

  const create = useMutation({
    mutationFn: async (input: CreateDocumentAccessGrantInput) =>
      createDocumentGrant(await getAccessToken(), tenantId!, documentId, input),
    onSuccess: invalidate,
  });

  const revoke = useMutation({
    mutationFn: async (args: { grantId: string; reason: string }) =>
      revokeDocumentGrant(await getAccessToken(), tenantId!, documentId, args.grantId, args.reason),
    onSuccess: invalidate,
  });

  return { create, revoke };
}

export function useDocumentClearances(membershipId?: string) {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['documents', tenantId, userProfileId, 'clearances', membershipId ?? 'all'],
    enabled: Boolean(tenantId),
    queryFn: async () => fetchDocumentClearances(await getAccessToken(), tenantId!, membershipId),
  });
}

export function useClearanceMutations() {
  const { tenantId, getAccessToken } = useTenantApi();
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ['documents', tenantId] });

  const grant = useMutation({
    mutationFn: async (input: CreateMembershipClearanceInput) =>
      grantMembershipClearance(await getAccessToken(), tenantId!, input),
    onSuccess: invalidate,
  });

  const revoke = useMutation({
    mutationFn: async (args: { clearanceId: string; reason: string }) =>
      revokeMembershipClearance(await getAccessToken(), tenantId!, args.clearanceId, args.reason),
    onSuccess: invalidate,
  });

  return { grant, revoke };
}
