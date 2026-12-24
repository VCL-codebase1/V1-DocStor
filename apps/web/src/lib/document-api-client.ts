import type {
  CreateDocumentAccessGrantInput,
  CreateDocumentCategoryInput,
  CreateDocumentVersionInput,
  CreateFolderInput,
  CreateLibraryInput,
  CreateMembershipClearanceInput,
  DocumentAccessGrantItem,
  DocumentCategoryItem,
  DocumentClassificationItem,
  DocumentDetailItem,
  DocumentLibraryItem,
  DocumentListQuery,
  DocumentMemberOption,
  DocumentNumberingConfigItem,
  DocumentSummaryItem,
  DocumentVersionItem,
  FileDownloadCapabilityResponse,
  FolderItem,
  InitiateUploadInput,
  InitiateUploadResponse,
  LibraryListQuery,
  MembershipClearanceItem,
  MoveFolderInput,
  MoveDocumentsInput,
  ArchiveDocumentsInput,
  ShareDocumentsInput,
  PaginatedResponse,
  RegisterDocumentInput,
  TenantAuditEventItem,
  UpdateDocumentCategoryInput,
  UpdateDocumentInput,
  UpdateDocumentNumberingInput,
  UpdateFolderInput,
  UpdateLibraryInput,
  UploadSessionStatusResponse,
} from '@v1-docstor/contracts';
import { ApiRequestError, authenticatedFetch } from './api-client';
import { isSessionExpiryError, notifySessionExpired } from './session-expiry';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';

async function docRequest<T>(
  path: string,
  accessToken: string,
  tenantId: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await authenticatedFetch(`${API_BASE}${path}`, accessToken, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
      'x-tenant-id': tenantId,
      ...(init.headers ?? {}),
    },
    cache: 'no-store',
  });
  if (!res.ok) {
    let code = 'REQUEST_FAILED';
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { code?: string; message?: string };
      if (body.code) code = body.code;
      if (body.message) message = body.message;
    } catch {
      // ignore non-JSON error
    }
    if (isSessionExpiryError(res.status, code)) {
      notifySessionExpired({
        reason: code === 'SESSION_IDLE_EXPIRED' ? 'session_idle' : 'session_expired',
        message,
      });
    }
    throw new ApiRequestError(message, res.status, code);
  }
  return (await res.json()) as T;
}

function toQs(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      sp.set(k, String(v));
    }
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export const shareDocuments = (token: string, tenantId: string, input: ShareDocumentsInput) =>
  docRequest<{ affectedCount: number }>('/documents/share', token, tenantId, {
    method: 'POST',
    body: JSON.stringify(input),
  });
