import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const screenshotDir = process.env.PLAYWRIGHT_SCREENSHOT_DIR;

async function capture(page: import('@playwright/test').Page, fileName: string): Promise<void> {
  if (!screenshotDir) return;
  mkdirSync(screenshotDir, { recursive: true });
  await page.screenshot({ path: join(screenshotDir, fileName), fullPage: true });
}

test.describe('V1-DocStor Authentication & Security Smoke Suite (PROMPT-004)', () => {
  test('enforces fail-closed protection on workspace and platform routes', async ({
    page,
    request,
  }) => {
    const protectedPaths = [
      '/dashboard',
      '/documents',
      '/documents/register',
      '/organisation',
      '/organisation/companies',
      '/organisation/departments',
      '/organisation/branches',
      '/administration',
      '/administration/users',
      '/administration/roles',
      '/administration/invitations',
      '/administration/audit',
      '/governance/audit',
      '/settings',
      '/platform',
      '/platform/tenants',
      '/platform/administrators',
      '/platform/invitations',
      '/platform/audit',
      '/platform/security',
      '/platform/settings',
      '/auth/select-workspace',
      '/auth/mfa/enrol',
    ];

    for (const targetPath of protectedPaths) {
      await page.goto(targetPath, { waitUntil: 'networkidle' });
      const currentUrl = new URL(page.url());
      expect(currentUrl.pathname).toBe('/login');
      expect(currentUrl.searchParams.get('next')).toBe(targetPath);

      const res = await request.get(targetPath, { maxRedirects: 0 });
      expect(res.status()).toBeGreaterThanOrEqual(300);
      expect(res.status()).toBeLessThan(400);
      expect(res.headers()['cache-control']).toContain('no-store');
    }

    // Root route redirects unauthenticated visitors to /login
    await page.goto('/', { waitUntil: 'networkidle' });
    expect(new URL(page.url()).pathname).toBe('/login');
  });

  test('blocks unsafe open-redirect targets on /auth/callback', async ({ request }) => {
    const externalRedirect = await request.get('/auth/callback?next=https://evil.example', {
      maxRedirects: 0,
    });
    expect(externalRedirect.status()).toBeGreaterThanOrEqual(300);
    expect(externalRedirect.headers().location).toMatch(/^http:\/\/localhost:3000\/login$/);

    const protocolRelative = await request.get('/auth/callback?next=//evil.example', {
      maxRedirects: 0,
    });
    expect(protocolRelative.status()).toBeGreaterThanOrEqual(300);
    expect(protocolRelative.headers().location).toMatch(/^http:\/\/localhost:3000\/login$/);
  });

  test('renders designer-approved /login without demo bypass, verifies forms & zero console errors', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/login', { waitUntil: 'networkidle' });

    const logo = page.getByAltText('Docstor').first();
    await expect(logo).toBeVisible();
    expect(await logo.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

    await expect(page.getByText('Welcome back')).toBeVisible();
    await expect(page.getByText('Secure document management.')).toBeVisible();
    await expect(page.getByText('Demo Workspace')).toHaveCount(0);
    await expect(page.getByLabel('Work email')).toBeVisible();
    await expect(page.getByLabel('Password')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Forgot password?' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();

    await capture(page, '01-signin-desktop-1440.png');

    // Verify responsive viewports on /login without horizontal overflow
    for (const vp of [
      { width: 1280, height: 800 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow).toBe(false);
    }
    await capture(page, '02-signin-mobile-390.png');

    // Verify password recovery route and navigation
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('link', { name: 'Forgot password?' }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
    await capture(page, '03-forgot-password.png');

    // Verify reset-password password policy checklist feedback
    await page.goto('/reset-password', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Set a new password' })).toBeVisible();
    await expect(page.getByText('At least 12 characters')).toBeVisible();
    await page.getByPlaceholder('Enter strong password').fill('V1DocStor!2026');
    await capture(page, '04-reset-password.png');

    // Verify activation page enforces invitation/verification session requirement
    await page.goto('/auth/activate', { waitUntil: 'networkidle' });
    await expect(page.getByText('Activation link required')).toBeVisible();
    await capture(page, '05-activate-unauthenticated.png');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
