import { ForbiddenException } from '@nestjs/common';
import { permissionCatalogueQuerySchema } from '@v1-docstor/contracts';
import { groupPermissions } from '@v1-docstor/database';
import type { DatabaseService } from '../database/database.service.js';
import { permissionComparison } from './permission-comparison.js';
import { TenantScopeService, type TenantScopedAuthority } from './tenant-scope.service.js';

const scope = new TenantScopeService({ isConfigured: () => false } as DatabaseService);
const companyId = '00000000-0000-4000-8000-000000000001';
const departmentId = '00000000-0000-4000-8000-000000000002';
const auth: TenantScopedAuthority = {
  tenantId: 'tenant',
  actorUserId: 'viewer',
  membershipId: 'member',
  correlationId: 'request',
  hasTenantWideOrgRead: false,
  hasTenantWideMemberRead: false,
  authorisedCompanyIds: [companyId, 'other'],
  authorisedDepartmentIds: [departmentId, 'group'],
  departmentOwners: new Map([
    [departmentId, companyId],
    ['group', null],
  ]),
  scoped: groupPermissions([
    { scopeType: 'tenant', permissionCode: 'tenant:read', companyId: null, departmentId: null },
    ...['rbac:role_assign', 'audit:read'].map((permissionCode) => ({
      scopeType: 'company',
      permissionCode,
      companyId,
      departmentId: null,
    })),
    {
      scopeType: 'company',
      permissionCode: 'document:read',
      companyId: 'other',
      departmentId: null,
    },
    { scopeType: 'department', permissionCode: 'document:create', companyId, departmentId },
    {
      scopeType: 'department',
      permissionCode: 'document:read',
      companyId: null,
      departmentId: 'group',
    },
  ]),
};

describe('Permission comparison', () => {
  it('does not confuse workspace delegation with holding a permission', () => {
    const compare = permissionComparison(scope, auth, {});
    expect(compare('tenant:read', true)).toEqual({
      heldAtTenant: true,
      heldInScope: true,
      canDelegate: false,
    });
    expect(compare('audit:read', true)).toEqual({
      heldAtTenant: false,
      heldInScope: false,
      canDelegate: false,
    });
    const admin = {
      ...auth,
      scoped: { ...auth.scoped, tenantPermissions: ['rbac:manage', 'audit:read'] },
    };
    expect(permissionComparison(scope, admin, {})('audit:read', true)).toEqual({
      heldAtTenant: true,
      heldInScope: true,
      canDelegate: true,
    });
  });

  it('uses the same company ceiling as scoped assignment without leaking sibling grants', () => {
    const compare = permissionComparison(scope, auth, { companyId });
    expect(compare('audit:read', true)).toEqual({
      heldAtTenant: false,
      heldInScope: true,
      canDelegate: true,
    });
    expect(compare('audit:read', false)).toMatchObject({ heldInScope: true, canDelegate: false });
    expect(compare('document:read', true)).toMatchObject({
      heldInScope: false,
      canDelegate: false,
    });
    expect(compare('document:create', true).heldInScope).toBe(false);
    expect(
      permissionComparison(scope, auth, { companyId: 'other' })('document:read', true),
    ).toMatchObject({ heldInScope: true, canDelegate: false });
    expect(scope.getDelegablePermissionSet(auth, 'tenant').size).toBe(0);
  });

  it('includes the correct parent grants and isolates group departments', () => {
    const compare = permissionComparison(scope, auth, { departmentId });
    expect(compare('document:create', true)).toMatchObject({
      heldInScope: true,
      canDelegate: true,
    });
    expect(compare('audit:read', true).heldInScope).toBe(true);
    const group = permissionComparison(scope, auth, { departmentId: 'group' });
    expect(group('document:read', true)).toMatchObject({ heldInScope: true, canDelegate: false });
    expect(group('audit:read', true).heldInScope).toBe(false);
    expect(group('tenant:read', true).heldInScope).toBe(true);
  });

  it('rejects unassigned, malformed and mixed comparisons', () => {
    for (const query of [{ companyId: 'unknown' }, { departmentId: 'unknown' }]) {
      expect(() => permissionComparison(scope, auth, query)).toThrow(ForbiddenException);
    }
    for (const query of [
      { companyId, departmentId },
      { companyId: 'bad' },
      { tenantId: companyId },
    ]) {
      expect(permissionCatalogueQuerySchema.safeParse(query).success).toBe(false);
    }
    for (const query of [{}, { companyId }, { departmentId }]) {
      expect(permissionCatalogueQuerySchema.safeParse(query).success).toBe(true);
    }
  });
});