export const archiveDocuments = (token: string, tenantId: string, input: ArchiveDocumentsInput) =>
  docRequest<{ affectedCount: number }>('/documents/archive', token, tenantId, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const moveDocuments = (token: string, tenantId: string, input: MoveDocumentsInput) =>
  docRequest<{ movedCount: number }>('/documents/move', token, tenantId, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const fetchLibraries = (token: string, tenantId: string, query: Partial<LibraryListQuery>) =>
  docRequest<PaginatedResponse<DocumentLibraryItem>>(
    `/libraries${toQs(query as Record<string, string | number | boolean | undefined>)}`,
    token,
    tenantId,
  );

export const fetchLibraryById = (token: string, tenantId: string, libraryId: string) =>
  docRequest<DocumentLibraryItem>(`/libraries/${libraryId}`, token, tenantId);

export const createLibrary = (token: string, tenantId: string, input: CreateLibraryInput) =>
  docRequest<DocumentLibraryItem>('/libraries', token, tenantId, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const updateLibrary = (
  token: string,
  tenantId: string,
  libraryId: string,
  input: UpdateLibraryInput,
) =>
  docRequest<DocumentLibraryItem>(`/libraries/${libraryId}`, token, tenantId, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });

export const archiveLibrary = (
  token: string,
  tenantId: string,
  libraryId: string,
  reason: string,
) =>
  docRequest<DocumentLibraryItem>(`/libraries/${libraryId}/archive`, token, tenantId, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });

export const fetchFolders = (
  token: string,
  tenantId: string,
  libraryId: string,
  params?: { parentFolderId?: string | null; search?: string; includeArchived?: boolean },
) =>
  docRequest<FolderItem[]>(
    `/libraries/${libraryId}/folders${toQs({
      parentFolderId: params?.parentFolderId ?? undefined,
      search: params?.search,
      includeArchived: params?.includeArchived,
    })}`,
    token,
    tenantId,
  );

export const createFolder = (
  token: string,
  tenantId: string,
  libraryId: string,
  input: CreateFolderInput,
) =>
  docRequest<FolderItem>(`/libraries/${libraryId}/folders`, token, tenantId, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const updateFolder = (
  token: string,
  tenantId: string,
  folderId: string,
  input: UpdateFolderInput,
) =>
  docRequest<FolderItem>(`/folders/${folderId}`, token, tenantId, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });

export const moveFolder = (
  token: string,
  tenantId: string,
  folderId: string,
  input: MoveFolderInput,
) =>
  docRequest<FolderItem>(`/folders/${folderId}/move`, token, tenantId, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const archiveFolder = (token: string, tenantId: string, folderId: string, reason: string) =>
  docRequest<FolderItem>(`/folders/${folderId}/archive`, token, tenantId, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });

export const fetchDocumentCategories = (token: string, tenantId: string, includeArchived = true) =>
  docRequest<DocumentCategoryItem[]>(
    `/document-categories${toQs({ includeArchived })}`,
    token,
    tenantId,
  );

export const createDocumentCategory = (
  token: string,
  tenantId: string,
  input: CreateDocumentCategoryInput,
) =>
  docRequest<DocumentCategoryItem>('/document-categories', token, tenantId, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const updateDocumentCategory = (
  token: string,
  tenantId: string,
  categoryId: string,
  input: UpdateDocumentCategoryInput,
) =>
  docRequest<DocumentCategoryItem>(`/document-categories/${categoryId}`, token, tenantId, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });

export const archiveDocumentCategory = (
  token: string,
  tenantId: string,
  categoryId: string,
  reason: string,
) =>
  docRequest<DocumentCategoryItem>(`/document-categories/${categoryId}/archive`, token, tenantId, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });

export const fetchDocumentClassifications = (token: string, tenantId: string) =>
  docRequest<DocumentClassificationItem[]>('/document-classifications', token, tenantId);

export const fetchDocumentNumbering = (token: string, tenantId: string) =>
  docRequest<DocumentNumberingConfigItem>('/document-numbering', token, tenantId);

export const updateDocumentNumbering = (
  token: string,
  tenantId: string,
  input: UpdateDocumentNumberingInput,
) =>
  docRequest<DocumentNumberingConfigItem>('/document-numbering', token, tenantId, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });

export const fetchDocumentMemberOptions = (
  token: string,
  tenantId: string,
  params?: { companyId?: string; search?: string },
) =>
  docRequest<DocumentMemberOption[]>(
    `/documents/lookups/members${toQs({
      companyId: params?.companyId,
      search: params?.search,
    })}`,
    token,
    tenantId,
  );

export const fetchDocuments = (
  token: string,
  tenantId: string,
  query: Partial<DocumentListQuery>,
) =>
  docRequest<PaginatedResponse<DocumentSummaryItem>>(
    `/documents${toQs(query as Record<string, string | number | boolean | undefined>)}`,
    token,
    tenantId,
  );

export const registerDocument = (token: string, tenantId: string, input: RegisterDocumentInput) =>
  docRequest<DocumentDetailItem>('/documents', token, tenantId, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const fetchDocumentDetail = (token: string, tenantId: string, documentId: string) =>
  docRequest<DocumentDetailItem>(`/documents/${documentId}`, token, tenantId);

export const fetchDocumentActivity = (token: string, tenantId: string, documentId: string) =>
  docRequest<TenantAuditEventItem[]>(`/documents/${documentId}/activity`, token, tenantId);

export const updateDocument = (
  token: string,
  tenantId: string,
  documentId: string,
  input: UpdateDocumentInput,
) =>
  docRequest<DocumentDetailItem>(`/documents/${documentId}`, token, tenantId, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });

