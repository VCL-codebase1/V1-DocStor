import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const screenshotDir = process.env.PLAYWRIGHT_SCREENSHOT_DIR;

async function capture(page: import('@playwright/test').Page, fileName: string): Promise<void> {
  if (!screenshotDir) return;
  mkdirSync(screenshotDir, { recursive: true });
  await page.screenshot({ path: join(screenshotDir, fileName), fullPage: true });
}

test.describe('V1-DocStor Document Management Route Protection (PROMPT-007)', () => {
  test('enforces fail-closed protection across all document & configuration routes', async ({
    page,
    request,
  }) => {
    const docRoutes = [
      '/documents',
      '/documents/new',
      '/favourites',
      '/governance/reports',
      '/governance/audit',
      '/settings',
      '/documents/libraries',
      '/administration/document-categories',
      '/administration/document-numbering',
      '/administration/document-clearance',
    ];

    for (const route of docRoutes) {
      const res = await request.get(route, { maxRedirects: 0 });
      expect(res.status()).toBeGreaterThanOrEqual(300);
      expect(res.status()).toBeLessThan(400);
      expect(res.headers()['cache-control']).toContain('no-store');
      expect(res.headers().location).toContain(`/login?next=${encodeURIComponent(route)}`);
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/documents', { waitUntil: 'networkidle' });
    expect(new URL(page.url()).pathname).toBe('/login');
    await capture(page, '01-documents-redirect-login-1440.png');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/documents/new', { waitUntil: 'networkidle' });
    expect(new URL(page.url()).pathname).toBe('/login');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
    await capture(page, '02-documents-new-redirect-login-390.png');
  });
});
