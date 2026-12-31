import {
  addDaysToLocalDateIso,
  classifyExpiryStatus,
  classifyReviewStatus,
  daysBetweenLocalDates,
  matchesReminderOffset,
  toLocalDateString,
} from './timezone-dates.js';

describe('review-expiry workspace timezone date utilities', () => {
  it('resolves the same instant to different local calendar dates across timezones', () => {
    // 2026-12-26 23:30 UTC is already 2026-12-27 in Africa/Lagos (UTC+1), still 2026-12-26 in America/Los_Angeles (UTC-8).
    const instant = new Date('2026-12-26T23:30:00.000Z');
    expect(toLocalDateString(instant, 'UTC')).toBe('2026-12-26');
    expect(toLocalDateString(instant, 'Africa/Lagos')).toBe('2026-12-27');
    expect(toLocalDateString(instant, 'America/Los_Angeles')).toBe('2026-12-26');
  });

  it('falls back safely to UTC when timezone is invalid', () => {
    const instant = new Date('2026-12-26T12:00:00.000Z');
    expect(toLocalDateString(instant, 'Invalid/Zone')).toBe('2026-12-26');
  });

  it('computes calendar day differences and future review dates accurately', () => {
    expect(daysBetweenLocalDates('2026-12-26', '2026-12-26')).toBe(0);
    expect(daysBetweenLocalDates('2026-12-26', '2027-01-02')).toBe(7);
    expect(daysBetweenLocalDates('2026-12-26', '2026-12-20')).toBe(-6);

    const next = addDaysToLocalDateIso('2026-12-26', 365);
    expect(toLocalDateString(next, 'Africa/Lagos')).toBe('2027-12-26');
  });

  it('keeps overdue review classification separate from expiry classification', () => {
    expect(classifyReviewStatus(-3, 30, 'effective')).toBe('overdue');
    expect(classifyReviewStatus(10, 30, 'effective')).toBe('due_soon');
    expect(classifyReviewStatus(45, 30, 'effective')).toBe('scheduled');
    expect(classifyReviewStatus(-3, 30, 'archived')).toBe('none');

    expect(classifyExpiryStatus(null, 30, 'effective')).toBe('none');
    expect(classifyExpiryStatus(5, 30, 'effective')).toBe('expiring_soon');
    expect(classifyExpiryStatus(-1, 30, 'effective')).toBe('expired');
    expect(classifyExpiryStatus(10, 30, 'expired')).toBe('expired');
    expect(classifyExpiryStatus(-1, 30, 'archived')).toBe('none');
  });

  it('matches reminder offsets only for non-negative upcoming days', () => {
    expect(matchesReminderOffset(30, [30, 14, 7, 1])).toBe(true);
    expect(matchesReminderOffset(7, [30, 14, 7, 1])).toBe(true);
    expect(matchesReminderOffset(6, [30, 14, 7, 1])).toBe(false);
    expect(matchesReminderOffset(-1, [30, 14, 7, 1])).toBe(false);
  });
});