export const archiveDocument = (
  token: string,
  tenantId: string,
  documentId: string,
  reason: string,
) =>
  docRequest<DocumentDetailItem>(`/documents/${documentId}/archive`, token, tenantId, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });

export const createDocumentVersion = (
  token: string,
  tenantId: string,
  documentId: string,
  input: CreateDocumentVersionInput,
) =>
  docRequest<DocumentVersionItem>(`/documents/${documentId}/versions`, token, tenantId, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const initiateDocumentUpload = (
  token: string,
  tenantId: string,
  input: InitiateUploadInput,
) =>
  docRequest<InitiateUploadResponse>('/uploads', token, tenantId, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const completeDocumentUpload = (token: string, tenantId: string, uploadId: string) =>
  docRequest<UploadSessionStatusResponse>(`/uploads/${uploadId}/complete`, token, tenantId, {
    method: 'POST',
  });

export const cancelDocumentUpload = (token: string, tenantId: string, uploadId: string) =>
  docRequest<UploadSessionStatusResponse>(`/uploads/${uploadId}/cancel`, token, tenantId, {
    method: 'POST',
  });

export const authorizeDocumentDownload = (
  token: string,
  tenantId: string,
  documentId: string,
  fileId: string,
) =>
  docRequest<FileDownloadCapabilityResponse>(
    `/documents/${documentId}/files/${fileId}/download`,
    token,
    tenantId,
    { method: 'POST' },
  );

export async function fetchDocumentPreviewBlob(
  token: string,
  tenantId: string,
  documentId: string,
  fileId: string,
  disposition: 'preview' | 'stream-download' = 'preview',
): Promise<{ blob: Blob; contentType: string }> {
  const res = await fetch(`${API_BASE}/documents/${documentId}/files/${fileId}/${disposition}`, {
    headers: { Authorization: `Bearer ${token}`, 'x-tenant-id': tenantId },
    cache: 'no-store',
  });
  if (!res.ok) {
    let code = 'PREVIEW_FAILED';
    let message = `Unable to load file (${res.status})`;
    try {
      const body = (await res.json()) as { code?: string; message?: string };
      if (body.code) code = body.code;
      if (body.message) message = body.message;
    } catch {
      // ignore
    }
    if (isSessionExpiryError(res.status, code)) {
      notifySessionExpired({
        reason: code === 'SESSION_IDLE_EXPIRED' ? 'session_idle' : 'session_expired',
        message,
      });
    }
    throw new ApiRequestError(message, res.status, code);
  }
  const contentType = res.headers.get('Content-Type') ?? 'application/octet-stream';
  return { blob: await res.blob(), contentType };
}

export const fetchDocumentGrants = (token: string, tenantId: string, documentId: string) =>
  docRequest<DocumentAccessGrantItem[]>(`/documents/${documentId}/access-grants`, token, tenantId);

export const createDocumentGrant = (
  token: string,
  tenantId: string,
  documentId: string,
  input: CreateDocumentAccessGrantInput,
) =>
  docRequest<DocumentAccessGrantItem>(`/documents/${documentId}/access-grants`, token, tenantId, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const revokeDocumentGrant = (
  token: string,
  tenantId: string,
  documentId: string,
  grantId: string,
  reason: string,
) =>
  docRequest<DocumentAccessGrantItem>(
    `/documents/${documentId}/access-grants/${grantId}/revoke`,
    token,
    tenantId,
    { method: 'POST', body: JSON.stringify({ reason }) },
  );

export const fetchDocumentClearances = (token: string, tenantId: string, membershipId?: string) =>
  docRequest<MembershipClearanceItem[]>(
    `/document-clearances${toQs({ membershipId })}`,
    token,
    tenantId,
  );

export const grantMembershipClearance = (
  token: string,
  tenantId: string,
  input: CreateMembershipClearanceInput,
) =>
  docRequest<MembershipClearanceItem>('/document-clearances', token, tenantId, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const revokeMembershipClearance = (
  token: string,
  tenantId: string,
  clearanceId: string,
  reason: string,
) =>
  docRequest<MembershipClearanceItem>(
    `/document-clearances/${clearanceId}/revoke`,
    token,
    tenantId,
    {
      method: 'POST',
      body: JSON.stringify({ reason }),
    },
  );
