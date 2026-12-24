import { expect, test } from '@playwright/test';
import type { RoleAssignmentSummary } from '@v1-docstor/contracts';
import { comparisonScopes, permissionRestriction } from '../src/lib/permission-comparison';

test('ceiling warnings distinguish missing grants from limited delegation', () => {
  const held = { heldInScope: true, canDelegate: true, isDelegable: true };
  expect(permissionRestriction(held)).toBeUndefined();
  expect(permissionRestriction({ ...held, canDelegate: false })?.label).toBe('Cannot delegate');
  expect(permissionRestriction({ ...held, canDelegate: false, isDelegable: false })?.reason).toBe(
    'This permission cannot be delegated.',
  );
  expect(permissionRestriction({ ...held, heldInScope: false, canDelegate: false })?.label).toBe(
    'Above your ceiling',
  );
});

test('read-only comparisons use distinct viewer scopes and edits always use workspace authority', () => {
  const company: RoleAssignmentSummary = {
    assignmentId: 'one',
    roleCode: 'company_admin',
    roleName: 'Company Administrator',
    scopeLevel: 'company',
    companyName: 'Company A',
    companyId: 'a',
    departmentId: null,
    departmentName: null,
  };
  const roles: RoleAssignmentSummary[] = [
    company,
    { ...company, assignmentId: 'two' },
    { ...company, scopeLevel: 'company', companyName: 'Company B', companyId: 'b' },
    {
      ...company,
      scopeLevel: 'department',
      departmentId: 'hr',
      departmentName: 'HR',
      companyId: null,
      companyName: null,
    },
  ];
  const scopes = comparisonScopes(roles, true);
  expect(scopes.map((s) => s.label)).toEqual(['Company A', 'Company B', 'Group / HR']);
  expect(scopes.map((s) => s.query)).toEqual([
    { companyId: 'a' },
    { companyId: 'b' },
    { departmentId: 'hr' },
  ]);
  expect(comparisonScopes(roles, false)).toEqual([
    { value: 'tenant', label: 'Workspace', query: {} },
  ]);
});
