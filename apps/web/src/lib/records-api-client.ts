import type {
  CreateLegalHoldInput,
  CreateRetentionPolicyInput,
  DisposalActionInput,
  DisposalCertificateItem,
  LegalHoldItem,
  RecordsListQuery,
  RecordsOverviewResponse,
  ReleaseLegalHoldInput,
  RetentionPolicyItem,
  UpdateRetentionPolicyInput,
} from '@v1-docstor/contracts';
import { apiFetch } from '@/lib/api-client';

export function fetchRecordsOverview(
  token: string,
  tenantId: string,
  query: Partial<RecordsListQuery> = {},
) {
  const sp = new URLSearchParams();
  if (query.tab) sp.set('tab', query.tab);
  if (query.companyId) sp.set('companyId', query.companyId);
  if (query.search) sp.set('search', query.search);
  if (query.page) sp.set('page', String(query.page));
  if (query.pageSize) sp.set('pageSize', String(query.pageSize));
  const qs = sp.toString();
  return apiFetch<RecordsOverviewResponse>(`/records${qs ? `?${qs}` : ''}`, token, { tenantId });
}

export function fetchRetentionPolicies(token: string, tenantId: string) {
  return apiFetch<RetentionPolicyItem[]>('/records/policies', token, { tenantId });
}

export function createRetentionPolicy(
  token: string,
  tenantId: string,
  payload: CreateRetentionPolicyInput,
) {
  return apiFetch<RetentionPolicyItem>('/records/policies', token, {
    tenantId,
    method: 'POST',
    body: payload,
  });
}

export function updateRetentionPolicy(
  token: string,
  tenantId: string,
  policyId: string,
  payload: UpdateRetentionPolicyInput,
) {
  return apiFetch<RetentionPolicyItem>(`/records/policies/${policyId}`, token, {
    tenantId,
    method: 'PATCH',
    body: payload,
  });
}

export function archiveRetentionPolicy(
  token: string,
  tenantId: string,
  policyId: string,
  payload: DisposalActionInput,
) {
  return apiFetch<{ ok: true }>(`/records/policies/${policyId}/archive`, token, {
    tenantId,
    method: 'POST',
    body: payload,
  });
}

export function fetchLegalHolds(token: string, tenantId: string) {
  return apiFetch<LegalHoldItem[]>('/records/legal-holds', token, { tenantId });
}

export function createLegalHold(token: string, tenantId: string, payload: CreateLegalHoldInput) {
  return apiFetch<LegalHoldItem>('/records/legal-holds', token, {
    tenantId,
    method: 'POST',
    body: payload,
  });
}

export function releaseLegalHold(
  token: string,
  tenantId: string,
  holdId: string,
  payload: ReleaseLegalHoldInput,
) {
  return apiFetch<LegalHoldItem>(`/records/legal-holds/${holdId}/release`, token, {
    tenantId,
    method: 'POST',
    body: payload,
  });
}

export function queueDocumentDisposal(
  token: string,
  tenantId: string,
  documentId: string,
  payload: DisposalActionInput,
) {
  return apiFetch<{ documentId: string; lifecycleStatus: 'pending_disposal' }>(
    `/records/documents/${documentId}/queue-disposal`,
    token,
    { tenantId, method: 'POST', body: payload },
  );
}

export function cancelDocumentDisposal(
  token: string,
  tenantId: string,
  documentId: string,
  payload: DisposalActionInput,
) {
  return apiFetch<{ documentId: string; lifecycleStatus: 'archived' }>(
    `/records/documents/${documentId}/cancel-disposal`,
    token,
    { tenantId, method: 'POST', body: payload },
  );
}

export function executeDocumentDisposal(
  token: string,
  tenantId: string,
  documentId: string,
  payload: DisposalActionInput,
) {
  return apiFetch<DisposalCertificateItem>(`/records/documents/${documentId}/dispose`, token, {
    tenantId,
    method: 'POST',
    body: payload,
  });
}

export function fetchDisposalCertificates(token: string, tenantId: string) {
  return apiFetch<DisposalCertificateItem[]>('/records/certificates', token, { tenantId });
}
