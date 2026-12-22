import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import type { DatabaseClient, DbDocumentRow } from '@v1-docstor/database';
import { DocumentAccessService } from './document-access.service.js';
import { applyBatch, documentActions } from './document-batches.js';

const auth = {
  tenantId: 'tenant',
  actorUserId: 'user',
  membershipId: 'member',
  correlationId: 'test',
  hasTenantWideOrgRead: false,
  hasTenantWideMemberRead: false,
  authorisedCompanyIds: ['a'],
  authorisedDepartmentIds: [],
  scoped: {
    allPermissions: ['document:download'],
    tenantPermissions: ['document:read'],
    companyPermissions: {
      a: ['document:archive', 'document:access_grant', 'document:download'],
      b: ['document:access_revoke'],
    },
    departmentPermissions: {},
  },
};
const docs = ['one', 'two'].map((id) => ({
  id,
  company_id: 'a',
  ownership_scope: 'company',
  department_id: null,
  lifecycle_status: 'draft',
}));
const documentIds = docs.map((doc) => doc.id);
const grant = {
  granteeMembershipId: 'other',
  canReadMetadata: true,
  canDownload: false,
  canPreview: false,
};
const archive = { documentIds, reason: 'Superseded' };
const share = { documentIds, grant };
const access = new DocumentAccessService();
function transaction(rows = docs, count = 2) {
  const results = [{ rows: [] }, { rows }, { rowCount: count }];
  let calls = 0;
  const db = { execute: async () => results[calls++] } as unknown as DatabaseClient;
  return {
    run: (input: Parameters<typeof applyBatch>[3]) => applyBatch(db, auth, access, input),
    calls: () => calls,
  };
}

describe('document selection', () => {
  it('checks every document before applying one write for a batch', async () => {
    for (const input of [share, archive]) {
      const ok = transaction();
      await expect(ok.run(input)).resolves.toEqual({ affectedCount: 2 });
      expect(ok.calls()).toBe(3);
      for (const rows of [
        docs.slice(1),
        [docs[0]!, { ...docs[1]!, company_id: 'b' }],
        [docs[0]!, { ...docs[1]!, lifecycle_status: 'archived' }],
      ]) {
        const denied = transaction(rows);
        await expect(denied.run(input)).rejects.toThrow(ForbiddenException);
        expect(denied.calls()).toBe(2);
      }
      await expect(transaction(docs, 1).run(input)).rejects.toThrow(ConflictException);
    }
  });
  it('refuses self grants, expired grants and an unavailable recipient', async () => {
    await expect(
      transaction().run({ ...share, grant: { ...grant, granteeMembershipId: 'MEMBER' } }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      transaction().run({ ...share, grant: { ...grant, expiresAt: '2020-01-01T00:00:00Z' } }),
    ).rejects.toThrow(BadRequestException);
    await expect(transaction(docs, 0).run(share)).rejects.toThrow(BadRequestException);
  });
  it('distinguishes revoke-only roles and explicit downloads, and checks promotion', () => {
    const doc = {
      ...docs[0],
      company_id: 'b',
      latest_file_id: 'file',
      latest_file_promoted: true,
      latest_file_processing_status: 'available',
    } as DbDocumentRow;
    expect(documentActions(access, auth, doc)).toEqual({
      canShare: false,
      canArchive: false,
      canDownload: false,
    });
    expect(documentActions(access, auth, { ...doc, has_download_grant: true }).canDownload).toBe(
      true,
    );
    expect(
      documentActions(access, auth, { ...doc, company_id: 'a', latest_file_promoted: false }),
    ).toEqual({ canShare: true, canArchive: true, canDownload: false });
    expect(
      documentActions(access, auth, {
        ...doc,
        company_id: 'a',
        latest_file_processing_status: 'quarantined',
      }).canDownload,
    ).toBe(false);
  });
});
