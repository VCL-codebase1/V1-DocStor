import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const screenshotDir = process.env.PLAYWRIGHT_SCREENSHOT_DIR;

async function capture(page: import('@playwright/test').Page, fileName: string): Promise<void> {
  if (!screenshotDir) return;
  mkdirSync(screenshotDir, { recursive: true });
  await page.screenshot({ path: join(screenshotDir, fileName), fullPage: true });
}

test.describe('V1-DocStor Tenant Administration Route Protection & UI Hygiene (PROMPT-006)', () => {
  test('enforces fail-closed protection across all Tenant Administration & Organisation routes', async ({
    page,
    request,
  }) => {
    const tenantRoutes = [
      '/organisation',
      '/organisation/companies',
      '/organisation/departments',
      '/organisation/branches',
      '/administration',
      '/administration/users',
      '/administration/roles',
      '/administration/invitations',
      '/administration/audit',
      '/administration/approvals',
      '/tasks',
      '/notifications',
      '/my-access',
      '/governance/review-expiry',
      '/governance/records',
      '/governance/audit',
      '/settings',
    ];

    for (const route of tenantRoutes) {
      const res = await request.get(route, { maxRedirects: 0 });
      expect(res.status()).toBeGreaterThanOrEqual(300);
      expect(res.status()).toBeLessThan(400);
      expect(res.headers()['cache-control']).toContain('no-store');
      expect(res.headers().location).toContain(`/login?next=${encodeURIComponent(route)}`);
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/administration', { waitUntil: 'networkidle' });
    expect(new URL(page.url()).pathname).toBe('/login');
    await capture(page, '01-administration-redirect-login-1440.png');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/organisation/companies', { waitUntil: 'networkidle' });
    expect(new URL(page.url()).pathname).toBe('/login');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
    await capture(page, '02-organisation-redirect-login-390.png');
  });
});
