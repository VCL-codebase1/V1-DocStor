import type {
  CompleteReviewInput,
  DocumentReviewDetail,
  EscalateReviewInput,
  ReviewExpiryListQuery,
  ReviewExpiryListResponse,
  UpdateReviewScheduleInput,
} from '@v1-docstor/contracts';
import { apiFetch } from '@/lib/api-client';

export function fetchReviewExpiryList(
  token: string,
  tenantId: string,
  query: Partial<ReviewExpiryListQuery> = {},
) {
  const sp = new URLSearchParams();
  if (query.tab) sp.set('tab', query.tab);
  if (query.companyId) sp.set('companyId', query.companyId);
  if (query.search) sp.set('search', query.search);
  if (query.windowDays) sp.set('windowDays', String(query.windowDays));
  if (query.page) sp.set('page', String(query.page));
  if (query.pageSize) sp.set('pageSize', String(query.pageSize));
  const qs = sp.toString();
  return apiFetch<ReviewExpiryListResponse>(`/review-expiry${qs ? `?${qs}` : ''}`, token, {
    tenantId,
  });
}

export function fetchDocumentReview(token: string, tenantId: string, documentId: string) {
  return apiFetch<DocumentReviewDetail>(`/review-expiry/${documentId}`, token, { tenantId });
}

export function updateDocumentReviewSchedule(
  token: string,
  tenantId: string,
  documentId: string,
  payload: UpdateReviewScheduleInput,
) {
  return apiFetch<DocumentReviewDetail>(`/review-expiry/${documentId}/schedule`, token, {
    tenantId,
    method: 'PUT',
    body: payload,
  });
}

export function completeDocumentReview(
  token: string,
  tenantId: string,
  documentId: string,
  payload: CompleteReviewInput,
) {
  return apiFetch<DocumentReviewDetail>(`/review-expiry/${documentId}/complete`, token, {
    tenantId,
    method: 'POST',
    body: payload,
  });
}

export function escalateDocumentReview(
  token: string,
  tenantId: string,
  documentId: string,
  payload: EscalateReviewInput,
) {
  return apiFetch<DocumentReviewDetail>(`/review-expiry/${documentId}/escalate`, token, {
    tenantId,
    method: 'POST',
    body: payload,
  });
}
