import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { DocumentAccessService } from './document-access.service.js';
import { moveInTransaction } from './document-moves.js';

const auth = {
  tenantId: 'tenant',
  actorUserId: 'user',
  membershipId: 'member',
  correlationId: 'test',
  hasTenantWideOrgRead: false,
  hasTenantWideMemberRead: false,
  authorisedCompanyIds: ['company'],
  authorisedDepartmentIds: [],
  scoped: {
    allPermissions: [],
    tenantPermissions: ['library:read', 'document:read'],
    companyPermissions: { company: ['document:update'] },
    departmentPermissions: {},
  },
};
const source = {
  id: 'first',
  ownership_scope: 'company',
  company_id: 'company',
  department_id: null,
  library_id: 'from',
  folder_id: null,
  lifecycle_status: 'draft',
};
const second = { ...source, id: 'second' };
const input = {
  documents: [source, second].map((d) => ({
    documentId: d.id,
    libraryId: d.library_id,
    folderId: d.folder_id,
  })),
  targetLibraryId: 'to',
  targetFolderId: null,
};
const target = {
  ownership_scope: 'company',
  company_id: 'company',
  library_name: 'Destination',
  folder_name: null,
};
function attempt(rows: (typeof source)[], targets: (typeof target)[]) {
  const results = [{ rows: [] }, { rows }, { rows: targets }, { rowCount: 2 }];
  let calls = 0;
  const db = { execute: async () => results[calls++] } as unknown as Parameters<
    typeof moveInTransaction
  >[0];
  return {
    result: moveInTransaction(db, auth, new DocumentAccessService(), input),
    calls: () => calls,
  };
}
describe('document move transaction', () => {
  it('applies one write for a batch of compatible documents', async () => {
    const run = attempt([source, second], [target]);
    await expect(run.result).resolves.toEqual({ movedCount: 2 });
    expect(run.calls()).toBe(4);
  });
  it('refuses the full batch before any writes when a document is missing, archived or outside update scope', async () => {
    for (const rows of [
      [source],
      [source, { ...second, lifecycle_status: 'archived' }],
      [source, { ...second, company_id: 'other' }],
    ]) {
      const run = attempt(rows, [target]);
      await expect(run.result).rejects.toThrow(ForbiddenException);
      expect(run.calls()).toBe(2);
    }
  });
  it('rejects a stale source, inaccessible folder and change of company', async () => {
    const stale = attempt([source, { ...second, library_id: 'moved' }], [target]);
    await expect(stale.result).rejects.toThrow(ConflictException);
    expect(stale.calls()).toBe(2);
    const missing = attempt([source, second], []);
    await expect(missing.result).rejects.toThrow(NotFoundException);
    expect(missing.calls()).toBe(3);
    const cross = attempt([source, second], [{ ...target, company_id: 'another' }]);
    await expect(cross.result).rejects.toThrow(BadRequestException);
    expect(cross.calls()).toBe(3);
  });
});
