import type { ExpiryStatusBucket, ReviewStatusBucket } from '@v1-docstor/contracts';

const DATE_PARTS_CACHE = new Map<string, Intl.DateTimeFormat>();

function resolveTimeZone(tz: string | null | undefined): string {
  const candidate = tz?.trim() || 'UTC';
  try {
    Intl.DateTimeFormat('en-CA', { timeZone: candidate });
    return candidate;
  } catch {
    return 'UTC';
  }
}

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  const safeTz = resolveTimeZone(timeZone);
  let fmt = DATE_PARTS_CACHE.get(safeTz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: safeTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    DATE_PARTS_CACHE.set(safeTz, fmt);
  }
  return fmt;
}

/**
 * Formats an instant into YYYY-MM-DD in the workspace's configured IANA timezone.
 */
export function toLocalDateString(value: Date | string, timeZone: string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  const parts = getFormatter(timeZone).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

function parseLocalDateMs(localDate: string): number {
  const [y, m, d] = localDate.split('-').map((n) => Number(n));
  return Date.UTC(y || 1970, (m || 1) - 1, d || 1);
}

/**
 * Returns whole calendar days from `fromLocalDate` to `toLocalDate` (positive if `to` is in the future).
 */
export function daysBetweenLocalDates(fromLocalDate: string, toLocalDate: string): number {
  return Math.round((parseLocalDateMs(toLocalDate) - parseLocalDateMs(fromLocalDate)) / 86_400_000);
}

/**
 * Adds calendar days to a workspace local date and returns a noon-UTC ISO timestamp
 * so timezone offsets never shift the intended calendar day across standard DST transitions.
 */
export function addDaysToLocalDateIso(localDate: string, days: number): string {
  const ms = parseLocalDateMs(localDate) + days * 86_400_000 + 12 * 3_600_000;
  return new Date(ms).toISOString();
}

export function classifyReviewStatus(
  daysUntilReview: number | null,
  windowDays: number,
  lifecycleStatus: string,
): ReviewStatusBucket {
  if (
    daysUntilReview === null ||
    ['archived', 'withdrawn', 'disposed', 'superseded'].includes(lifecycleStatus)
  ) {
    return 'none';
  }
  if (daysUntilReview < 0) return 'overdue';
  if (daysUntilReview <= windowDays) return 'due_soon';
  return 'scheduled';
}

export function classifyExpiryStatus(
  daysUntilExpiry: number | null,
  windowDays: number,
  lifecycleStatus: string,
): ExpiryStatusBucket {
  if (['archived', 'withdrawn', 'disposed', 'superseded'].includes(lifecycleStatus)) {
    return 'none';
  }
  if (lifecycleStatus === 'expired') return 'expired';
  if (daysUntilExpiry === null) return 'none';
  if (daysUntilExpiry < 0) return 'expired';
  if (daysUntilExpiry <= windowDays) return 'expiring_soon';
  return 'valid';
}

export function matchesReminderOffset(daysUntil: number, reminderDaysBefore: number[]): boolean {
  if (daysUntil < 0) return false;
  return reminderDaysBefore.includes(daysUntil);
}
