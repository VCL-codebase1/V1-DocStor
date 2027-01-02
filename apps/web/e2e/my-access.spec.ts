import { expect, test } from '@playwright/test';
import {
  scopeName,
  roleLabel,
  clearanceSummary,
} from '../src/components/account/my-access/access-labels';

test('distinguishes company, department and group-wide assignments', () => {
  expect(scopeName({ company: null, department: null })).toBe('Whole workspace');
  expect(scopeName({ company: 'Branch', department: null })).toBe('Branch');
  expect(scopeName({ company: 'Branch', department: 'Finance' })).toBe('Branch / Finance');
  expect(scopeName({ company: null, department: 'Finance' })).toBe('Group department / Finance');
});
test('the footer counts distinct role names and handles unassigned members', () => {
  expect(roleLabel([])).toBe('No active role');
  expect(roleLabel(['Contributor', 'Contributor'])).toBe('Contributor');
  expect(roleLabel(['Contributor', 'Reviewer', 'Reviewer'])).toBe('Contributor +1');
});
test('clearance defaults to Internal and follows the highest security rank', () => {
  const scope = { company: 'Branch', department: null, expiresAt: null };
  expect(clearanceSummary([])).toBe('Internal');
  expect(
    clearanceSummary([
      { ...scope, label: 'Restricted', rank: 4 },
      { ...scope, label: 'Confidential', rank: 3 },
    ]),
  ).toBe('Restricted');
});
