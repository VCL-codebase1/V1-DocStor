import {
  evaluateDocumentRetention,
  formatRetentionLabel,
  resolveRetentionPolicy,
  type RetentionPolicyCandidate,
} from './retention-evaluator.js';

const POLICIES: RetentionPolicyCandidate[] = [
  {
    id: 'p-tenant',
    name: 'Tenant Default 7y',
    companyId: null,
    categoryId: null,
    retentionYears: 7,
    retentionMonths: 0,
    triggerEvent: 'archived',
    dispositionAction: 'review_before_disposal',
  },
  {
    id: 'p-tenant-cat',
    name: 'HR Permanent',
    companyId: null,
    categoryId: 'cat-hr',
    retentionYears: 0,
    retentionMonths: 0,
    triggerEvent: 'archived',
    dispositionAction: 'permanent_archive',
  },
  {
    id: 'p-comp',
    name: 'Sub A Default 3y',
    companyId: 'comp-a',
    categoryId: null,
    retentionYears: 3,
    retentionMonths: 0,
    triggerEvent: 'archived',
    dispositionAction: 'review_before_disposal',
  },
  {
    id: 'p-comp-cat',
    name: 'Sub A Contracts 10y',
    companyId: 'comp-a',
    categoryId: 'cat-con',
    retentionYears: 10,
    retentionMonths: 6,
    triggerEvent: 'expired',
    dispositionAction: 'review_before_disposal',
  },
];

describe('retention-evaluator precedence & eligibility', () => {
  it('resolves the most specific policy scope', () => {
    expect(resolveRetentionPolicy(POLICIES, 'comp-a', 'cat-con')?.id).toBe('p-comp-cat');
    expect(resolveRetentionPolicy(POLICIES, 'comp-a', 'cat-fin')?.id).toBe('p-comp');
    expect(resolveRetentionPolicy(POLICIES, 'comp-b', 'cat-hr')?.id).toBe('p-tenant-cat');
    expect(resolveRetentionPolicy(POLICIES, 'comp-b', 'cat-fin')?.id).toBe('p-tenant');
  });

  it('never marks permanent archive or held documents eligible for disposal', () => {
    const permanent = evaluateDocumentRetention(
      {
        lifecycleStatus: 'archived',
        companyId: 'comp-b',
        categoryId: 'cat-hr',
        createdAt: '2010-01-01T12:00:00.000Z',
        effectiveAt: null,
        expiryDate: null,
        updatedAt: '2015-01-01T12:00:00.000Z',
        activeHoldCount: 0,
      },
      POLICIES,
      'UTC',
      '2026-12-26',
    );
    expect(permanent.isEligibleForDisposal).toBe(false);
    expect(permanent.retentionLabel).toBe('Permanent archive');

    const held = evaluateDocumentRetention(
      {
        lifecycleStatus: 'archived',
        companyId: 'comp-b',
        categoryId: 'cat-fin',
        createdAt: '2010-01-01T12:00:00.000Z',
        effectiveAt: null,
        expiryDate: null,
        updatedAt: '2015-01-01T12:00:00.000Z',
        activeHoldCount: 1,
      },
      POLICIES,
      'UTC',
      '2026-12-26',
    );
    expect(held.isEligibleForDisposal).toBe(false);
    expect(held.retentionEligibleDate).toBe('2022-01-01');
  });

  it('marks matured archived documents eligible and formats duration labels', () => {
    const evalRes = evaluateDocumentRetention(
      {
        lifecycleStatus: 'archived',
        companyId: 'comp-a',
        categoryId: 'cat-fin',
        createdAt: '2020-01-01T12:00:00.000Z',
        effectiveAt: null,
        expiryDate: null,
        updatedAt: '2022-01-01T12:00:00.000Z',
        activeHoldCount: 0,
      },
      POLICIES,
      'Africa/Lagos',
      '2026-12-26',
    );
    expect(evalRes.isEligibleForDisposal).toBe(true);
    expect(evalRes.retentionEligibleDate).toBe('2025-01-01');
    expect(formatRetentionLabel(POLICIES[3]!)).toBe('10y 6m');
  });
});
