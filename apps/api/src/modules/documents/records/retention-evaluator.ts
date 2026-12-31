import type { DispositionAction, RetentionTrigger } from '@v1-docstor/contracts';
import { daysBetweenLocalDates, toLocalDateString } from '../review-expiry/timezone-dates.js';

export interface RetentionPolicyCandidate {
  id: string;
  name: string;
  companyId: string | null;
  categoryId: string | null;
  retentionYears: number;
  retentionMonths: number;
  triggerEvent: RetentionTrigger;
  dispositionAction: DispositionAction;
}

export interface RetentionEvalDoc {
  lifecycleStatus: string;
  companyId: string | null;
  categoryId: string;
  createdAt: Date | string;
  effectiveAt: Date | string | null;
  expiryDate: Date | string | null;
  updatedAt: Date | string;
  activeHoldCount: number;
}

export interface RetentionEvaluation {
  policyId: string | null;
  policyName: string | null;
  retentionLabel: string;
  dispositionAction: DispositionAction | null;
  retentionEligibleDate: string | null;
  daysUntilEligible: number | null;
  isEligibleForDisposal: boolean;
}

/**
 * Resolves the most specific active retention policy for a document:
 *   company + category  >  company default  >  tenant + category  >  tenant default.
 */
export function resolveRetentionPolicy(
  policies: RetentionPolicyCandidate[],
  companyId: string | null,
  categoryId: string,
): RetentionPolicyCandidate | null {
  let best: RetentionPolicyCandidate | null = null;
  let bestRank = -1;

  for (const p of policies) {
    if (p.companyId !== null && p.companyId !== companyId) continue;
    if (p.categoryId !== null && p.categoryId !== categoryId) continue;

    const rank =
      p.companyId !== null && p.categoryId !== null
        ? 4
        : p.companyId !== null
          ? 3
          : p.categoryId !== null
            ? 2
            : 1;

    if (rank > bestRank) {
      bestRank = rank;
      best = p;
    }
  }
  return best;
}

export function formatRetentionLabel(
  policy: Pick<
    RetentionPolicyCandidate,
    'retentionYears' | 'retentionMonths' | 'dispositionAction'
  > | null,
): string {
  if (!policy) return 'No policy';
  if (policy.dispositionAction === 'permanent_archive') return 'Permanent archive';
  const parts: string[] = [];
  if (policy.retentionYears > 0) {
    parts.push(`${policy.retentionYears}y`);
  }
  if (policy.retentionMonths > 0) {
    parts.push(`${policy.retentionMonths}m`);
  }
  return parts.length > 0 ? parts.join(' ') : '0m';
}

function addMonthsToLocalDate(localDate: string, totalMonths: number): string {
  const [yRaw, mRaw, dRaw] = localDate.split('-').map((n) => Number(n));
  const y = yRaw || 1970;
  const m = (mRaw || 1) - 1;
  const d = dRaw || 1;
  const target = new Date(Date.UTC(y, m + totalMonths, 1));
  const maxDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const clampedDay = Math.min(d, maxDay);
  const yy = target.getUTCFullYear();
  const mm = String(target.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(clampedDay).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function evaluateDocumentRetention(
  doc: RetentionEvalDoc,
  policies: RetentionPolicyCandidate[],
  timezone: string,
  todayLocalDate: string,
): RetentionEvaluation {
  const policy = resolveRetentionPolicy(policies, doc.companyId, doc.categoryId);
  if (!policy) {
    return {
      policyId: null,
      policyName: null,
      retentionLabel: 'No policy',
      dispositionAction: null,
      retentionEligibleDate: null,
      daysUntilEligible: null,
      isEligibleForDisposal: false,
    };
  }

  const label = formatRetentionLabel(policy);
  if (policy.dispositionAction === 'permanent_archive') {
    return {
      policyId: policy.id,
      policyName: policy.name,
      retentionLabel: label,
      dispositionAction: policy.dispositionAction,
      retentionEligibleDate: null,
      daysUntilEligible: null,
      isEligibleForDisposal: false,
    };
  }

  const triggerInstant =
    policy.triggerEvent === 'created'
      ? doc.createdAt
      : policy.triggerEvent === 'effective'
        ? (doc.effectiveAt ?? doc.createdAt)
        : policy.triggerEvent === 'expired'
          ? doc.expiryDate
          : doc.lifecycleStatus === 'archived' || doc.lifecycleStatus === 'pending_disposal'
            ? doc.updatedAt
            : null;

  if (!triggerInstant) {
    return {
      policyId: policy.id,
      policyName: policy.name,
      retentionLabel: label,
      dispositionAction: policy.dispositionAction,
      retentionEligibleDate: null,
      daysUntilEligible: null,
      isEligibleForDisposal: false,
    };
  }

  const triggerLocal = toLocalDateString(triggerInstant, timezone);
  const totalMonths = policy.retentionYears * 12 + policy.retentionMonths;
  const eligibleLocal = addMonthsToLocalDate(triggerLocal, totalMonths);
  const daysUntil = daysBetweenLocalDates(todayLocalDate, eligibleLocal);

  const isEligible =
    ['archived', 'expired'].includes(doc.lifecycleStatus) &&
    doc.activeHoldCount === 0 &&
    daysUntil <= 0;

  return {
    policyId: policy.id,
    policyName: policy.name,
    retentionLabel: label,
    dispositionAction: policy.dispositionAction,
    retentionEligibleDate: eligibleLocal,
    daysUntilEligible: daysUntil,
    isEligibleForDisposal: isEligible,
  };
}
